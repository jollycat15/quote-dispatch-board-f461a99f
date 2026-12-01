import { privateDb } from './supabase.mjs'
import { ghlApiBase } from './env.mjs'
import { log, safeMessage } from './log.mjs'
import { withScopes } from './ghl/scopes.mjs'

/** ghl_tokens lives in ghl_private — only the live role (app_live) is granted it, so these queries work on the
 * live script only. Each call builds its own client from the platform-provided role token rather than sharing
 * one client across an unbounded number of requests. */
async function ownerSupabase(env) {
  return privateDb(env)
}

const AES_KEY_VERSION = 1
const REFRESH_LEASE_SECONDS = 60
const REFRESH_POLL_TIMEOUT_MS = 5000
const REFRESH_BACKOFF_SECONDS = 15
const REFRESH_FETCH_TIMEOUT_MS = 15000
// lease_owner of a lease kept after a failed refresh: callers inside the window use the stored row (no refresh storm)
const BACKOFF_OWNER = 'backoff'
const REFRESH_POLL_INTERVAL_MS = 300

// ── pure, SDK-independent helpers (unit-testable in isolation) ─────────────────────────────────────

export function bytesToBase64(bytes) {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

export function base64ToBytes(base64) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

export async function importAesKey(base64Key) {
  return crypto.subtle.importKey('raw', base64ToBytes(base64Key), { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt'
  ])
}

export async function encryptSessionData(aesKey, sessionData) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const plaintext = new TextEncoder().encode(JSON.stringify(sessionData))
  const ciphertextBytes = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, plaintext)
  return {
    ciphertext: bytesToBase64(new Uint8Array(ciphertextBytes)),
    iv: bytesToBase64(iv)
  }
}

export async function decryptSessionData(aesKey, ciphertextBase64, ivBase64) {
  const plaintextBytes = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(ivBase64) },
    aesKey,
    base64ToBytes(ciphertextBase64)
  )
  return JSON.parse(new TextDecoder().decode(plaintextBytes))
}

export function resourceTypeOf(sessionData) {
  if (sessionData && sessionData.locationId) {
    return 'location'
  }
  if (sessionData && sessionData.companyId) {
    return 'company'
  }
  return 'unknown'
}

export function isRowExpired(row) {
  if (!row || !row.expires_at) {
    return false
  }
  return new Date(row.expires_at).getTime() <= Date.now()
}

/** Exactly one concurrent caller wins the refresh lease for a resource. Returns { granted, tokenVersion }: the
 * version is the one read under the row lock, and is what the write-back must still find (compare-and-set). */
export async function claimRefresh(supabase, resourceId, owner, leaseSeconds = REFRESH_LEASE_SECONDS) {
  const { data, error } = await supabase.rpc('claim_refresh', {
    p_resource_id: resourceId,
    p_lease_seconds: leaseSeconds,
    p_owner: owner
  })
  if (error) {
    log.error('claim_refresh rpc failed', { resourceId, error: safeMessage(error) })
    return { granted: false, tokenVersion: null }
  }
  const row = Array.isArray(data) ? data[0] : data
  const granted = Boolean(row) && row.granted === true
  return { granted, tokenVersion: granted ? row.token_version : null }
}

/** Callers that lost the claim_refresh race wait for the winner to write the refreshed row instead of
 * refreshing themselves (a GHL refresh token is single-use — two simultaneous refreshes 400 the loser). */
