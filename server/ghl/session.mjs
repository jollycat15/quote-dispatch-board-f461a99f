// The install's HighLevel session (design 2026-10-19 section 3.2), moved from v1 server/ghl.mjs. Platform file: the
// builder rewrites it every turn. App code never imports it: ghl.call reads the token here; server/index.mjs reaches
// the install lifecycle only through ghl.install, which never hands a token back.
import { createGhlSessionStorage, ghlResponseTimeIso, oauthErrorCode } from '../ghl-session-storage.mjs'
import { getEnv, ghlApiBase } from '../env.mjs'
import { draftStore } from '../supabase.mjs'
import { log } from '../log.mjs'
import { TestLocationOnly } from './errors.mjs'
import { withScopes } from './scopes.mjs'

const GHL_API_VERSION = 'v3'

export function ghlSessionStorage(c) {
  return createGhlSessionStorage(getEnv(c))
}

// ── Token path guards (lane C, 2026-10-22) ──────────────────────────────────────────────────────────
// Per request (keyed by the request context c: Hono builds one Context per request, on the Worker and under
// @hono/node-server alike; a WeakMap drops it with the request):
//   C1 one non-strict session read per resource, reused while the session is not near expiry;
//   C2 one mint per location, shared by parallel callers;
//   C4 at most 4 location-token exchanges in flight.
// Per Worker instance (module level): C3a, a short cooldown per company after HighLevel answers the exchange 429.
// GHL_TOKEN_CACHE set to 'off', 'false' or '0' turns all of it off (the token path as it was before this lane).
// A c that is not a request context (no c.req) gets no per-request state: its reads and mints run as before.
const REQUEST_STATE = new WeakMap()
// A remembered session is reused while more than this is left before its own expiry (expire_at, ms epoch)...
const SESSION_EXPIRY_MARGIN_MS = 60000
// ...or, for one without an expiry (a freshly minted location token), for this long after it was stored.
const SESSION_REUSE_MS = 60000
// A mint HighLevel refused with a 4xx other than 429 answers the rest of the request; a long-lived c retries after this.
const FAILED_MINT_MS = 60000
const MAX_MINTS_IN_FLIGHT = 4
const MINT_TIMEOUT_MS = 15000

/** False when the app turned the token guards off (GHL_TOKEN_CACHE 'off', 'false' or '0', any case or padding); on otherwise. */
export function tokenGuardsOn(c) {
  const value = String(getEnv(c).GHL_TOKEN_CACHE || '').trim().toLowerCase()
  return !(value === 'off' || value === 'false' || value === '0')
}

function requestState(c) {
  if (!c || typeof c !== 'object' || !c.req || typeof c.req !== 'object') return null
  if (!tokenGuardsOn(c)) return null
  let state = REQUEST_STATE.get(c)
  if (!state) {
    state = { sessions: new Map(), mints: new Map(), minting: 0, waiting: [] }
    REQUEST_STATE.set(c, state)
  }
  return state
}

/** The store this request reads (the draft Worker's own private store, or the live one) plus the resource. */
function memoKey(c, resourceId) {
  return (draftStore(getEnv(c)) ? 'draft' : 'live') + '|' + resourceId
}

function reusable(entry, now) {
  if (!entry.settled) return true
  const session = entry.session
  if (!session || !session.access_token) return false
  if (typeof session.expire_at === 'number' && Number.isFinite(session.expire_at)) {
    return session.expire_at - now > SESSION_EXPIRY_MARGIN_MS
  }
  return now - entry.storedAt < SESSION_REUSE_MS
}

/** storage.getSession(resourceId, { strict }). Non-strict reads are shared per request: parallel callers wait on one
 * read, and a session with a token is reused while it is not near expiry. A null answer or a failed read is never
 * kept once it settles. Strict reads (sign-in) always read the store. */
export function readSession(c, resourceId, { strict = false } = {}) {
  const state = strict ? null : requestState(c)
  if (!state) return ghlSessionStorage(c).getSession(resourceId, { strict })
  const key = memoKey(c, resourceId)
  const now = Date.now()
  const held = state.sessions.get(key)
  if (held && reusable(held, now)) return held.promise
  const entry = { promise: null, storedAt: now, settled: false, session: null }
  entry.promise = ghlSessionStorage(c)
    .getSession(resourceId)
    .then(
      (session) => {
        entry.settled = true
        entry.session = session
        if (!session || !session.access_token) {
          if (state.sessions.get(key) === entry) state.sessions.delete(key)
        }
        return session
      },
      (err) => {
        if (state.sessions.get(key) === entry) state.sessions.delete(key)
        throw err
      }
    )
  state.sessions.set(key, entry)
  return entry.promise
}

