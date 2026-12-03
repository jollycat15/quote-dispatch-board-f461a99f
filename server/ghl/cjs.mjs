// Custom JS context (design 2026-11-05 T1). Platform file: the builder rewrites it every turn. mountGhl(app) registers
// POST /cjs/context and OPTIONS /cjs/*; the CRM's loader calls it from any CRM origin. App code supplies the agency's
// settings once, in server/index.mjs: ghl.customJs(async (c, who) => answer). The loader re-checks every answer:
// app code shares this Worker and can shadow this route, so nothing here is a security boundary against the app itself.
import * as sso from '../sso-decrypt.mjs'
import { getEnv } from '../env.mjs'
import { log, safeMessage } from '../log.mjs'
import { ensureLocationSession, readSession } from './session.mjs'

const OFF = Object.freeze({ enabled: false })
// Same window as server/sso-decrypt.mjs, repeated so a project whose copy predates it is still checked.
const MAX_AGE_MS = 5 * 60 * 1000
const MAX_FUTURE_MS = 60 * 1000
const MAX_BODY_CHARS = 16384
// An exposeSessionDetails blob is CryptoJS passphrase output ("Salted__" in base64) of about 1 KB; anything else is refused
// before it costs a decrypt (on a draft, one auth proxy call).
const PAYLOAD_PREFIX = 'U2FsdGVkX1'
const MAX_PAYLOAD_CHARS = 4096
const MAX_STYLES = 10
const RETRY_AFTER_S = '30'
const THEME_RETRY_MS = 60 * 1000
const VAR_NAME = /^--[A-Za-z0-9_-]{1,64}$/
// Allow-list: colours (#hex, rgb(), hsl(), names), lengths, numbers and unquoted font stacks. No quotes, slashes, semicolons,
// braces or backslashes, and no url(), image-set(), expression() or @import, so a value can never fetch or break out.
const VAR_VALUE = /^[#(),.%A-Za-z0-9 _-]{1,200}$/
const VAR_VALUE_DENY = /url|image|expression|import/i
// Model CSS lives in public/cjs-assets/ (served as static files; never public/cjs/, which is Worker-first).
const STYLE_PATH = /^[/]cjs-assets[/][A-Za-z0-9_-][A-Za-z0-9_.-]*[.]css$/
const THEME_PATH = '/cjs-assets/theme.json'

// Sub-accounts this isolate found not installed for a company (a refused token exchange, another company's row, no token), kept for
// 5 minutes so a CRM page load or a 10-minute refresh costs no HighLevel call. Per (company, sub-account); busy answers are not
// kept; at most 500 entries, oldest dropped. A 429 from the token exchange starts session.mjs's per-company cooldown, which this
// route cannot avoid except by not calling the exchange, so the memory is what keeps those calls to one per sub-account per 5 min.
const REFUSED_MS = 5 * 60 * 1000
const REFUSED_MAX = 500
const refused = new Map()

function wasRefused(companyId, locationId) {
  const key = companyId + '|' + locationId
  const until = refused.get(key)
  if (until === undefined) return false
  if (until > Date.now()) return true
  refused.delete(key)
  return false
}

function refuse(companyId, locationId) {
  const key = companyId + '|' + locationId
  refused.delete(key)
  while (refused.size >= REFUSED_MAX) refused.delete(refused.keys().next().value)
  refused.set(key, Date.now() + REFUSED_MS)
}

let provider = null
// Static JSON files of this release (theme.json, cjs-styles.json) by path -> { value, ok, at }: kept for the isolate after a good read
// (a deployment's assets never change), re-read after 60 s after a failed one. Two paths at most.
const assetCache = new Map()
let styleWarned = false

/** ghl.customJs(fn): fn(c, who) answers { enabled, styles?: ['/cjs-assets/x.css'], vars?: { light? } }. who is
 * { userId, companyId, locationId (null on agency pages), role, type, isAgencyOwner, draft }.
 * Light only in v1 (CJ-271): a mode or vars.dark in an answer is ignored; the CRM has no dark content yet (CJ-151). */
export function customJs(fn) {
  if (typeof fn !== 'function') throw new TypeError('ghl.customJs needs a function (c, who) => answer')
  provider = fn
}

function cors(c) {
  // The CRM runs on app.gohighlevel.com and on every agency white-label domain: echo the origin. No cookies are used.
  c.header('Access-Control-Allow-Origin', c.req.header('origin') || '*')
  c.header('Vary', 'Origin')
  c.header('Access-Control-Allow-Methods', 'POST, OPTIONS')
  c.header('Access-Control-Allow-Headers', 'Content-Type')
  c.header('Access-Control-Expose-Headers', 'Retry-After')
  c.header('Access-Control-Max-Age', '600')
  c.header('Cache-Control', 'no-store')
}

// 429 and 5xx tell the loader "busy, keep what you applied for this user and location, and retry"; 401 and 403 mean off.
function busy(c, status) {
  c.header('Retry-After', RETRY_AFTER_S)
  return c.json(OFF, status)
}

function fresh(claims) {
  const age = Date.now() - (claims && typeof claims.createdAt === 'string' ? Date.parse(claims.createdAt) : NaN)
  return age <= MAX_AGE_MS && age >= -MAX_FUTURE_MS
}

// decryptSsoClaims only: calling decryptSsoPayload from here would make every bundle look like it still needs GHL_SSO_KEY.
// Namespace import: a copy of sso-decrypt.mjs without decryptSsoClaims still bundles, and this route then stays off.
function decrypt(env, payload) {
  if (typeof sso.decryptSsoClaims !== 'function') return Promise.reject(new Error('sso-decrypt.mjs has no decryptSsoClaims'))
  return sso.decryptSsoClaims(env, payload)
}

// This route is mounted ahead of the request-id middleware in server/index.mjs, so its lines carry the app and release ids from here.
function ids(env) {
  return { appId: env.APP_ID, releaseId: env.APP_RELEASE_ID }
}

function builders(env) {
  try {
    const list = JSON.parse(env.CJS_BUILDERS || '[]')
    return Array.isArray(list) ? list : []
  } catch (err) {
    return []
  }
}

// Round brackets must balance (a counter that never goes negative and ends at zero): rgb(0 0 0 would swallow what follows it.
function balanced(value) {
  let depth = 0
  for (const ch of value) {
    if (ch === '(') depth += 1
    else if (ch === ')' && --depth < 0) return false
  }
  return depth === 0
}

function cleanVars(given) {
  const out = {}
  if (!given || typeof given !== 'object') return out
  for (const [name, value] of Object.entries(given)) {
    if (VAR_NAME.test(name) && typeof value === 'string' && VAR_VALUE.test(value) && !VAR_VALUE_DENY.test(value) && balanced(value)) {
      out[name] = value
    }
  }
  return out
}

// A JSON static file read through the Worker's static-assets binding (no browser fetch, so no CORS needed). Content-Type is never
// read: App Studio uploads every asset with no type, so the binding serves none. A plain object is the value; a 404, an index-page
// fallback (HTML, silent), or anything else is none and kept for the isolate. A broken JSON file warns once (never the contents).
// A bad status or a throw is none for this answer and asked again after 60 s.
async function assetJson(c, env, path) {
  const held = assetCache.get(path)
  if (held && (held.ok || Date.now() - held.at < THEME_RETRY_MS)) return held.value
  let value = null
  let ok = false
  try {
    if (env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      const res = await env.ASSETS.fetch(new Request(new URL(path, c.req.url)))
      if (res.status === 404) {
        ok = true
      } else if (res.status === 200) {
        ok = true
        const text = await res.text()
        let parsed = null
        try {
          parsed = JSON.parse(text)
        } catch (err) {
          parsed = null
        }
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) value = parsed
        else if (text.trim().charAt(0) !== '<') log.warn('cjs asset is not a JSON object: ignored for this release', { ...ids(env), path })
      }
    }
  } catch (err) {
    log.warn('cjs asset unreadable', { ...ids(env), path, error: safeMessage(err) })
  }
  assetCache.set(path, { value, ok, at: Date.now() })
  return value
}

