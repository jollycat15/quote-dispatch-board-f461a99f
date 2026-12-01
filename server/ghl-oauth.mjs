import { draftStore, privateDb } from './supabase.mjs'
import { ghlApiBase } from './env.mjs'
import { log, safeMessage } from './log.mjs'
import { createGhlSessionStorage, ghlResponseTimeIso, oauthErrorCode } from './ghl-session-storage.mjs'

const EXCHANGE_TIMEOUT_MS = 15000
const CLAIM_LEASE_SECONDS = 60
const WAIT_TIMEOUT_MS = 20000
const WAIT_INTERVAL_MS = 1000

/** status is the HTTP status the callback answers; reinstall means the code cannot be used again. */
export class OAuthExchangeError extends Error {
  constructor(message, status, reinstall = false) {
    super(message)
    this.name = 'OAuthExchangeError'
    this.status = status
    this.reinstall = reinstall
  }
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function claimExchange(supabase, codeHash, claimId) {
  const { data, error } = await supabase.rpc('claim_exchange', {
    p_code_hash: codeHash,
    p_claim_id: claimId,
    p_lease_seconds: CLAIM_LEASE_SECONDS
  })
  const row = Array.isArray(data) ? data[0] : data
  if (error || !row) {
    log.error('claim_exchange rpc failed', { error: error ? safeMessage(error) : 'no row returned' })
    throw new OAuthExchangeError('claim_exchange failed', 503)
  }
  return row
}

/** done always wins, so this has no claim_id or status condition. A failure is logged and swallowed: the tokens are stored. */
async function markDone(supabase, codeHash, resourceId) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const { error } = await supabase
      .from('oauth_exchanges')
      .update({ status: 'done', resource_id: resourceId })
      .eq('code_hash', codeHash)
    if (!error) {
      return
    }
    log.error('oauth_exchanges done write failed', { resourceId, error: safeMessage(error) })
  }
}

/** Only this claim's own still-claimed row: a done row (or a newer claim) is never overwritten. */
async function markFailed(supabase, codeHash, claimId, reason) {
  const { error } = await supabase
    .from('oauth_exchanges')
    .update({ status: 'failed', error: String(reason).slice(0, 200) })
    .eq('code_hash', codeHash)
    .eq('claim_id', claimId)
    .eq('status', 'claimed')
  if (error) {
    log.error('oauth_exchanges failed write failed', { error: safeMessage(error) })
  }
}

async function storedResult(env, resourceId) {
  const updatedAt = resourceId ? await createGhlSessionStorage(env).getSessionUpdatedAt(resourceId) : undefined
  if (updatedAt === undefined) {
    throw new OAuthExchangeError('stored install not found for a spent code', 410, true)
  }
  return { resourceId, replayed: true }
}

// A draft or version Worker (APP_ENV preview) holds no GHL_CLIENT_SECRET: the platform's auth proxy spends the code, and
// answers with the same token body (or { error } with a 4xx for a refused code). Live, and a preview that still holds the
// secret, call HighLevel directly.
async function postToken(env, url, code, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const proxy = env.APP_ENV === 'preview' && !env.GHL_CLIENT_SECRET && env.AUTH_PROXY_BASE ? env.AUTH_PROXY_BASE : null
  try {
    if (proxy) {
      return await fetch(proxy + '/oauth/exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, redirectUri: String(env.APP_BASE_URL || '').replace(/\/+$/, '') + '/oauth/callback' }),
        signal: controller.signal
      })
    }
    return await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.GHL_CLIENT_ID,
        client_secret: env.GHL_CLIENT_SECRET,
        grant_type: 'authorization_code',
        code
      }),
      signal: controller.signal
    })
  } finally {
    clearTimeout(timer)
  }
}

/** Spends an OAuth authorization code exactly once and returns { resourceId } (replayed: true when answered from the
 * ledger). Throws OAuthExchangeError. options: { timeoutMs, waitTimeoutMs, pollIntervalMs } (tests only). */
export async function exchange(env, code, options = {}) {
  const { timeoutMs = EXCHANGE_TIMEOUT_MS, waitTimeoutMs = WAIT_TIMEOUT_MS, pollIntervalMs = WAIT_INTERVAL_MS } = options
  if (env.APP_ENV === 'preview' && !draftStore(env)) {
    throw new OAuthExchangeError('OAuth installs are live-only', 404)
  }
  const url = ghlApiBase(env) + '/oauth/token'
  const codeHash = await sha256Hex(code)
  const claimId = crypto.randomUUID()
  const supabase = privateDb(env)

  let claim = await claimExchange(supabase, codeHash, claimId)
  const deadline = Date.now() + waitTimeoutMs
  while (!claim.claimed && claim.status === 'claimed') {
    if (Date.now() >= deadline) {
      throw new OAuthExchangeError('installation is still being completed', 503)
    }
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs))
    claim = await claimExchange(supabase, codeHash, claimId)
  }
  if (!claim.claimed) {
    return storedResult(env, claim.status === 'done' ? claim.resource_id : null)
  }

  let res
  try {
    res = await postToken(env, url, code, timeoutMs)
  } catch (err) {
    const reason = err.name === 'AbortError' ? 'timeout' : 'network error'
    log.error('oauth token exchange failed', { reason })
    await markFailed(supabase, codeHash, claimId, reason)
    throw new OAuthExchangeError('token exchange ' + reason, 502)
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    const refused = res.status >= 400 && res.status < 500
    log.error('oauth token exchange refused', { status: res.status })
    await markFailed(supabase, codeHash, claimId, oauthErrorCode(body) || 'http ' + res.status)
    throw new OAuthExchangeError('token exchange refused: ' + res.status, refused ? 400 : 502, refused)
  }

  const tokenResponse = await res.json()
  const resourceId = tokenResponse.locationId ?? tokenResponse.companyId
  if (!resourceId) {
    await markFailed(supabase, codeHash, claimId, 'token response missing locationId/companyId')
    throw new OAuthExchangeError('token response missing locationId/companyId', 502)
  }

  try {
    await createGhlSessionStorage(env).setSession(resourceId, tokenResponse, { installedAt: ghlResponseTimeIso(res) })
  } catch (err) {
    // The code is spent but nothing was stored: the row stays claimed (a retry after the lease is refused, then reinstall).
    log.error('failed to store oauth session', { resourceId, error: safeMessage(err) })
    throw new OAuthExchangeError('failed to store the install', 502)
  }
  await markDone(supabase, codeHash, resourceId)
  return { resourceId }
}
