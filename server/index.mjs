import { Hono } from 'hono'

import { getEnv } from './env.mjs'
import { log, dbMsg, safeMessage } from './log.mjs'
import { requireAuth, SESSIONS_LIVE_ONLY_MESSAGE } from './auth.mjs'
import { exchange } from './ghl-oauth.mjs'
import { ghl, mountGhl } from './ghl/index.mjs'
import { verifyEd25519Signature } from './webhook-verify.mjs'
import { webhookHandlers } from './webhooks.mjs'
import { draftStore, supabaseAs } from './supabase.mjs'
import { decryptSsoClaims } from './sso-decrypt.mjs'
import { signJwt } from './jwt.mjs'
import { getSessionVersion, handleUninstall } from './install-state.mjs'
import { recordWebhookEvent, receiveWebhook } from './webhook-dedupe.mjs'

const app = new Hono()
// HighLevel calls go through ghl.call('<operation id>', ...) only; mountGhl installs the shared error boundary.
mountGhl(app)

// Stamps app, release and request ids on this request's log lines.
app.use('*', async (c, next) => {
  const requestId = crypto.randomUUID().slice(0, 8)
  c.set('requestId', requestId)
  await log.withRequest(getEnv(c), requestId, next)
})

// B1.8 — every response names its release; src/lib/release-watch.js reloads the page when it changes.
app.use('*', async (c, next) => {
  await next()
  const release = getEnv(c).APP_RELEASE_ID
  if (release) {
    c.header('x-app-release', release)
  }
})

// B7.8 — SSO payloads and webhooks are only trusted within a bounded age window.
const SSO_PAYLOAD_MAX_AGE_MS = 5 * 60 * 1000
const WEBHOOK_REPLAY_WINDOW_MS = 5 * 60 * 1000
const APP_SESSION_TTL_SECONDS = 60 * 60

// The preview proxy forwards the '/api' prefix intact: write routes as '/api/<thing>'.
const PUBLIC_API_PATHS = new Set(['/api/health', '/api/config'])
app.get('/api/health', (c) => c.json({ ok: true, service: 'app-studio-app' }))

// Browser-safe run-time config (public): ONLY vars named PUBLIC_*, never anything else.
app.get('/api/config', (c) => {
  const config = {}
  for (const [key, value] of Object.entries(getEnv(c))) {
    if (key.startsWith('PUBLIC_') && typeof value === 'string') {
      config[key] = value
    }
  }
  return c.json(config)
})

// B7.8 — every other /api/* route requires a valid app JWT; read locationId ONLY from c.get('user').location_id.
app.use('/api/*', async (c, next) => {
  if (PUBLIC_API_PATHS.has(c.req.path)) {
    return next()
  }
  return requireAuth(c, next)
})

// B7.3 — OAuth callback (live and draft; the sandbox never completes installs).
app.get('/oauth/callback', async (c) => {
  const env = getEnv(c)
  if (env.APP_ENV === 'preview' && !draftStore(env)) {
    return c.text('OAuth installs are live-only', 404)
  }
  const code = c.req.query('code')
  if (!code) {
    return c.text('Missing authorization code', 400)
  }

  try {
    const { resourceId } = await exchange(env, code)
    log.info('oauth install completed', { resourceId })
    // The marketplace opens this tab with window.open, so the page may close it. When the browser refuses (the URL was
    // opened by hand, or a blocked popup fell back to a plain link), the text stays as the fallback.
    return c.html('<!doctype html><html><head><meta charset="utf-8"><title>Installed</title></head><body><h1>Installed</h1><p>You can close this window.</p><script>window.close()</script></body></html>')
  } catch (err) {
    log.error('oauth install failed', { error: safeMessage(err) })
    if (err.reinstall) {
      return c.text('This installation link was already used or has expired. Please reinstall the app.', err.status)
    }
    return c.text('Failed to complete installation', err.status ?? 502)
  }
})