// The default tokens (public/cjs-assets/theme.json). Missing = none.
async function themeTokens(c, env) {
  const theme = await assetJson(c, env, THEME_PATH)
  return { light: cleanVars(theme && theme.light) }
}

// The style paths an answer asks for: pattern-checked, at most MAX_STYLES, in the app's order.
function stylePaths(answer) {
  return (Array.isArray(answer.styles) ? answer.styles : [])
    .filter((path) => typeof path === 'string' && STYLE_PATH.test(path) && path.indexOf('..') === -1)
    .slice(0, MAX_STYLES)
}

// The built stylesheets of this release: the keys of /cjs-styles.json ({ v: 1, styles: { path: sha384 } }), which the pack writes into
// every build. A listed name the file lacks is left out (warned once per isolate). Never throws; no list means no styles.
async function builtStyles(c, env, paths) {
  const list = await assetJson(c, env, '/cjs-styles.json')
  const names = list && list.v === 1 && list.styles && typeof list.styles === 'object' ? Object.keys(list.styles).filter((p) => STYLE_PATH.test(p)) : []
  const built = new Set(names)
  const missing = paths.filter((path) => !built.has(path))
  if (missing.length > 0 && !styleWarned) {
    styleWarned = true
    log.warn('cjs style is listed but has no built file: left out', { ...ids(env), path: missing[0] })
  }
  return new Set(paths.filter((path) => built.has(path)))
}

