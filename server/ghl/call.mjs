// ghl.call, the only way a v2 app reaches HighLevel (design 2026-10-19 section 3.2). Platform file: the builder
// rewrites it every turn. Steps: look up the operation id, fill its path parameters, check the install's scopes
// before any network call, get the session, send, and sort a failure into one typed GhlError (errors.mjs).
import registry from './registry.json' with { type: 'json' }
import { getEnv, ghlApiBase } from '../env.mjs'
import { draftStore } from '../supabase.mjs'
import { log } from '../log.mjs'
import { GhlError, TestLocationOnly, iamDenialType, sortGhlFailure } from './errors.mjs'
import { ensureLocationSession, readSession, refreshSessionAfterDenial, tokenGuardsOn } from './session.mjs'
import { missingScope } from './scopes.mjs'

const GHL_API_VERSION = 'v3'
const CALL_TIMEOUT_MS = 30000
// An operation that requires an Idempotency-Key does its work before it answers (a Managed Agent execute runs the whole
// agent turn), so it gets the longer limit.
const IDEMPOTENT_CALL_TIMEOUT_MS = 120000
const MAX_IDEMPOTENCY_KEY_LENGTH = 128
const OPERATIONS = registry.operations
const KNOWN_SCOPES = Array.from(new Set(Object.values(OPERATIONS).flatMap((op) => op.scopes || [])))

function operationOf(opId) {
  return typeof opId === 'string' && Object.prototype.hasOwnProperty.call(OPERATIONS, opId) ? OPERATIONS[opId] : undefined
}

/** The class of the stored token: HighLevel's own userType on the token response, else the row's ids (a location row
 * carries a locationId, a company row only a companyId). Undefined when the row says neither (the check is skipped). */
function tokenClassOf(session) {
  if (!session) return undefined
  if (session.userType === 'Location' || session.userType === 'Company') return session.userType
  if (session.locationId) return 'Location'
  return session.companyId ? 'Company' : undefined
}

/** Three callable ids of the same module (the text before the first dot), for the log hint. */
function nearIds(opId) {
  const text = typeof opId === 'string' ? opId : ''
  const dot = text.indexOf('.')
  const prefix = dot > 0 ? text.slice(0, dot + 1) : ''
  return Object.keys(OPERATIONS)
    .filter((id) => (!OPERATIONS[id].deprecated || OPERATIONS[id].deprecatedAllowed) && prefix && id.indexOf(prefix) === 0)
    .slice(0, 3)
}

/** Logs the failure ({ type, opId, status, traceId }, plus a hint for app bugs) and returns it. */
function report(err) {
  log.warn('ghl call failed', { ...err.logFields(), ...(err.hint ? { hint: err.hint } : {}) })
  if (err.type === 'unknown_operation' && err.upstreamStatus === 401) {
    // HighLevel does not serve an operation our registry lists: the platform alert line (registry or route data out of date).
    log.error('ghl_route_unsupported', { opId: err.opId, traceId: err.traceId || null })
  }
  return err
}

function fail(type, opId, fields) {
  return report(new GhlError(type, { opId, ...(fields || {}) }))
}

// The keys a call passed as path, for a hint: identifier-like names only (at most 5), never a value.
function passedKeys(params) {
  if (!params || typeof params !== 'object') return ' (no path given)'
  const keys = Object.keys(params)
  const shown = keys.filter((key) => /^[A-Za-z0-9_]{1,40}$/.test(key)).slice(0, 5)
  return ' (got path: { ' + shown.join(', ') + (keys.length > shown.length ? (shown.length ? ', …' : '…') : '') + ' })'
}

function fillPath(op, params, opId) {
  let out = op.pathTemplate
  for (const name of op.pathParams || []) {
    const value = params ? params[name] : undefined
    if (value === undefined || value === null || value === '') {
      throw fail('app_bug', opId, { hint: 'path.' + name + ' is required for ' + opId + passedKeys(params) })
    }
    if (String(value) === '.' || String(value) === '..') {
      throw fail('app_bug', opId, { hint: 'path.' + name + ' must not be . or .. for ' + opId })
    }
    out = out.split('{' + name + '}').join(encodeURIComponent(String(value)))
  }
  return out
}

function queryString(query) {
  if (!query || typeof query !== 'object') return ''
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue
    if (Array.isArray(value)) {
      for (const item of value) search.append(key, String(item))
    } else {
      search.append(key, String(value))
    }
  }
  const text = search.toString()
  return text ? '?' + text : ''
}