// ── B7.4 — inbound webhooks: Ed25519 X-GHL-Signature only, appId must match, webhookId and a fresh timestamp are
// required. A verified event answers 200 (a throwing handler too); the dedupe row is written after the work succeeds.
app.post('/webhooks/ghl', async (c) => {
  const rawBody = await c.req.text()
  const env = getEnv(c)

  const ed25519Signature = c.req.header('X-GHL-Signature') || c.req.header('x-ghl-signature')
  // Sandbox: preview key only (App Studio's test events); live: GHL's only; draft: both.
  const webhookKeys =
    env.APP_ENV !== 'preview'
      ? [env.GHL_WEBHOOK_PUBLIC_KEY]
      : draftStore(env)
        ? [env.PREVIEW_WEBHOOK_PUBKEY, env.GHL_WEBHOOK_PUBLIC_KEY]
        : [env.PREVIEW_WEBHOOK_PUBKEY]
  if (!ed25519Signature) {
    log.warn('webhook rejected: no signature header present')
    return c.json({ error: 'Missing signature' }, 401)
  }

  let signatureValid = false
  let testSigned = false
  for (const key of webhookKeys) {
    if (await verifyEd25519Signature(rawBody, ed25519Signature, key)) {
      signatureValid = true
      testSigned = env.APP_ENV === 'preview' && key === env.PREVIEW_WEBHOOK_PUBKEY
      break
    }
  }
  const testOnDraft = testSigned && draftStore(env)
  if (!signatureValid) {
    log.warn('webhook rejected: signature verification failed')
    return c.json({ error: 'Invalid signature' }, 401)
  }

  let body
  try {
    body = JSON.parse(rawBody)
  } catch (err) {
    log.warn('webhook rejected: invalid JSON body')
    return c.json({ error: 'Invalid body' }, 401)
  }

  if (!env.APP_ID || body.appId !== env.APP_ID) {
    log.warn('webhook rejected: appId mismatch')
    return c.json({ error: 'Invalid appId' }, 401)
  }

  const webhookId = body.webhookId
  if (typeof webhookId !== 'string' || !webhookId) {
    log.warn('webhook rejected: missing webhookId')
    return c.json({ error: 'Missing webhookId' }, 401)
  }

  const sentAt = typeof body.timestamp === 'number' ? body.timestamp : Date.parse(body.timestamp)
  if (!Number.isFinite(sentAt) || Math.abs(Date.now() - sentAt) > WEBHOOK_REPLAY_WINDOW_MS) {
    log.warn('webhook rejected: stale or missing timestamp', { webhookId })
    return c.json({ error: 'Stale webhook' }, 401)
  }

  // '||': an empty locationId must not shadow companyId.
  const resourceId = body.locationId || body.companyId

  // A test event runs the business handler only (its location is a real install).
  if (testOnDraft) {
    const run = !['INSTALL', 'UPDATE', 'UNINSTALL'].includes(body.type) && Object.hasOwn(webhookHandlers, body.type)
    if (run) await Promise.resolve(webhookHandlers[body.type](body, c)).catch(() => {})
    return c.json({ ok: true })
  }

  const receipt = await receiveWebhook(env, webhookId)
  if (receipt.status === 'handled') {
    log.info('webhook deduped', { webhookId, type: body.type })
    return c.json({ ok: true })
  }

  if (body.type === 'UNINSTALL') {
    return handleUninstall(c, { webhookId, resourceId, receipt, sentAt, company: !body.locationId && body.companyId })
  }

  // INSTALL: ack only. UPDATE (agency clicked Update, new scopes): one token refresh so the stored scopes are current.
  let failed = false
  try {
    if (body.type === 'INSTALL') {
      log.info('install webhook received', { resourceId })
      if ((env.APP_ENV !== 'preview' || draftStore(env)) && body.locationId && body.companyId) {
        // Agency bulk install: mint the location token now (best effort; the first open mints lazily if this fails).
        // Not in the sandbox (no private store).
        try {
          await ghl.install.mintLocation(c, body.companyId, body.locationId)
        } catch (err) {
          log.warn('install webhook could not mint the location token', { resourceId, error: safeMessage(err) })
        }
      }
    } else if (body.type === 'UPDATE') {
      if ((env.APP_ENV !== 'preview' || draftStore(env)) && resourceId) {
        const refreshed = await ghl.install.refreshNow(c, resourceId)
        if (!refreshed.refreshed) {
          // Nothing refreshed, and the event is not recorded. Terminal (no install row, a reinstall pending): 200. Retryable
          // (GHL refused or timed out, lease busy, row unreadable): 503, so GHL retries on its schedule.
          log.warn('update webhook refreshed nothing', { webhookId, resourceId, reason: refreshed.reason })
          return refreshed.retry ? c.json({ error: 'Refresh not completed' }, 503) : c.json({ ok: true, refreshed: false })
        }
      }
      log.info('update webhook processed', { resourceId })
    } else if (Object.hasOwn(webhookHandlers, body.type)) {
      if (body.companyId) {
        // Agency installs: lets ghl.call(...) inside a handler mint a location token on demand.
        c.set('companyId', body.companyId)
      }
      await webhookHandlers[body.type](body, c)
    }
  } catch (err) {
    failed = true
    log.error('webhook handler failed', { type: body.type, webhookId, error: safeMessage(err) })
  }
  if (failed) {
    // No dedupe row: a replay of this webhookId runs the handler again. Handlers must be safe to run twice.
    return c.json({ ok: true, handler: 'failed' })
  }
  try {
    await recordWebhookEvent(env, webhookId)
  } catch (err) {
    log.warn('webhook handled but not recorded for dedupe', { webhookId, error: safeMessage(err) })
  }
  return c.json({ ok: true })
})

