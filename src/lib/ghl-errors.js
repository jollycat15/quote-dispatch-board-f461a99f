// The browser side of the HighLevel runtime (design 2026-10-19 section 3.4). Platform file: the builder rewrites it
// every turn. Turns a failed request (a Response from apiFetch(), a thrown Error, a status number) into words a CRM user
// can act on, keyed on the server's { error } type, never on the HTTP status alone. Never show a response body; a plain
// Error thrown by the app or the browser (no status, no code) shows its own message in the preview, see plainErrorMessage().
//
// HighLevel call failures answer { error: <type>, message, detail?, scope?, retryAfter?, traceId } and apiFetch() puts
// that on res.ghlError. Also understood: error.code from ssoLogin()/apiFetch() (not_in_ghl, not_installed,
// sso_unavailable, sso_failed), the test-copy session notice, res.needsYou (test-location, backend-not-ready),
// a 401 session, a 404 or 429 from the app's own routes, and a TypeError (offline).

export const GHL_ERROR_TYPES = ['scope_missing', 'token_invalid', 'forbidden', 'denied', 'not_found', 'validation', 'conflict', 'rate_limited', 'upstream', 'unknown_operation', 'app_bug', 'unknown']

const GHL_WORDS = {
  scope_missing: { kind: 'permission', title: 'This app needs an extra permission', description: "Ask your agency admin to approve the app's updated permissions, then reload the page.", actionLabel: '' },
  token_invalid: { kind: 'reinstall', title: 'The app needs to be reinstalled', description: "The app's connection to your CRM is no longer valid. Ask your agency to reinstall the app, then try again.", actionLabel: '' },
  forbidden: { kind: 'forbidden', title: "You don't have access to this", description: 'Your CRM account is not allowed to do this.', actionLabel: 'Try again' },
  denied: { kind: 'denied', title: 'The CRM refused this request', description: 'The CRM did not allow this request.', actionLabel: 'Try again' },
  not_found: { kind: 'not-found', title: "We couldn't find that", description: 'It may have been deleted or moved.', actionLabel: 'Try again' },
  validation: { kind: 'validation', title: 'Some details need fixing', description: 'The CRM did not accept the information sent.', actionLabel: 'Try again' },
  conflict: { kind: 'conflict', title: 'This conflicts with existing data', description: 'The CRM reported a conflict.', actionLabel: 'Try again' },
  rate_limited: { kind: 'rate-limit', title: 'Too many requests right now', description: 'The CRM is limiting requests for a moment. Wait a few seconds, then try again.', actionLabel: 'Try again' },
  upstream: { kind: 'upstream', title: "The CRM isn't responding", description: 'The CRM did not answer in time. Try again in a moment.', actionLabel: 'Try again' },
  unknown_operation: { kind: 'unsupported', title: "This action isn't available yet", description: "The CRM doesn't support this action for apps yet. The App Studio team has been notified.", actionLabel: '' },
  app_bug: { kind: 'app-bug', title: 'Something went wrong in this app', description: 'Try again. If it keeps happening, tell the app developer.', actionLabel: 'Try again' },
  unknown: { kind: 'unknown', title: "We couldn't load this page", description: 'Something went wrong on our side. Try again in a moment.', actionLabel: 'Try again' }
}

function ghlBodyOf(error, server) {
  if (server && typeof server === 'object' && typeof server.error === 'string') return server
  const g = error && error.ghlError
  if (g && typeof g.type === 'string') {
    return { error: g.type, message: g.message, detail: g.detail, scope: g.scope, retryAfter: g.retryAfter, traceId: g.traceId }
  }
  return null
}

// The type's words, plus the CRM's own message (only for detail types; the server sends none otherwise) and the reference id.
function withFacts(words, body) {
  const detail = body && typeof body.detail === 'string' ? body.detail : ''
  const traceId = body && typeof body.traceId === 'string' ? body.traceId : ''
  let description = words.description
  if (detail) description = description + ' The CRM said: "' + detail + '"'
  if (traceId) description = description + ' (Reference: ' + traceId + ')'
  return { kind: words.kind, title: words.title, description, actionLabel: words.actionLabel, detail, traceId }
}

// A plain Error thrown by app or browser code (no HTTP status, no code, no server answer): its own message is the real
// cause, so show it, first line only (never a stack), cut to 300 characters. A message that looks like it carries a secret
// (a JWT, a bearer/basic credential, token=/secret=/password=/api key=, a 32+ character key) is not shown.
function plainErrorMessage(error, status, code, needs, serverError) {
  // Preview only (the Vite dev server the developer builds in): a built draft/live bundle keeps the generic copy, so an
  // app that throws a server body or SQL text never shows it to its end users.
  if (!import.meta.env.DEV) return ''
  if (!(error instanceof Error) || status || code || needs || serverError) return ''
  const line = String(error.message || '').split(String.fromCharCode(10))[0].trim()
  if (!line) return ''
  if (/eyJ[0-9A-Za-z_-]{10,}|[0-9A-Za-z_-]{32,}|(bearer|basic) +[^ ]|(token|secret|password|passwd|api[_-]?key|authorization) *[:=]/i.test(line)) return ''
  return line.length > 300 ? line.slice(0, 297) + '...' : line
}

