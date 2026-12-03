// The only module app code imports from server/ghl/ (design 2026-10-19 section 3.2). Platform file.
//
//   import { ghl, mountGhl } from './ghl/index.mjs'
//   mountGhl(app)   // once, right after new Hono(): installs the error boundary
//   const data = await ghl.call('contacts.get-contact', { c, resourceId: locationId, path: { contactId } })
//
// ghl.call(opId, { c, resourceId, path, query, body, companyId }): opId is always the first argument and a string
// literal from ghl-docs-search; path fills the operation's {params}; query and body are plain objects; companyId (agency
// installs) mints the location token; idempotencyKey (only operations ghl-docs-search marks [idempotencyKey]) is one
// string per action, passed again on a retry of it. Returns the parsed JSON; throws a typed GhlError on any failure.
// ghl.external(c, locationId, url, init, { accountId }): a third-party API through the platform's outbound proxy.
// ghl.install: the install lifecycle for the platform routes in server/index.mjs only. No token, session or base URL
// is exported anywhere.
// ghl.customJs(async (c, who) => ({ enabled, styles, vars })): the agency's Custom JS settings (agency apps only; CSS files in public/cjs-assets/).
import { call } from './call.mjs'
import { customJs, mountCustomJs } from './cjs.mjs'
import { external } from './external.mjs'
import { ghlErrorHandler } from './handler.mjs'
import { installLifecycle } from './session.mjs'

export const ghl = Object.freeze({ call, external, install: installLifecycle, customJs })

/** Installs the route error boundary (typed HighLevel errors, the test-location 428, the database 424) and the platform Custom JS
 * routes (POST /cjs/context, OPTIONS /cjs/*; answers { enabled: false } until app code calls ghl.customJs). */
export function mountGhl(app) {
  app.onError(ghlErrorHandler)
  mountCustomJs(app)
  return app
}
