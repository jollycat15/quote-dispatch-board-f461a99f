import { GHL_ERROR_TYPES } from './ghl-errors.js'

let inMemoryToken = null
let tokenExpiresAt = null
let refreshTimer = null
let pendingLogin = null

// "Open as me": #ti=<test identity token>, read once, stripped, held in memory only (never in storage), used as the /api/* bearer.
function captureTestIdentity() {
  let token = null
  try {
    if (location.hash.startsWith('#ti=')) {
      token = location.hash.slice(4)
      history.replaceState(null, '', location.pathname + location.search)
    }
    return token || window.__appStudioTestIdentity || null
  } catch (err) {
    return token
  }
}

const testIdentityToken = captureTestIdentity()

const REFRESH_BEFORE_EXPIRY_MS = 5 * 60 * 1000
// Served without a session (the server's PUBLIC_API_PATHS): never wait for a sign-in first.
const PUBLIC_ROUTES = new Set(['api/config', 'api/health'])

function requestUserData() {
  return new Promise((resolve, reject) => {
    function onMessage(event) {
      if (event.source !== window.parent || !event.data || event.data.message !== 'REQUEST_USER_DATA_RESPONSE') {
        return
      }
      window.removeEventListener('message', onMessage)
      resolve(event.data.payload)
    }
    window.addEventListener('message', onMessage)
    window.parent.postMessage({ message: 'REQUEST_USER_DATA' }, '*')
    setTimeout(() => {
      window.removeEventListener('message', onMessage)
      reject(Object.assign(new Error('Open this app inside your CRM'), { code: 'not_in_ghl' }))
    }, 10000)
  })
}

function scheduleSilentRefresh() {
  if (refreshTimer) {
    clearTimeout(refreshTimer)
  }
  if (!tokenExpiresAt) {
    return
  }
  const delay = Math.max(tokenExpiresAt - Date.now() - REFRESH_BEFORE_EXPIRY_MS, 0)
  refreshTimer = setTimeout(() => {
    performSsoLogin().catch(() => {
      // Silent refresh failed; the next apiFetch()/requireAuth 401 surfaces it to the caller.
    })
  }, delay)
}

// Hung calls reject: sign-in 15 s, data calls 60 s (init.timeoutMs; 0 = off). A caller's signal is kept.
function withTimeout(signal, ms = 60000) {
  const timeout = ms ? AbortSignal.timeout(ms) : undefined
  return timeout && signal && AbortSignal.any ? AbortSignal.any([signal, timeout]) : signal || timeout
}

async function performSsoLogin() {
  const ssoPayload = await requestUserData()
  const res = await fetch(import.meta.env.BASE_URL + 'auth/sso', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ssoPayload }),
    signal: withTimeout(undefined, 15000)
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw Object.assign(new Error((body && body.error) || 'SSO exchange failed: ' + res.status), {
      code:
        res.status === 503
          ? 'sso_unavailable'
          : res.status === 401 && body && body.error === 'App not installed for this location'
            ? 'not_installed'
            : 'sso_failed'
    })
  }
  const data = await res.json()
  inMemoryToken = data.token
  tokenExpiresAt = Date.now() + data.expiresIn * 1000
  scheduleSilentRefresh()
  return data
}

/** Runs the SSO handshake and keeps the session JWT in memory. With a test identity (#ti=) the identity is the session. */
export async function ssoLogin() {
  if (testIdentityToken) {
    return { token: testIdentityToken, testIdentity: true }
  }
  // One handshake at a time: parallel apiFetch() calls share it.
  pendingLogin ??= performSsoLogin().finally(() => {
    pendingLogin = null
  })
  return pendingLogin
}

/** The current session token, or null before ssoLogin()/after it fails. */
export function getSessionToken() {
  return inMemoryToken || testIdentityToken
}

// The shared boundary's "needs you" answers, keyed on the body's error string (never on the status alone).
const NEEDS_YOU_BY_ERROR = { TestLocationOnly: 'test-location', scope_missing: 'scope-missing', token_invalid: 'token-invalid', BackendNotReady: 'backend-not-ready' }
// HighLevel call failures from server/ghl/ (the flat { error, message, detail?, scope?, retryAfter?, traceId } body).

async function readBoundaryError(res) {
  if (res.ok) return null
  try {
    const type = res.headers.get('content-type') || ''
    return type.indexOf('json') !== -1 ? await res.clone().json() : null
  } catch (err) {
    return null
  }
}

/** fetch() wrapper: adds the Bearer token. On a failed answer it reads the JSON { error } body once: Response.ghlError is { type, message, detail, scope, retryAfter, traceId } for a HighLevel call failure, Response.needsYou { kind, message } for the "needs you" answers and Response.scopeMissing { scope, message } for scope_missing; each is null otherwise. */
export async function apiFetch(path, init = {}) {
  const headers = new Headers(init.headers || {})
  // All leading slashes go: '//host/x' must stay a path on this origin, or the bearer token would leave it.
  const route = path.replace(/^\/+/, '')
  if (!getSessionToken() && !PUBLIC_ROUTES.has(route.split('?')[0])) {
    // One sign-in attempt first; if it fails, that error is the answer (no unauthenticated call).
    await ssoLogin()
  }
  const token = getSessionToken()
  if (token) {
    headers.set('Authorization', 'Bearer ' + token)
  }
  const url = import.meta.env.BASE_URL + route
  const { timeoutMs, ...rest } = init
  const res = await fetch(url, { ...rest, headers, signal: withTimeout(rest.signal, timeoutMs) })
  const body = await readBoundaryError(res)
  const type = body && typeof body.error === 'string' ? body.error : ''
  res.ghlError = GHL_ERROR_TYPES.includes(type)
    ? { type, message: body.message || '', detail: body.detail || '', scope: body.scope || null, retryAfter: typeof body.retryAfter === 'number' ? body.retryAfter : null, traceId: body.traceId || '' }
    : null
  res.needsYou = Object.prototype.hasOwnProperty.call(NEEDS_YOU_BY_ERROR, type) ? { kind: NEEDS_YOU_BY_ERROR[type], message: body.message } : null
  res.scopeMissing = type === 'scope_missing' ? { scope: body.scope || null, message: body.message } : null
  return res
}
