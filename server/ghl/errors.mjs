// HighLevel call errors (design 2026-10-19 sections 3.3 and 3.4). Platform file: the builder rewrites it every turn.
// A failed ghl.call is sorted into one type; the route boundary (handler.mjs) answers the flat body of GhlError.body().
// An unrecognised 401 is denied, never token_invalid: token_invalid only comes from a refused token refresh.
import { ghlMessage } from '../log.mjs'

// HighLevel IAM's own denial messages (apps/iam/src/v2/v2.service.ts), answered as a 401 through the gateway:
//   "The token is not authorized for this scope."
//   "This route is not yet supported by the IAM Service. Please reach out to the Platform team to get it added."
// Lower-case substrings, matched case-insensitively anywhere in the body. Add captured live bodies here and nowhere else.
export const IAM_SCOPE_DENIAL_MESSAGES = ['not authorized for this scope']
export const IAM_UNKNOWN_ROUTE_MESSAGES = ['route is not yet supported']

// Response headers that may carry HighLevel's request id; the first one present becomes traceId.
const TRACE_HEADERS = ['x-trace-id', 'x-request-id', 'x-amzn-trace-id', 'cf-ray']

// type -> HTTP status of the route's answer. Informational only: every consumer keys on the body's error type.
// upstream, unknown_operation and unknown answer 424, not 5xx: the preview reads any /api 5xx as a crashed backend.
export const GHL_ERROR_STATUS = {
  scope_missing: 403,
  forbidden: 403,
  denied: 403,
  token_invalid: 409,
  conflict: 409,
  validation: 422,
  not_found: 404,
  rate_limited: 429,
  upstream: 424,
  unknown_operation: 424,
  unknown: 424,
  app_bug: 500
}

// Types whose answer carries HighLevel's own message (scrubbed, at most 200 characters) as detail.
const DETAIL_TYPES = new Set(['validation', 'conflict', 'not_found', 'forbidden', 'denied'])

// The body's message: product words, never the platform's name (white-label agencies install apps under their brand).
const GHL_ERROR_MESSAGES = {
  scope_missing: "This app needs a permission it has not been approved for. Ask your agency admin to approve the app's updated permissions.",
  token_invalid: "This app's connection to your CRM is no longer valid. Ask your agency to reinstall the app.",
  forbidden: 'Your CRM account is not allowed to do this.',
  denied: 'The CRM refused this request.',
  not_found: 'The CRM could not find that record.',
  validation: 'The CRM did not accept the information sent.',
  conflict: 'The CRM reported a conflict with existing data.',
  rate_limited: 'The CRM is limiting requests right now. Try again in a few seconds.',
  upstream: 'The CRM did not respond. Try again in a moment.',
  unknown_operation: 'The CRM does not support this action for apps yet.',
  app_bug: 'Something went wrong in this app.',
  unknown: 'The CRM request failed.'
}

/** One typed HighLevel call failure. Routes let it escape: mountGhl's boundary answers body() with status. */
export class GhlError extends Error {
  constructor(type, fields) {
    const known = Object.prototype.hasOwnProperty.call(GHL_ERROR_STATUS, type) ? type : 'unknown'
    super(GHL_ERROR_MESSAGES[known])
    const f = fields || {}
    this.name = 'GhlError'
    this.type = known
    this.status = GHL_ERROR_STATUS[known]
    this.opId = typeof f.opId === 'string' ? f.opId.slice(0, 120) : null
    this.upstreamStatus = typeof f.upstreamStatus === 'number' ? f.upstreamStatus : null
    this.detail = DETAIL_TYPES.has(known) && typeof f.detail === 'string' && f.detail ? f.detail.slice(0, 200) : undefined
    this.scope = typeof f.scope === 'string' && f.scope ? f.scope : undefined
    this.retryAfter = typeof f.retryAfter === 'number' && Number.isFinite(f.retryAfter) ? f.retryAfter : undefined
    this.traceId = typeof f.traceId === 'string' && f.traceId ? f.traceId : undefined
    this.hint = typeof f.hint === 'string' ? f.hint.slice(0, 300) : undefined
  }

