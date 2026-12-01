// Ids on every line. An AsyncLocalStorage holds { appId, releaseId, requestId } for the request; process.getBuiltinModule needs no
// import, so the esbuild flags (package.json build:worker:server, RELEASE_ESBUILD_SERVER_COMMAND) and lint-worker stay untouched.
// Without a store (a runtime that lacks it) lines carry the app and release ids, constant per script, and no request id.
let als = null
let fixed = {}
try {
  const hooks = typeof process !== 'undefined' && typeof process.getBuiltinModule === 'function' ? process.getBuiltinModule('node:async_hooks') : null
  if (hooks && hooks.AsyncLocalStorage) als = new hooks.AsyncLocalStorage()
} catch (err) {
  // no store here: see above
}

function emit(level, msg, fields) {
  console.log(JSON.stringify({ level, msg, ...(fields || {}), ...((als && als.getStore()) || fixed) }))
}

export const log = {
  info: (msg, fields) => emit('info', msg, fields),
  warn: (msg, fields) => emit('warn', msg, fields),
  error: (msg, fields) => emit('error', msg, fields),
  /** Runs fn with the app id, release id and request id stamped on every line it writes and on everything it awaits. */
  withRequest: (env, requestId, fn) => {
    const ids = { requestId }
    if (env && env.APP_ID) ids.appId = env.APP_ID
    if (env && env.APP_RELEASE_ID) ids.releaseId = env.APP_RELEASE_ID
    if (als) return als.run(ids, fn)
    fixed = { ...(ids.appId ? { appId: ids.appId } : {}), ...(ids.releaseId ? { releaseId: ids.releaseId } : {}) }
    return fn()
  }
}

/** An error message safe for the log stream: query strings and fragments removed (they can carry an email or phone),
 * on one line, at most 200 characters. Use it for every err.message that is logged. */
export function safeMessage(err) {
  const raw = err && typeof err.message === 'string' ? err.message : String(err)
  return raw.replace(/[?#]\S*/g, '').replace(/\s+/g, ' ').trim().slice(0, 200)
}

/** What a route's 424 should say when err means the database is off (BackendNotReady, thrown by supabaseAs()) or a table
 * is missing (PostgREST PGRST205 / Postgres 42P01; the log line names the table), else ''. The route boundary answers it. */
export function dbMsg(err) {
  if (err && err.name === 'BackendNotReady') return "Database isn't turned on yet"
  if (err && err.code === 'PGRST106') {
    log.warn('database schema not served yet', { code: err.code, error: safeMessage(err) })
    return 'The database is still starting up. Try again in a minute.'
  }
  if (!err || (err.code !== 'PGRST205' && err.code !== '42P01')) return ''
  log.warn('table missing', { code: err.code, error: safeMessage(err) })
  return 'A database table this page needs is missing.'
}

// Scrubbing for the GHL failure message. The same eight rules, the same phone rule and the same order as the outbound Worker
// (apps/marketplace-ai/cloudflare/outbound/src/upstream-log.ts): keep the two copies identical. The JWT, 32+ key and email
// rules start only at the start of a run (lookbehind), so the scrub is linear in the input; a name=value rule also takes the
// credential after any single scheme word (Basic, Token, ApiKey, Bot, SSWS, ...).
const SCRUBS = [
  [/(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]{8,}){1,2}/g, '[token]'],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [token]'],
  [/\b(?:pit|sk|pk|ghp|gho|ghu|ghs|ghr)[-_][A-Za-z0-9_-]{16,}/g, '[key]'],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, '[key]'],
  [/AIza[0-9A-Za-z_-]{35}/g, '[key]'],
  [/(?<![A-Za-z0-9_-])(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{32,}(?![A-Za-z0-9_-])/g, '[key]'],
  [/((?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|secret|password|token|authorization)["']?\s*[:=]\s*["']?)(?!\[|Bearer\b)(?:[A-Za-z][A-Za-z0-9_-]*\s+)?[^\s"',;)}\]]{4,}/gi, '$1[redacted]'],
  [/(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]']
]
const PHONE = /\+?\d[\d\s().-]{7,}\d/g

function scrubText(text) {
  let out = text.replace(/[?#]\S*/g, '')
  for (const [pattern, replacement] of SCRUBS) out = out.replace(pattern, replacement)
  out = out.replace(PHONE, (run) => (run.replace(/\D/g, '').length >= 9 ? '[phone]' : run))
  // redact first, cut last: a token straddling the cut must never survive
  return out.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300)
}

/** GHL's message (a string, or an array of strings) of a failure body, scrubbed and cut to 300 characters; '' when the body is not
 * JSON or has no message. That one field only: never meta, error_description or any contact data. */
export function ghlMessage(body) {
  try {
    const parsed = JSON.parse(body)
    const raw = parsed && (Array.isArray(parsed.message) ? parsed.message.filter((m) => typeof m === 'string').join('; ') : parsed.message)
    return typeof raw === 'string' ? scrubText(raw) : ''
  } catch (err) {
    return ''
  }
}