async function readBody(res) {
  if (res.status === 204) return null
  const text = await res.text()
  if (!text) return null
  const type = res.headers.get('content-type') || ''
  if (type.indexOf('json') === -1) return text
  try {
    return JSON.parse(text)
  } catch (err) {
    return text
  }
}

/** ghl.call(opId, { c, resourceId, path, query, body, companyId, idempotencyKey }): see server/ghl/index.mjs. */
export async function call(opId, options) {
  const o = options || {}
  const op = operationOf(opId)
  if (!op || (op.deprecated && !op.deprecatedAllowed)) {
    const why = !op
      ? 'unknown id'
      : op.notForApps
      ? 'not available to apps (no grantable scope or token type)'
      : op.notServed
      ? 'HighLevel does not serve this route to apps'
      : 'deprecated'
    const next = op && op.replacedBy ? operationOf(op.replacedBy) : undefined
    const nextPath = next && next.pathParams && next.pathParams.length ? ' (path: { ' + next.pathParams.join(', ') + ' })' : ''
    const hint = why + (op && op.replacedBy ? '; use ' + op.replacedBy + nextPath : '; near: ' + nearIds(opId).join(', '))
    throw fail('unknown_operation', typeof opId === 'string' ? opId : null, { hint })
  }
  const c = o.c
  if (!c || typeof c.get !== 'function') throw fail('app_bug', opId, { hint: 'pass the request context as { c }' })
  const resourceId = o.resourceId
  if (typeof resourceId !== 'string' || !resourceId) {
    throw fail('app_bug', opId, { hint: 'resourceId (a locationId or companyId) is required' })
  }
  if (o.body !== undefined && (op.method === 'GET' || op.method === 'HEAD')) {
    throw fail('app_bug', opId, { hint: opId + ' is a ' + op.method + ' call and takes no body; use query for parameters' })
  }
  // Only an operation that requires an Idempotency-Key reads idempotencyKey; every other call ignores it. The app's own
  // key makes its retry of the same action safe; without one a fresh key per call still covers the refresh retry below.
  let idempotencyKey
  if (op.idempotencyKey) {
    idempotencyKey = o.idempotencyKey === undefined || o.idempotencyKey === null ? crypto.randomUUID() : o.idempotencyKey
    // Printable ASCII only: anything else would make Headers.set throw after the session work.
    if (typeof idempotencyKey !== 'string' || !idempotencyKey.trim() || idempotencyKey.length > MAX_IDEMPOTENCY_KEY_LENGTH || /[^\x20-\x7E]/.test(idempotencyKey)) {
      throw fail('app_bug', opId, { hint: 'idempotencyKey must be a non-empty printable-ASCII string of at most ' + MAX_IDEMPOTENCY_KEY_LENGTH + ' characters' })
    }
  }
  const env = getEnv(c)
  const url = ghlApiBase(env) + fillPath(op, o.path, opId) + queryString(o.query)
  const testToken = !!env.GHL_TEST_ACCESS_TOKEN

  let accessToken
  let installScopes
  let tokenClass
  if (testToken) {
    // Candidate and sandbox: the pushed test token only, never refreshed.
    if (!env.GHL_TEST_LOCATION_ID || resourceId !== env.GHL_TEST_LOCATION_ID) {
      throw new TestLocationOnly(resourceId)
    }
    accessToken = env.GHL_TEST_ACCESS_TOKEN
    tokenClass = 'Location' // the test install is one sub-account
    // The platform pushes the scopes the test install was granted. Absent or empty: no check (the call goes out and
    // only HighLevel's answer can name a missing scope).
    const grantedScopes = String(env.GHL_TEST_SCOPES || '').split(',').map((scope) => scope.trim()).filter(Boolean)
    if (grantedScopes.length > 0) installScopes = grantedScopes
  } else if (env.APP_ENV === 'preview' && !draftStore(env)) {
    // The sandbox keeps no stored sessions: until a test token is pushed there is nothing to call with.
    throw new TestLocationOnly(resourceId, 'Pick a test sub-account first', 'test-location')
  } else {
    // One read per resource per request (session.mjs readSession): parallel calls share it.
    let session = await readSession(c, resourceId)
    if (!session || !session.access_token) {
      const companyId = o.companyId || c.get('companyId')
      if (companyId && companyId !== resourceId) {
        try {
          session = await ensureLocationSession(c, companyId, resourceId)
        } catch (err) {
          // HighLevel answered the exchange 429, or the company is still cooling down after one (session.mjs, no call
          // made): rate_limited, keyed on the status the error carries.
          if (err && err.status === 429 && tokenGuardsOn(c)) {
            throw fail('rate_limited', opId, { upstreamStatus: 429, retryAfter: err.retryAfter })
          }
          // The agency token mint failed (a plain Error from the exchange, or a TypeError on a network failure).
          const refused = /failed: 401( |$)/.test(String(err && err.message))
          throw fail(refused ? 'token_invalid' : 'upstream', opId, refused ? { upstreamStatus: 401 } : {})
        }
      }
    }
    if (!session || !session.access_token) {
      throw fail('forbidden', opId, { detail: 'The app is not installed for this account.' })
    }
    accessToken = session.access_token
    installScopes = session.scopes
    tokenClass = tokenClassOf(session)
  }

  // Token type check before any network call: HighLevel IAM allows an operation's scope for certain token types only
  // (op.iam.authClasses, Location and/or Company); a wrong type is rejected as "This authClass type is not allowed".
  const accepted = op.iam && op.iam.authClasses
  if (tokenClass && Array.isArray(accepted) && accepted.length > 0 && accepted.indexOf(tokenClass) === -1) {
    const needed = accepted.join(' or ')
    throw fail('forbidden', opId, {
      detail: 'This action needs a ' + needed + ' token, but this call used a ' + tokenClass + ' token.',
      hint: opId + ' needs a ' + needed + ' token' + (needed === 'Company' ? (testToken ? ' (an agency-only action: it cannot be tested on the test sub-account)' : ' (pass the companyId as resourceId)') : ' (pass a locationId as resourceId)') + '; the session here is ' + tokenClass
    })
  }

  // Scope check before any network call. A row without a scopes list skips it (as in v1); an operation with no
  // documented scope (scopeUnknown) is let through and only HighLevel's answer can name a missing scope.
  if (!op.scopeUnknown && (!testToken || installScopes)) {
    if (!testToken && (!Array.isArray(installScopes) || installScopes.length === 0)) log.info('token_scopes_absent', { opId })
    const lacking = missingScope(op.scopes, installScopes)
    if (lacking) throw fail('scope_missing', opId, { scope: lacking })
  }

  const body = o.body === undefined ? undefined : JSON.stringify(o.body)
  const timeoutMs = op.idempotencyKey ? IDEMPOTENT_CALL_TIMEOUT_MS : CALL_TIMEOUT_MS
  const send = async (token) => {
    const headers = new Headers()
    headers.set('Authorization', 'Bearer ' + token)
    headers.set('Version', GHL_API_VERSION)
    headers.set('Accept', 'application/json')
    if (body !== undefined) headers.set('Content-Type', 'application/json')
    if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey)
    try {
      return await fetch(url, { method: op.method, headers, body, signal: AbortSignal.timeout(timeoutMs) })
    } catch (err) {
      throw fail('upstream', opId, {})
    }
  }

  let res = await send(accessToken)
  if (res.status === 401 && !testToken) {
    // IAM's own denial (scope or unknown route) needs no refresh; any other 401: refresh ONCE and retry once.
    const first = await res.text().catch(() => '')
    if (iamDenialType(first)) {
      throw report(sortGhlFailure({ status: 401, bodyText: first, headers: res.headers, opId, refreshRefused: false, knownScopes: KNOWN_SCOPES }))
    }
    let next
    try {
      next = await refreshSessionAfterDenial(c, resourceId, accessToken)
    } catch (err) {
      // The refresh is unavailable for now (HighLevel refused or timed out): not a confirmed bad token.
      throw fail('upstream', opId, { upstreamStatus: 401 })
    }
    if (!next || !next.access_token) {
      // The refresh was refused (invalid_grant) or the install is gone: the one confirmed "reinstall".
      throw fail('token_invalid', opId, { upstreamStatus: 401 })
    }
    res = await send(next.access_token)
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    // A refused refresh is handled above (token_invalid). Here a 401 is denied: a test token is never refreshed, and a
    // refresh that worked made the retried token fine.
    throw report(sortGhlFailure({ status: res.status, bodyText: text, headers: res.headers, opId, refreshRefused: false, knownScopes: KNOWN_SCOPES }))
  }
  return readBody(res)
}