// RD-2 L11: inside the App Studio preview (the preview marks its documents) a 401 with no test sign-in means no account has
// been chosen yet, not an expired session.
const TEST_LOCATION_WORDS = { kind: 'test-location', title: 'This page shows HighLevel data', description: 'Use Try it in HighLevel at the top of App Studio to see it.', actionLabel: '' }
function previewWithoutAccount() {
  try {
    if (typeof window === 'undefined' || window.__appStudioPreview !== 1) return false
    const token = window.__appStudioTestIdentity
    if (!token) return true
    // The identity is base64url(payload JSON) + '.' + signature. Read only to tell "no sub-account picked" (the backend mints
    // activeLocation 'test-location-unset' until one is) or a lapsed identity; the server still verifies it.
    const claims = JSON.parse(atob(token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')))
    if (!claims || !claims.activeLocation || claims.activeLocation === 'test-location-unset') return true
    return typeof claims.exp === 'number' && claims.exp * 1000 <= Date.now()
  } catch (e) {
    return true
  }
}

export function toUserError(error, server = '') {
  const serverError = typeof server === 'string' ? server : server && typeof server.error === 'string' ? server.error : ''
  const code = error && typeof error.code === 'string' ? error.code : ''
  const needs = error && error.needsYou && typeof error.needsYou.kind === 'string' ? error.needsYou.kind : ''
  const status = typeof error === 'number' ? error : error && typeof error.status === 'number' ? error.status : 0
  if (code === 'not_in_ghl') {
    return { kind: 'not-in-ghl', title: 'Open this app inside your CRM', description: 'This page needs your CRM sign-in. Open the app from your CRM account to use it.', actionLabel: '' }
  }
  if (code === 'not_installed') {
    return { kind: 'not-installed', title: "This app isn't installed here yet", description: 'Install the app for this account, or ask an admin to, then reload the page.', actionLabel: 'Try again' }
  }
  if (code === 'sso_unavailable') {
    return { kind: 'sso-unavailable', title: "Sign-in isn't available right now", description: 'The sign-in service is not responding. Try again in a moment.', actionLabel: 'Try again' }
  }
  // Before the test-copy notice: with no sub-account the preview's 401 body is that notice, and it must read as this card.
  if (status === 401 && previewWithoutAccount()) return TEST_LOCATION_WORDS
  if (serverError.indexOf('Sessions on the test copy') === 0) {
    return { kind: 'test-identity', title: 'Open this app from App Studio', description: "The test copy needs a test sign-in. Use Try it in HighLevel at the top of App Studio.", actionLabel: '' }
  }
  if (needs === 'test-location' || serverError === 'TestLocationOnly') {
    return TEST_LOCATION_WORDS
  }
  if (needs === 'backend-not-ready' || serverError === 'BackendNotReady') {
    return { kind: 'backend-not-ready', title: "The app's database isn't ready yet", description: 'The database is not turned on or is missing a table. Turn it on in App Studio, then reload the page.', actionLabel: 'Try again' }
  }
  const body = ghlBodyOf(error, server)
  const type = body ? body.error : serverError
  if (Object.prototype.hasOwnProperty.call(GHL_WORDS, type)) return withFacts(GHL_WORDS[type], body)
  if (status === 401 || code === 'sso_failed') {
    return { kind: 'auth', title: "We couldn't confirm your sign-in", description: 'Your session may have expired. Reload the page to sign in again.', actionLabel: 'Reload page' }
  }
  if (status === 404) {
    return { kind: 'not-found', title: "We couldn't find that", description: 'It may have been deleted or moved. Go back and pick another item.', actionLabel: 'Try again' }
  }
  if (status === 429) {
    return { kind: 'rate-limit', title: 'Too many requests right now', description: 'The CRM is limiting requests for a moment. Wait a few seconds, then try again.', actionLabel: 'Try again' }
  }
  if (status === 0 && error instanceof TypeError) {
    return { kind: 'offline', title: "We couldn't reach the server", description: 'Check your internet connection, then try again.', actionLabel: 'Try again' }
  }
  const fallback = withFacts(GHL_WORDS.unknown, null)
  const plain = plainErrorMessage(error, status, code, needs, serverError)
  return plain ? { ...fallback, description: plain } : fallback
}

/** The "error" string of a failed Response's JSON body ('' when there is none). Only used to pick a message. */
export async function readServerError(error) {
  if (!error || typeof error.clone !== 'function') return ''
  try {
    const body = await error.clone().json()
    return body && typeof body.error === 'string' ? body.error : ''
  } catch (e) {
    return ''
  }
}

/** The whole { error, message, detail?, scope?, retryAfter?, traceId } body of a failed Response, or null. */
export async function readGhlError(error) {
  if (!error || typeof error.clone !== 'function') return null
  try {
    const body = await error.clone().json()
    return body && typeof body.error === 'string' ? body : null
  } catch (e) {
    return null
  }
}