// B7.8 — UI SSO auth: mints the app session JWT with SESSION_KEY (503 without it) for a decrypted SSO payload whose resource has the app installed.
app.post('/auth/sso', async (c) => {
  const env = getEnv(c)
  if (!env.SESSION_KEY) {
    return c.json({ error: SESSIONS_LIVE_ONLY_MESSAGE }, 503)
  }
  let ssoPayload
  try {
    const body = await c.req.json()
    ssoPayload = body.ssoPayload
  } catch (err) {
    return c.json({ error: 'Invalid request body' }, 400)
  }
  if (!ssoPayload) {
    return c.json({ error: 'Missing ssoPayload' }, 400)
  }

  let claims
  try {
    claims = await decryptSsoClaims(env, ssoPayload)
  } catch (err) {
    log.warn('sso payload decryption failed', { error: safeMessage(err) })
    return c.json({ error: 'Invalid SSO payload' }, 401)
  }

  // UNPROVEN against a real payload (docs/B7-sdk-spike.md): only enforced when the field is present.
  // ponytail: rotating GHL_SSO_KEY is the revocation lever until a real payload confirms the timestamp field.
  if (typeof claims.timestamp === 'number' && Date.now() - claims.timestamp > SSO_PAYLOAD_MAX_AGE_MS) {
    log.warn('sso payload rejected: stale timestamp')
    return c.json({ error: 'SSO payload expired' }, 401)
  }

  const resourceId = claims.activeLocation ?? claims.companyId
  if (!claims.userId || !resourceId) {
    log.warn('sso payload rejected: missing userId/resource')
    return c.json({ error: 'Invalid SSO payload' }, 401)
  }

  // Sign-in needs no GHL scope: the SSO payload is the identity (AES-decrypted with the app's own key), the install is the gate.
  // Agency installs store the token under companyId; mint the location token on demand. Otherwise the resource needs a stored session.
  // The AES payload has no MAC, so the stored row must also name the same company and location as the payload.
  let installed = null
  try {
    installed = await ghl.install.findInstall(c, { companyId: claims.companyId, locationId: claims.activeLocation, resourceId })
  } catch (err) {
    log.error('sso install lookup failed', { resourceId, error: safeMessage(err) })
    return c.json({ error: 'Session service unavailable' }, 503)
  }
  const sameOrUnset = (stored, claimed) => !stored || !claimed || stored === claimed
  if (
    !installed ||
    !sameOrUnset(installed.companyId, claims.companyId) ||
    !sameOrUnset(installed.locationId, claims.activeLocation)
  ) {
    log.warn('sso rejected: app not installed for location', { companyId: claims.companyId, locationId: claims.activeLocation })
    return c.json({ error: 'App not installed for this location' }, 401)
  }

  return issueSession(
    c,
    { userId: claims.userId, locationId: claims.activeLocation ?? null, companyId: claims.companyId ?? null, role: claims.role ?? null },
    'ghl_sso'
  )
})

// Signs the app session for a verified identity and answers { token, expiresIn }, or 503 when the session version is unreadable.
// provider names how the identity was proven, so another sign-in method can reuse this without touching the claims.
async function issueSession(c, identity, provider) {
  const env = getEnv(c)
  const resourceId = identity.locationId ?? identity.companyId
  let sessionVersion
  try {
    sessionVersion = await getSessionVersion(env, resourceId)
  } catch (err) {
    log.error('sso session version unavailable', { resourceId, error: safeMessage(err) })
    return c.json({ error: 'Session service unavailable' }, 503)
  }

  const { token, expiresIn } = await signJwt(
    {
      role: env.APP_ENV === 'preview' ? 'app_preview' : 'app_live',
      sub: identity.userId,
      location_id: identity.locationId,
      company_id: identity.companyId,
      app_id: env.APP_ID,
      user_role: identity.role,
      session_version: sessionVersion,
      auth_provider: provider,
      iss: 'app-studio',
      aud: env.APP_ID
    },
    env.SESSION_KEY,
    APP_SESSION_TTL_SECONDS
  )

  return c.json({ token, expiresIn })
}

function sessionIds(c) {
  const u = c.get('user') || {}
  return { locationId: u.location_id, companyId: u.company_id }
}

