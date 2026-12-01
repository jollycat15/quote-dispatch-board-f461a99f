// The route error boundary of a v2 app (design 2026-10-19 section 3.4). mountGhl(app) installs it with app.onError.
// Platform file: the builder rewrites it every turn.
import { getEnv } from '../env.mjs'
import { log, dbMsg, safeMessage } from '../log.mjs'
import { GhlError } from './errors.mjs'

function isGhlError(err) {
  return err instanceof GhlError || (!!err && err.name === 'GhlError' && typeof err.body === 'function')
}

export function ghlErrorHandler(err, c) {
  // The no-test-sub-account TestLocationOnly (tagged needs) is a "needs you" (428); any other TestLocationOnly is an app bug (500).
  if (err && err.needs === 'test-location') {
    log.info('test location needed', { route: c.req.routePath || 'unknown' })
    return c.json({ error: 'TestLocationOnly', message: 'Pick a test sub-account via Try it in HighLevel at the top', needs: 'test-location' }, 428)
  }
  if (isGhlError(err)) {
    // ghl.call already logged { type, opId, status, traceId }; the body is the flat shape every consumer keys on.
    const body = err.body(c.get('requestId'))
    // Pre-publish Workers and the sandbox (APP_ENV=preview) also answer an app bug's hint (ids and key names only), so
    // the builder and its tester see the exact mistake. Live keeps the bare message (design 2026-10-20 D10).
    if (err.type === 'app_bug' && err.hint && getEnv(c).APP_ENV === 'preview') body.hint = err.hint
    return c.json(body, err.status)
  }
  const msg = dbMsg(err)
  if (msg) return c.json({ error: 'BackendNotReady', message: msg }, 424)
  if (err && typeof err.getResponse === 'function') {
    return err.getResponse()
  }
  log.error('unhandled route error', { path: c.req.path, error: safeMessage(err) })
  return c.json({ error: 'Internal Server Error', requestId: c.get('requestId') }, 500)
}