  /** The flat answer body: { error, message, detail?, scope?, retryAfter?, traceId }. handler.mjs adds hint to a
   * preview app_bug. */
  body(fallbackTraceId) {
    const out = { error: this.type, message: this.message }
    if (this.detail) out.detail = this.detail
    if (this.scope) out.scope = this.scope
    if (this.retryAfter !== undefined) out.retryAfter = this.retryAfter
    out.traceId = this.traceId || fallbackTraceId || null
    return out
  }

  /** The log line's fields: never a body, never a token. */
  logFields() {
    return { type: this.type, opId: this.opId, status: this.upstreamStatus, traceId: this.traceId || null }
  }
}

/** Thrown where GHL_TEST_ACCESS_TOKEN is bound (candidate, sandbox): only the test location can be called. */
export class TestLocationOnly extends Error {
  constructor(resourceId, detail, needs) {
    super(detail || 'Only the test location (GHL_TEST_LOCATION_ID) can be called here; got ' + resourceId)
    this.name = 'TestLocationOnly'
    this.needs = needs
  }
}

function lowerBody(bodyText) {
  return String(bodyText || '').slice(0, 4000).toLowerCase()
}

function matchesAny(lower, phrases) {
  return phrases.some((phrase) => lower.indexOf(String(phrase).toLowerCase()) !== -1)
}

/** 'scope_missing' or 'unknown_operation' when a 401 body is one of IAM's own denials, else undefined. */
export function iamDenialType(bodyText) {
  const lower = lowerBody(bodyText)
  if (matchesAny(lower, IAM_SCOPE_DENIAL_MESSAGES)) return 'scope_missing'
  if (matchesAny(lower, IAM_UNKNOWN_ROUTE_MESSAGES)) return 'unknown_operation'
  return undefined
}

/** HighLevel's request id from the response headers (letters, digits and . _ : - only, at most 64), or undefined. */
export function traceIdOf(headers) {
  if (!headers || typeof headers.get !== 'function') return undefined
  for (const name of TRACE_HEADERS) {
    const value = headers.get(name)
    if (value) {
      const clean = String(value).replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 64)
      if (clean) return clean
    }
  }
  return undefined
}

/**
 * Sorts one HighLevel answer that is not ok (design section 3.3):
 *   401 + IAM scope text -> scope_missing; 401 + IAM unknown-route text -> unknown_operation;
 *   401 after a refused refresh (or a token that can never be refreshed) -> token_invalid; any other 401 -> denied;
 *   403 naming a known scope -> scope_missing; 403 -> forbidden; 404 -> not_found; 400/422 -> validation;
 *   409 -> conflict; 429 -> rate_limited (+ retryAfter); 5xx -> upstream; anything else -> unknown.
 * answer: { status, bodyText, headers, opId, refreshRefused, knownScopes }.
 */
export function sortGhlFailure(answer) {
  const status = answer.status
  const lower = lowerBody(answer.bodyText)
  const fields = {
    opId: answer.opId,
    upstreamStatus: status,
    detail: (ghlMessage(answer.bodyText || '') || '').slice(0, 200),
    traceId: traceIdOf(answer.headers)
  }
  if (status === 401) {
    const iam = iamDenialType(answer.bodyText)
    if (iam) return new GhlError(iam, fields)
    return new GhlError(answer.refreshRefused ? 'token_invalid' : 'denied', fields)
  }
  if (status === 403) {
    const scope = (answer.knownScopes || []).find((name) => lower.indexOf(String(name).toLowerCase()) !== -1)
    return scope ? new GhlError('scope_missing', { ...fields, scope }) : new GhlError('forbidden', fields)
  }
  if (status === 404) return new GhlError('not_found', fields)
  if (status === 400 || status === 422) return new GhlError('validation', fields)
  if (status === 409) return new GhlError('conflict', fields)
  if (status === 429) {
    const headers = answer.headers
    const retry = Number(headers && typeof headers.get === 'function' ? headers.get('retry-after') : NaN)
    return new GhlError('rate_limited', { ...fields, retryAfter: Number.isFinite(retry) && retry >= 0 ? retry : undefined })
  }
  if (status >= 500) return new GhlError('upstream', fields)
  return new GhlError('unknown', fields)
}