app.get('/api/pipelines', async (c) => {
  const { locationId } = sessionIds(c)
  if (!locationId) return c.json({ error: 'No location in session' }, 401)
  const r = await ghl.call('opportunities.get-pipelines', { c, resourceId: locationId, query: { locationId } })
  return c.json({ pipelines: (r.pipelines || []).map((p) => ({ id: p.id, name: p.name, stages: (p.stages || []).map((s) => ({ id: s.id, name: s.name })) })) })
})

app.get('/api/crew', async (c) => {
  const { locationId, companyId } = sessionIds(c)
  if (!locationId || !companyId) return c.json({ error: 'No location in session' }, 401)
  const r = await ghl.call('users.search-users', { c, resourceId: locationId, query: { companyId, locationId, limit: 100 } })
  return c.json({ users: (r.users || []).map((u) => ({ id: u.id, name: u.name || [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email })) })
})

app.get('/api/jobs', async (c) => {
  const { locationId } = sessionIds(c)
  if (!locationId) return c.json({ error: 'No location in session' }, 401)
  const pipelineId = c.req.query('pipelineId')
  if (!pipelineId) return c.json({ error: 'pipelineId is required' }, 400)
  const r = await ghl.call('opportunities.search-opportunity', { c, resourceId: locationId, query: { locationId, pipelineId, status: 'open', limit: 100 } })
  const items = (r.opportunities || []).map((o) => ({
    id: o.id,
    name: o.name,
    status: o.status,
    stageId: o.pipelineStageId,
    assignedTo: o.assignedTo || null,
    contactName: o.contact?.name || [o.contact?.firstName, o.contact?.lastName].filter(Boolean).join(' ') || '',
    phone: o.contact?.phone || ''
  }))
  return c.json({ items })
})

app.post('/api/jobs/:opportunityId/dispatch', async (c) => {
  const { locationId } = sessionIds(c)
  if (!locationId) return c.json({ error: 'No location in session' }, 401)
  const id = c.req.param('opportunityId')
  let body = {}
  try {
    body = await c.req.json()
  } catch {
    body = {}
  }
  if (!body.userId || typeof body.userId !== 'string') return c.json({ error: 'userId is required' }, 400)
  const existing = await ghl.call('opportunities.get-opportunity', { c, resourceId: locationId, path: { id } })
  if (existing.opportunity?.locationId !== locationId) return c.json({ error: 'Opportunity not found' }, 404)
  const r = await ghl.call('opportunities.update-opportunity', { c, resourceId: locationId, path: { id }, body: { assignedTo: body.userId } })
  const assignedTo = r.opportunity?.assignedTo ?? null
  return c.json({ id, assignedTo, applied: assignedTo === body.userId })
})

app.get('/api/calendars', async (c) => {
  const { locationId } = sessionIds(c)
  if (!locationId) return c.json({ error: 'No location in session' }, 401)
  const r = await ghl.call('calendars.get-calendars', { c, resourceId: locationId, query: { locationId } })
  return c.json({ calendars: (r.calendars || []).filter((x) => x.isActive !== false).map((x) => ({ id: x.id, name: x.name })) })
})

app.get('/api/appointments', async (c) => {
  const { locationId } = sessionIds(c)
  if (!locationId) return c.json({ error: 'No location in session' }, 401)
  const calendarId = c.req.query('calendarId')
  const startTime = Number(c.req.query('startTime'))
  const endTime = Number(c.req.query('endTime'))
  if (!calendarId || !Number.isFinite(startTime) || !Number.isFinite(endTime)) return c.json({ error: 'calendarId, startTime and endTime are required' }, 400)
  const r = await ghl.call('calendars.get-calendar-events', { c, resourceId: locationId, query: { locationId, calendarId, startTime, endTime } })
  const events = r.events || []
  const ids = [...new Set(events.map((e) => e.contactId).filter(Boolean))].slice(0, 25)
  const names = {}
  await Promise.all(
    ids.map(async (contactId) => {
      try {
        const cr = await ghl.call('contacts.get-contact', { c, resourceId: locationId, path: { contactId } })
        const ct = cr.contact || {}
        names[contactId] = [ct.firstName, ct.lastName].filter(Boolean).join(' ') || ct.email || ''
      } catch (err) {
        log.warn('contact lookup failed', { contactId })
      }
    })
  )
  return c.json({
    items: events.map((e) => ({ id: e.id, title: e.title || '', status: e.appointmentStatus || e.status || '', startTime: e.startTime, endTime: e.endTime, contactName: names[e.contactId] || '' }))
  })
})
// This default export IS the Worker's fetch handler in production; server/dev.mjs runs it locally.
export default app