/** The request's session for resourceId becomes session (a token just minted or refreshed FOR that resourceId), or
 * is dropped when session has no token. */
function rememberSession(c, resourceId, session) {
  const state = requestState(c)
  if (!state) return
  const key = memoKey(c, resourceId)
  if (session && session.access_token) {
    state.sessions.set(key, { promise: Promise.resolve(session), storedAt: Date.now(), settled: true, session })
  } else {
    state.sessions.delete(key)
  }
}

/** After a HighLevel 401 on refusedToken (call.mjs): storage.refreshAfterDenial, and the request's session for
 * resourceId follows its answer (the newer session; dropped when there is none or the refresh is unavailable). */
export async function refreshSessionAfterDenial(c, resourceId, refusedToken) {
  let next
  try {
    next = await ghlSessionStorage(c).refreshAfterDenial(resourceId, refusedToken)
  } catch (err) {
    rememberSession(c, resourceId, null)
    throw err
  }
  rememberSession(c, resourceId, next)
  return next
}

/** C4: waits for one of the request's mint slots; the returned release must run in a finally. */
async function acquireMintSlot(state) {
  if (!state) return () => {}
  if (state.minting < MAX_MINTS_IN_FLIGHT) {
    state.minting += 1
  } else {
    await new Promise((resolve) => state.waiting.push(resolve))
  }
  let released = false
  return () => {
    if (released) return
    released = true
    const nextWaiter = state.waiting.shift()
    if (nextWaiter) nextWaiter()
    else state.minting -= 1
  }
}

// C3a. Set only by a 429 from /oauth/location-token; while it runs, a mint for that company throws (status 429)
// without calling HighLevel. Stored location tokens and token refreshes are never held. Expired entries are pruned on
// every write and at most 500 companies are kept.
const MINT_COOLDOWNS = new Map()
const MINT_COOLDOWN_MAX_ENTRIES = 500
const MINT_COOLDOWN_DEFAULT_S = 10
const MINT_COOLDOWN_MAX_S = 60

function throwIfCooling(companyId) {
  const until = MINT_COOLDOWNS.get(companyId)
  if (until === undefined) return
  const now = Date.now()
  if (until <= now) {
    MINT_COOLDOWNS.delete(companyId)
    return
  }
  const retryAfter = Math.max(1, Math.ceil((until - now) / 1000))
  const err = new Error('location-token exchange held: 429 cooldown, ' + retryAfter + ' s left')
  err.status = 429
  err.retryAfter = retryAfter
  throw err
}

/** Starts the company's cooldown and answers its length in seconds. */
function startCooldown(companyId, retryAfterHeader) {
  const asked = retryAfterHeader === null || retryAfterHeader === undefined ? NaN : Number(retryAfterHeader)
  const seconds = Number.isFinite(asked) && asked >= 1 ? Math.min(Math.ceil(asked), MINT_COOLDOWN_MAX_S) : MINT_COOLDOWN_DEFAULT_S
  const now = Date.now()
  for (const [id, until] of MINT_COOLDOWNS) {
    if (until <= now) MINT_COOLDOWNS.delete(id)
  }
  MINT_COOLDOWNS.delete(companyId)
  while (MINT_COOLDOWNS.size >= MINT_COOLDOWN_MAX_ENTRIES) {
    MINT_COOLDOWNS.delete(MINT_COOLDOWNS.keys().next().value)
  }
  MINT_COOLDOWNS.set(companyId, now + seconds * 1000)
  return seconds
}

/** B7.5 agency apps: exchange the company token for a location token, stored under the locationId. A refused exchange
 * throws an Error carrying the HTTP status (err.status; 429 also err.retryAfter). */