function shape(answer, theme, release, built) {
  if (!answer || answer.enabled !== true) return OFF
  const given = answer.vars || {}
  const vars = {
    light: { ...theme.light, ...cleanVars(given.light) }
  }
  // Paths only; the loader resolves them against this app's origin and adds <link> tags. ?v= busts the browser cache per release.
  const styles = stylePaths(answer)
    .filter((path) => built.has(path))
    .map((path) => path + '?v=' + encodeURIComponent(release || ''))
  return { enabled: true, styles, vars }
}

async function context(c) {
  cors(c)
  const env = getEnv(c)
  // Cheapest refusals first: no provider (every non-agency app) and a draft nobody may see cost no read, write or proxy call.
  if (!provider) return c.json(OFF)
  const draftBuilders = env.APP_ENV === 'preview' ? builders(env) : null
  if (draftBuilders && draftBuilders.length === 0) return c.json(OFF)

  let payload = null
  try {
    const text = await c.req.text()
    if (text.length <= MAX_BODY_CHARS) payload = JSON.parse(text).encryptedData
  } catch (err) {
    payload = null
  }
  if (typeof payload !== 'string' || !payload) return c.json(OFF, 400)
  if (payload.length > MAX_PAYLOAD_CHARS || payload.indexOf(PAYLOAD_PREFIX) !== 0) return c.json(OFF, 401)

  let claims
  try {
    claims = await decrypt(env, payload)
  } catch (err) {
    // The draft auth proxy answered 429 or 5xx, or could not be reached (sso-decrypt.mjs sets err.status): busy, not refused.
    if (err && (err.status === 429 || err.status >= 500)) return busy(c, err.status === 429 ? 429 : 503)
    log.warn('cjs context refused: payload', { ...ids(env), error: safeMessage(err) })
    return c.json(OFF, 401)
  }
  if (!fresh(claims) || !claims.userId || !claims.companyId) {
    log.warn('cjs context refused: stale or incomplete payload', ids(env))
    return c.json(OFF, 401)
  }
  // N3: a draft or version Worker (APP_ENV preview) shows Custom JS to the app's builders only (CJS_BUILDERS, platform-set).
  // A safety net for honest developers, not a security boundary: app code can shadow this route.
  if (draftBuilders && !draftBuilders.some((b) => b && b.userId === claims.userId && b.companyId === claims.companyId)) {
    return c.json(OFF)
  }

  const companyId = claims.companyId
  const locationId = claims.activeLocation || null
  try {
    // HighLevel issues blobs for apps the company never installed: the company install is the gate.
    const company = await readSession(c, companyId, { strict: true })
    if (!company || !company.access_token) return c.json(OFF)
    if (locationId) {
      if (wasRefused(companyId, locationId)) return c.json(OFF)
      // activeLocation comes from a browser header and the payload has no MAC: it must be an install of this same company.
      const location = await ensureLocationSession(c, companyId, locationId, { strict: true }).catch((err) => {
        if (err && err.status >= 400 && err.status < 500 && err.status !== 429) return null
        throw err
      })
      if (!location || !location.access_token || location.companyId !== companyId) {
        refuse(companyId, locationId)
        return c.json(OFF)
      }
    }
  } catch (err) {
    log.error('cjs context install lookup failed', { ...ids(env), companyId, error: safeMessage(err) })
    return busy(c, 503)
  }

  const who = {
    userId: claims.userId,
    companyId,
    locationId,
    role: claims.role || null,
    type: claims.type || null,
    isAgencyOwner: claims.isAgencyOwner === true,
    draft: env.APP_ENV === 'preview'
  }
  try {
    const answer = await provider(c, who)
    const built = answer && answer.enabled === true ? await builtStyles(c, env, stylePaths(answer)).catch(() => new Set()) : new Set()
    return c.json(shape(answer, await themeTokens(c, env), env.APP_RELEASE_ID, built))
  } catch (err) {
    log.error('cjs context provider failed', { ...ids(env), error: safeMessage(err) })
    return busy(c, 500)
  }
}

/** Called by mountGhl, right after new Hono(): the preflight and the context route, ahead of every app route. */
export function mountCustomJs(app) {
  app.options('/cjs/*', (c) => {
    cors(c)
    return c.body(null, 204)
  })
  app.post('/cjs/context', context)
}
