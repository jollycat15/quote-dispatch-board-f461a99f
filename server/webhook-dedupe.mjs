import { draftStore, privateDb } from './supabase.mjs'
import { log, safeMessage } from './log.mjs'

/** Marks this webhookId 'handled' (inserting it when there is no receipt). On live a Supabase/network failure THROWS (the
 * route logs it: the work already ran). On the candidate (APP_ENV=preview) the preview role has no grant in ghl_private,
 * so dedupe is log-only: no table is touched and every delivery counts as new. */
export async function recordWebhookEvent(env, webhookId) {
  if (env.APP_ENV === 'preview' && !draftStore(env)) {
    log.info('webhook dedupe unavailable on the candidate', { webhookId })
    return
  }
  const supabase = await privateDb(env)
  const { error } = await supabase.from('webhook_events').upsert({ webhook_id: webhookId, status: 'handled' })
  if (error) {
    log.error('webhook_events write failed', { webhookId, error: safeMessage(error) })
    throw new Error('Failed to record webhook ' + webhookId)
  }
}

/** Records the first receipt of this webhookId and answers { status: 'received' | 'handled', receivedAt (ms epoch, or
 * undefined when unknown) } of the stored row. Never throws and fails OPEN: if the call fails it logs and answers
 * 'received' with no time, so the event is processed (an UNINSTALL is idempotent; a handler must be safe to run twice).
 * Always 'received' on the candidate, where dedupe is log-only. */
export async function receiveWebhook(env, webhookId) {
  if (env.APP_ENV === 'preview' && !draftStore(env)) {
    return { status: 'received' }
  }
  try {
    const supabase = await privateDb(env)
    const { data, error } = await supabase.rpc('receive_webhook', { p_webhook_id: webhookId })
    const row = Array.isArray(data) ? data[0] : data
    if (error || !row) {
      log.error('receive_webhook failed', { webhookId, error: error ? safeMessage(error) : 'no row returned' })
      return { status: 'received' }
    }
    const receivedAt = Date.parse(row.received_at)
    return { status: row.status, receivedAt: Number.isFinite(receivedAt) ? receivedAt : undefined }
  } catch (err) {
    log.error('receive_webhook failed', { webhookId, error: safeMessage(err) })
    return { status: 'received' }
  }
}