export async function getLocationToken(c, companyId, locationId, { strict = false } = {}) {
  const env = getEnv(c)
  if (env.GHL_TEST_ACCESS_TOKEN) {
    throw new TestLocationOnly(
      locationId,
      'getLocationToken is not available with the test token; call ghl() for the test location instead'
    )
  }
  const storage = ghlSessionStorage(c)
  const companySession = await readSession(c, companyId, { strict })
  if (!companySession || !companySession.access_token) {
    throw new Error('No stored GHL company session for ' + companyId)
  }

  const guards = tokenGuardsOn(c)
  if (guards) throwIfCooling(companyId)
  const release = await acquireMintSlot(requestState(c))
  let res
  let minted
  try {
    // Checked again: a 429 may have landed while this mint waited for a slot.
    if (guards) throwIfCooling(companyId)
    res = await fetch(ghlApiBase(env) + '/oauth/location-token', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + companySession.access_token,
        Version: GHL_API_VERSION,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({ companyId, locationId }),
      ...(guards ? { signal: AbortSignal.timeout(MINT_TIMEOUT_MS) } : {})
    })
    if (!res.ok) {
      const held = guards && res.status === 429 ? startCooldown(companyId, res.headers && res.headers.get('retry-after')) : undefined
      const code = oauthErrorCode(await res.text().catch(() => ''))
      const err = new Error('location-token exchange failed: ' + res.status + (code ? ' ' + code : ''))
      err.status = res.status
      if (held !== undefined) err.retryAfter = held
      throw err
    }
    minted = await res.json()
  } finally {
    release()
  }

  // The row carries scopes (the response's scope, else the company row's) so the very next ghl() call is fenced too.
  const locationSession = withScopes({ ...minted, companyId, locationId, scopes: companySession.scopes })
  await storage.setSession(locationId, locationSession, { installedAt: ghlResponseTimeIso(res), mintedFrom: 'company' })
  rememberSession(c, locationId, locationSession)
  return locationSession
}

/** C2: getLocationToken once per (store, strict, companyId, locationId) per request. Parallel callers share one mint.
 * A mint HighLevel refused with a 4xx other than 429 answers the rest of the request with the same failure; a 429,
 * 5xx, timeout or network failure is not kept once it settles. A minted session is not kept here: the request's
 * session for the location holds it (rememberSession). */
function mintOnce(c, companyId, locationId, strict) {
  const state = requestState(c)
  if (!state) {
    log.info('minting location token from company session', { companyId, locationId })
    return getLocationToken(c, companyId, locationId, { strict })
  }
  const key = memoKey(c, companyId + '|' + locationId) + '|' + (strict ? 'strict' : 'plain')
  const held = state.mints.get(key)
  if (held && (!held.failedAt || Date.now() - held.failedAt < FAILED_MINT_MS)) return held.promise
  log.info('minting location token from company session', { companyId, locationId })
  const entry = { promise: null, failedAt: 0 }
  entry.promise = getLocationToken(c, companyId, locationId, { strict }).then(
    (session) => {
      if (state.mints.get(key) === entry) state.mints.delete(key)
      return session
    },
    (err) => {
      const status = err && typeof err.status === 'number' ? err.status : 0
      if (status >= 400 && status < 500 && status !== 429) {
        entry.failedAt = Date.now()
      } else if (state.mints.get(key) === entry) {
        state.mints.delete(key)
      }
      throw err
    }
  )
  state.mints.set(key, entry)
  return entry.promise
}

/** Agency installs: the location's stored session, else a location token minted from the company session. Null if neither. */
export async function ensureLocationSession(c, companyId, locationId, { strict = false } = {}) {
  const existing = await readSession(c, locationId, { strict })
  if (existing && existing.access_token) {
    return existing
  }
  if (!companyId) {
    return null
  }
  const companySession = await readSession(c, companyId, { strict })
  if (!companySession || !companySession.access_token) {
    log.warn('no location or company session to mint from', { companyId, locationId })
    return null
  }
  return mintOnce(c, companyId, locationId, strict)
}

/** Install lifecycle steps for the platform routes in server/index.mjs (INSTALL and UPDATE webhooks, /auth/sso). */
export const installLifecycle = Object.freeze({
  /** Agency bulk INSTALL: mint and store the location token now. Throws on failure (the caller logs it, best effort). */
  async mintLocation(c, companyId, locationId) {
    await ensureLocationSession(c, companyId, locationId)
  },
  /** UPDATE webhook: one forced refresh so the stored scopes are current. { refreshed, reason, retry } (see refreshNow). */
  async refreshNow(c, resourceId) {
    const result = await ghlSessionStorage(c).refreshNow(resourceId)
    rememberSession(c, resourceId, result.session)
    return { refreshed: !!result.session, reason: result.reason, retry: result.retry }
  },
  /** /auth/sso: the stored install for the payload's resource (strict reads; throws when the store is unreadable).
   * { companyId, locationId } of the stored session, or null when there is no usable install. */
  async findInstall(c, ids) {
    const session =
      ids.locationId && ids.companyId
        ? await ensureLocationSession(c, ids.companyId, ids.locationId, { strict: true })
        : await ghlSessionStorage(c).getSession(ids.resourceId, { strict: true })
    if (!session || !session.access_token) return null
    return { companyId: session.companyId || null, locationId: session.locationId || null }
  }
})