export async function pollUntilFresh(
  readRowFn,
  resourceId,
  timeoutMs = REFRESH_POLL_TIMEOUT_MS,
  intervalMs = REFRESH_POLL_INTERVAL_MS
) {
  const deadline = Date.now() + timeoutMs
  let lastRow = null
  while (Date.now() < deadline) {
    lastRow = await readRowFn(resourceId)
    if (!isRowExpired(lastRow) || (lastRow && lastRow.lease_owner === BACKOFF_OWNER)) {
      return lastRow
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
  return lastRow
}

/** The OAuth 'error' field of a GHL failure body (e.g. 'invalid_grant'), or undefined. Only a short code-shaped value is
 * returned: it must start with a letter and hold letters, digits, '_' and '-' only, so a phone number, an email, an
 * address, a dotted name or any spaced free text is dropped. Safe to put in a message, a log line or the ledger. */
export function oauthErrorCode(body) {
  try {
    const parsed = JSON.parse(body)
    return parsed && typeof parsed.error === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(parsed.error)
      ? parsed.error
      : undefined
  } catch (err) {
    return undefined
  }
}

/** GHL's own time for a response (its Date header) as an ISO string; undefined when missing or not a date. */
export function ghlResponseTimeIso(res) {
  const ms = Date.parse((res && res.headers && res.headers.get('date')) || '')
  return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined
}

// A draft or version Worker (APP_ENV preview) holds no GHL_CLIENT_SECRET: the platform's auth proxy does the refresh. Live, and
// a preview that still holds the secret, call HighLevel directly.
function authProxyBase(env) {
  return env.APP_ENV === 'preview' && !env.GHL_CLIENT_SECRET && env.AUTH_PROXY_BASE ? env.AUTH_PROXY_BASE : null
}

export async function refreshGhlToken(env, refreshToken) {
  const proxy = authProxyBase(env)
  const res = await fetch(proxy ? proxy + '/oauth/refresh' : ghlApiBase(env) + '/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': proxy ? 'application/json' : 'application/x-www-form-urlencoded' },
    body: proxy
      ? JSON.stringify({ refreshToken })
      : new URLSearchParams({
          client_id: env.GHL_CLIENT_ID,
          client_secret: env.GHL_CLIENT_SECRET,
          grant_type: 'refresh_token',
          refresh_token: refreshToken
        }),
    signal: AbortSignal.timeout(REFRESH_FETCH_TIMEOUT_MS)
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    // Status and the OAuth error code only: the body can echo the token or the user's data.
    const code = oauthErrorCode(body)
    const err = new Error('GHL token refresh failed: ' + res.status + (code ? ' ' + code : ''))
    err.code = code
    throw err
  }
  return res.json()
}

// ── Supabase-backed session storage ─────────────────────────────────────────────────────────────────

export function createGhlSessionStorage(env) {
  const aesKeyPromise = importAesKey(env.GHL_TOKEN_KEY)
  // The preview has no GHL_TOKEN_KEY (live-only), so this rejects; without a handler the unhandled rejection
  // killed 'node --watch server/dev.mjs' before any request. Every later await still rejects, so a call that
  // really needs the key still fails loudly.
  aesKeyPromise.catch(() => {})

  /** { row, failed }: failed means the read itself failed (row null but unknown), unlike a missing row. */
  async function readRowChecked(resourceId) {
    const supabase = await ownerSupabase(env)
    const { data, error } = await supabase
      .from('ghl_tokens')
      .select('*')
      .eq('resource_id', resourceId)
      .maybeSingle()
    if (error) {
      log.error('ghl_tokens read failed', { resourceId, error: safeMessage(error) })
      return { row: null, failed: true }
    }
    return { row: data, failed: false }
  }

  async function readRow(resourceId, { strict = false } = {}) {
    const { row, failed } = await readRowChecked(resourceId)
    if (strict && failed) throw new Error('Session service unavailable')
    return row
  }

  async function decryptRow(row) {
    if (!row) {
      return null
    }
    const aesKey = await aesKeyPromise
    const sessionData = await decryptSessionData(aesKey, row.ciphertext, row.iv)
    return { ...sessionData, expire_at: row.expires_at ? new Date(row.expires_at).getTime() : undefined }
  }

  async function encodeRow(sessionData) {
    const aesKey = await aesKeyPromise
    // The scope the token response carries is stored as a list (scopes): ghl() fences calls with it.
    const { ciphertext, iv } = await encryptSessionData(aesKey, withScopes(sessionData))
    const expiresAt = sessionData.expires_in
      ? new Date(Date.now() + sessionData.expires_in * 1000).toISOString()
      : null
    return {
      resource_type: resourceTypeOf(sessionData),
      ciphertext,
      iv,
      key_version: AES_KEY_VERSION,
      expires_at: expiresAt,
      refresh_lease_until: null,
      lease_owner: null,
      status: 'ok',
      updated_at: new Date().toISOString()
    }
  }

  /** A new install writes token_version 1; one over an existing row (a reinstall) bumps it, so a refresh still in
   * flight against the old token can never write back over it. options.installedAt (ISO) is GHL's own time for the
   * install (ghlResponseTimeIso of the token response); without it the Worker clock stands in. options.mintedFrom is
   * 'company' for a location token minted on demand from an agency install; any other location row is 'location'.
   * company_id and minted_from are plaintext (migration 010) so an agency uninstall can find its rows without decrypting. */
  async function writeSession(resourceId, sessionData, { installedAt, mintedFrom } = {}) {
    const supabase = await ownerSupabase(env)
    const existing = await readRow(resourceId)
    const fields = await encodeRow(sessionData)
    // installed_at is stamped here only (an install or a reinstall), never by a refresh: the stale-UNINSTALL guard keys on it.
    // Needs backend migration 009 (installed_at): run remint-role-jwts on the backend before a release from this goes live.
    const { error } = await supabase.from('ghl_tokens').upsert({
      resource_id: resourceId,
      ...fields,
      installed_at: installedAt || new Date().toISOString(),
      company_id: sessionData.companyId || null,
      minted_from: mintedFrom || (resourceTypeOf(sessionData) === 'location' ? 'location' : null),
      token_version: ((existing && existing.token_version) || 0) + 1
    })
    if (error) {
      log.error('ghl_tokens write failed', { resourceId, error: safeMessage(error) })
      throw new Error('Failed to store GHL session for ' + resourceId)
    }
  }

  /** Compare-and-set write-back of a refreshed token: lands only while the row still holds the version that was
   * spent, bumps it and releases the lease. Returns false when another writer got there first (or the row is gone). */
  async function writeRefreshed(resourceId, spentVersion, sessionData) {
    const supabase = await ownerSupabase(env)
    const fields = await encodeRow(sessionData)
    const { data, error } = await supabase
      .from('ghl_tokens')
      .update({ ...fields, token_version: spentVersion + 1 })
      .eq('resource_id', resourceId)
      .eq('token_version', spentVersion)
      .select('resource_id')
    if (error) {
      log.error('ghl_tokens refresh write failed', { resourceId, error: safeMessage(error) })
      throw new Error('Failed to store refreshed GHL session for ' + resourceId)
    }
    return Array.isArray(data) && data.length > 0
  }

  /** Marks the row needs_reinstall, but only if it still holds the version whose refresh token was refused. */
  async function markNeedsReinstall(resourceId, spentVersion) {
    const supabase = await ownerSupabase(env)
    const { error } = await supabase
      .from('ghl_tokens')
      .update({ status: 'needs_reinstall' })
      .eq('resource_id', resourceId)
      .eq('token_version', spentVersion)
    if (error) {
      log.error('ghl_tokens status write failed', { resourceId, error: safeMessage(error) })
    }
  }

  /** Moves the refresh lease this caller owns: released (until null, owner null) or kept as a back-off. Never throws: a
   * failure must not mask the refresh's own outcome (the lease then just expires). */
  async function setLease(resourceId, owner, until, nextOwner) {
    try {
      const supabase = await ownerSupabase(env)
      const { error } = await supabase
        .from('ghl_tokens')
        .update({ refresh_lease_until: until, lease_owner: nextOwner })
        .eq('resource_id', resourceId)
        .eq('lease_owner', owner)
      if (error) {
        log.error('ghl_tokens lease update failed', { resourceId, error: safeMessage(error) })
      }
    } catch (err) {
      log.error('ghl_tokens lease update failed', { resourceId, error: safeMessage(err) })
    }
  }

  /** Returns { row, outcome } with outcome 'refreshed' | 'unchanged' | 'failed' | 'busy' (another caller holds the lease). */
  async function refresh(resourceId, row, force = false, { strict = false } = {}) {
    const read = (id) => readRow(id, { strict })
    const supabase = await ownerSupabase(env)
    const owner = crypto.randomUUID()
    const claim = await claimRefresh(supabase, resourceId, owner)
    if (!claim.granted) {
      return { row: await pollUntilFresh(read, resourceId), outcome: 'busy' }
    }
    // Every way out releases the lease (or turns it into a back-off), a GHL error and a throw included: a lease left behind
    // makes the next caller poll the whole 5 s. Only a won write-back already cleared it.
    let leaseHeld = true
    try {
      // Re-read under the lease: another caller may have refreshed between our first read and the claim.
      const fresh = await read(resourceId)
      if (!fresh || fresh.token_version !== claim.tokenVersion || (!force && !isRowExpired(fresh))) {
        return { row: fresh, outcome: 'unchanged' }
      }
      const current = await decryptRow(fresh)
      if (!current || !current.refresh_token) {
        log.error('ghl session expired with no refresh_token available', { resourceId })
        return { row: fresh, outcome: 'failed' }
      }
      let outcome = 'refreshed'
      try {
        const refreshed = await refreshGhlToken(env, current.refresh_token)
        const won = await writeRefreshed(resourceId, claim.tokenVersion, { ...current, ...refreshed })
        leaseHeld = !won
        if (!won) {
          log.warn('ghl token refresh superseded by a newer write; using the current token', { resourceId })
        }
      } catch (err) {
        log.error('ghl token refresh failed', { resourceId, error: safeMessage(err) })
        outcome = 'failed'
        if (err.code === 'invalid_grant') {
          await markNeedsReinstall(resourceId, claim.tokenVersion)
        } else {
          // Any other failure (5xx, 429, timeout): keep the lease for 15 s as a back-off, no refresh storm on a failing endpoint.
          const until = new Date(Date.now() + REFRESH_BACKOFF_SECONDS * 1000).toISOString()
          await setLease(resourceId, owner, until, BACKOFF_OWNER)
          leaseHeld = false
        }
      }
      // Whatever happened, the stored row is the truth: a newer token another caller wrote is used as it is.
      return { row: (await read(resourceId)) ?? row, outcome }
    } finally {
      if (leaseHeld) {
        await setLease(resourceId, owner, null, null)
      }
    }
  }

  return {
    setSession: (resourceId, sessionData, options) => writeSession(resourceId, sessionData, options),

    /** One refresh now, expired or not, through the same claim_refresh lease (the UPDATE webhook: the response carries the
     * install's current scopes). Answers { session, reason, retry }: the session only when a NEW token was stored (by this
     * call or a racing one). Otherwise the reason and whether a retry can help: terminal 'no_row' / 'needs_reinstall';
     * retryable 'failed' (GHL refused or timed out), 'busy' (another caller holds the lease, or it is backing off) and
     * 'store_error' (the token row could not be read). */
    async refreshNow(resourceId) {
      const { row, failed } = await readRowChecked(resourceId)
      if (failed) {
        return { session: null, reason: 'store_error', retry: true }
      }
      if (!row) {
        return { session: null, reason: 'no_row', retry: false }
      }
      if (row.status === 'needs_reinstall') {
        return { session: null, reason: 'needs_reinstall', retry: false }
      }
      const versionBefore = row.token_version
      const result = await refresh(resourceId, row, true)
      const after = result.row
      if (!after) {
        return { session: null, reason: 'no_row', retry: false }
      }
      if (after.status === 'needs_reinstall') {
        return { session: null, reason: 'needs_reinstall', retry: false }
      }
      if (after.token_version !== versionBefore) {
        return { session: await decryptRow(after), reason: 'refreshed', retry: false }
      }
      return { session: null, reason: result.outcome === 'busy' ? 'busy' : 'failed', retry: true }
    },

    // SSO opts into strict reads: a failed lookup must not be mistaken for an absent install.
    async getSession(resourceId, { strict = false } = {}) {
      let row = await readRow(resourceId, { strict })
      if (!row) {
        return null
      }
      if (row.status === 'needs_reinstall') {
        log.warn('ghl session needs a reinstall', { resourceId })
        return null
      }

      if (isRowExpired(row)) {
        row = (await refresh(resourceId, row, false, { strict })).row
        if (row && row.status === 'needs_reinstall') {
          return null
        }
      }

      return decryptRow(row)
    },

    /** After a GHL 401 on refusedToken: the install's session with a newer token (another caller's refresh, else one refresh
     * now; a caller that loses the lease race waits up to 5 s for the winner's result), or null when none can come because the
     * install is gone or needs a reinstall. Throws when it is only unavailable for now (GHL refused or timed out). */
    async refreshAfterDenial(resourceId, refusedToken) {
      const newer = (session) => (session && session.access_token && session.access_token !== refusedToken ? session : null)
      const current = await this.getSession(resourceId)
      if (!current || newer(current)) {
        return current
      }
      const result = await this.refreshNow(resourceId)
      if (result.session || !result.retry) {
        return newer(result.session)
      }
      const deadline = Date.now() + (result.reason === 'busy' ? REFRESH_POLL_TIMEOUT_MS : 0)
      while (Date.now() < deadline) {
        const { row } = await readRowChecked(resourceId)
        if (!row || row.status === 'needs_reinstall') {
          return null
        }
        const session = newer(await decryptRow(row))
        const leaseHeld = row.refresh_lease_until && Date.parse(row.refresh_lease_until) > Date.now()
        if (session) {
          return session
        }
        if (row.lease_owner === BACKOFF_OWNER || !leaseHeld) {
          break
        }
        await new Promise((resolve) => setTimeout(resolve, REFRESH_POLL_INTERVAL_MS))
      }
      throw new Error('GHL token refresh unavailable for ' + resourceId + ' (' + result.reason + ')')
    },

    /** installed_at (ms epoch) of the stored token row: when it was last installed or reinstalled, not refreshed. Undefined
     * when there is no row, it is unreadable, or it predates the column. */
    async getSessionInstalledAt(resourceId) {
      const row = await readRow(resourceId)
      if (!row || !row.installed_at) {
        return undefined
      }
      const ms = new Date(row.installed_at).getTime()
      return Number.isFinite(ms) ? ms : undefined
    },

    /** updated_at (ms epoch) of the stored token row, or undefined when no row / unreadable. */
    async getSessionUpdatedAt(resourceId) {
      const row = await readRow(resourceId)
      if (!row || !row.updated_at) {
        return undefined
      }
      const ms = new Date(row.updated_at).getTime()
      return Number.isFinite(ms) ? ms : undefined
    },

    async deleteSession(resourceId) {
      const supabase = await ownerSupabase(env)
      const { error } = await supabase.from('ghl_tokens').delete().eq('resource_id', resourceId)
      if (error) {
        log.error('ghl_tokens delete failed', { resourceId, error: safeMessage(error) })
        throw new Error('Failed to delete GHL session for ' + resourceId)
      }
    },

    /** Agency UNINSTALL: removes every location session minted on demand from this company's token (365-day refresh
     * tokens), in two bulk calls whatever their number: bump their session_version, THEN delete (so a retry after a
     * half-finished attempt still finds them). Locations that installed themselves are not touched. Rows written before
     * migration 010 carry no marker and are not found. Throws when either call fails. */
    async deleteMintedLocationSessions(companyId) {
      const supabase = await ownerSupabase(env)
      const bumped = await supabase.rpc('bump_company_sessions', { p_company_id: companyId })
      if (bumped.error) {
        log.error('bump_company_sessions failed', { companyId, error: safeMessage(bumped.error) })
        throw new Error('Failed to bump location sessions for ' + companyId)
      }
      const { error } = await supabase.from('ghl_tokens').delete().eq('company_id', companyId).eq('minted_from', 'company')
      if (error) {
        log.error('ghl_tokens bulk delete failed', { companyId, error: safeMessage(error) })
        throw new Error('Failed to delete location sessions for ' + companyId)
      }
    }
  }
}
