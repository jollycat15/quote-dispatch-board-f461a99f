import { draftStore, privateDb } from './supabase.mjs'
import { getEnv } from './env.mjs'
import { log, safeMessage } from './log.mjs'
import { eventTimeMs, isStaleEvent } from './webhook-verify.mjs'
import { ghlSessionStorage } from './ghl/session.mjs'
import { recordWebhookEvent } from './webhook-dedupe.mjs'

const DEFAULT_SESSION_VERSION = 1

async function ownerSupabase(env) {
  return privateDb(env)
}

/** Current session_version for a resource, defaulting to 1 when no row exists yet (a fresh install
 * has no install_state row until something bumps it). Returns 1 without any read on the candidate; on
 * live a read error throws so the caller fails closed. */
export async function getSessionVersion(env, resourceId) {
  if (env.APP_ENV === 'preview' && !draftStore(env)) {
    return DEFAULT_SESSION_VERSION
  }
  const supabase = await ownerSupabase(env)
  const { data, error } = await supabase
    .from('install_state')
    .select('session_version')
    .eq('resource_id', resourceId)
    .maybeSingle()
  if (error) {
    log.error('install_state read failed', { resourceId, error: safeMessage(error) })
    throw new Error('Failed to read session_version for ' + resourceId)
  }
  return data ? data.session_version : DEFAULT_SESSION_VERSION
}

/** Bumps (or creates) the resource's session_version, invalidating every JWT minted with the old
 * value — called on UNINSTALL and any future operator-triggered force-logout. A no-op (logged) on the
 * candidate, which has no install_state to bump. */
export async function bumpSessionVersion(env, resourceId) {
  if (env.APP_ENV === 'preview' && !draftStore(env)) {
    log.warn('install_state bump unavailable on the candidate', { resourceId })
    return
  }
  const supabase = await ownerSupabase(env)
  const current = await getSessionVersion(env, resourceId)
  const { error } = await supabase
    .from('install_state')
    .upsert({ resource_id: resourceId, session_version: current + 1, updated_at: new Date().toISOString() })
  if (error) {
    log.error('install_state bump failed', { resourceId, error: safeMessage(error) })
    throw new Error('Failed to bump session_version for ' + resourceId)
  }
}

/** Everything an UNINSTALL does to the stored install: deletes the resource's token row and bumps its session_version
 * (so every JWT already minted for it dies). With company true (an agency uninstall) it also removes the location sessions
 * minted on demand from the company token, after the company row so nothing new is minted. Returns false when any step
 * failed (the caller answers 500: GHL's retry re-applies it, it is idempotent). */
export async function applyUninstall(env, storage, resourceId, company = false) {
  let applied = true
  const steps = [
    () => storage.deleteSession(resourceId),
    () => (company ? storage.deleteMintedLocationSessions(resourceId) : undefined),
    () => bumpSessionVersion(env, resourceId)
  ]
  for (const step of steps) {
    try {
      await step()
    } catch (err) {
      applied = false
      log.error('uninstall step failed', { resourceId, error: safeMessage(err) })
    }
  }
  return applied
}

/** True when an UNINSTALL event predates the stored install, so a late retry cannot delete a newer install's token. GHL
 * re-stamps the timestamp of every retry, so the event time is receivedAt, the FIRST receipt of the webhookId (webhook_events);
 * sentAt, the body's own timestamp, stands in only when that is unknown. It is compared with installed_at only (GHL's own
 * time from the token response; never updated_at, which every refresh bumps). A missing or unparseable time on either side
 * is "not stale": the uninstall is applied, and logged. */
async function isStaleUninstall(storage, resourceId, receivedAt, sentAt, webhookId) {
  const eventTs = receivedAt ?? eventTimeMs(sentAt)
  let installedAt
  try {
    installedAt = await storage.getSessionInstalledAt(resourceId)
  } catch (err) {
    log.error('failed to read session installed_at on uninstall', { resourceId, error: safeMessage(err) })
  }
  if (eventTs === undefined || installedAt === undefined) {
    log.warn('stale-uninstall guard skipped: event time or installed_at unknown, treated as not stale', { webhookId, resourceId })
  }
  if (isStaleEvent(eventTs, installedAt)) {
    log.warn('webhook ignored: stale UNINSTALL older than current install', { webhookId, resourceId })
    return true
  }
  return false
}

/** The route's whole UNINSTALL answer (the webhookId is already received, not 'handled'): ignored on the candidate (the token
 * store is live-only) or when stale, 500 with no handled row when any step failed (GHL's retry must be processed), else
 * applied and marked handled. An agency uninstall (company: a company id and no location id) also removes its minted
 * location sessions. receipt.receivedAt is the first receipt of the webhookId; sentAt the body's own timestamp. */
export async function handleUninstall(c, { webhookId, resourceId, receipt, sentAt, company }) {
  const env = getEnv(c)
  if (!resourceId) {
    log.warn('uninstall webhook without a resource id', { webhookId })
    return c.json({ ok: true })
  }
  if (env.APP_ENV === 'preview' && !draftStore(env)) {
    log.info('uninstall acknowledged on the candidate: token store is live-only', { webhookId, resourceId })
    return c.json({ ok: true, ignored: 'candidate' })
  }
  const storage = ghlSessionStorage(c)
  if (await isStaleUninstall(storage, resourceId, receipt.receivedAt, sentAt, webhookId)) {
    return c.json({ ok: true, ignored: 'stale_uninstall' })
  }
  if (!(await applyUninstall(env, storage, resourceId, company))) {
    return c.json({ error: 'Uninstall not applied' }, 500)
  }
  // Already applied (a concurrent duplicate is idempotent), so a failed record is only logged.
  try {
    await recordWebhookEvent(env, webhookId)
  } catch (err) {
    log.warn('uninstall applied but not recorded for dedupe', { webhookId, error: safeMessage(err) })
  }
  log.info('uninstall webhook processed', { resourceId })
  return c.json({ ok: true })
}
