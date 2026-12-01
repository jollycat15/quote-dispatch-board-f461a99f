import { createClient } from '@supabase/supabase-js'

/** The database is not turned on for this environment (no role token). The route error boundary answers it 424. */
export class BackendNotReady extends Error {
  constructor(message) {
    super(message)
    this.name = 'BackendNotReady'
  }
}

/** Supabase client for this environment's platform-provided role token (SUPABASE_PREVIEW_JWT when
 * APP_ENV is 'preview', otherwise SUPABASE_LIVE_JWT). Throws, naming the variable, when that token is not
 * set — it never falls back to the other one and never signs a token itself. The default schema follows the
 * environment: 'preview' on the candidate and in the sandbox (where app_preview owns the app's tables), 'public' on
 * live, so route code passes no schema for app data. Pass { schema } only for another one (e.g. 'ghl_private'). */
export function supabaseAs(env, { schema } = {}) {
  return roleClient(env, env.APP_ENV === 'preview' ? 'SUPABASE_PREVIEW_JWT' : 'SUPABASE_LIVE_JWT', schema || (env.APP_ENV === 'preview' ? 'preview' : 'public'))
}

/** True on the draft worker only: the platform binds SUPABASE_DRAFT_PRIVATE_JWT (role app_draft_private) there, never in the
 * Modal sandbox or on live. The draft then runs the live install, token, session and webhook paths against its own private
 * store. Everywhere APP_ENV is 'preview' without it (the sandbox), those paths stay off. */
export function draftStore(env) {
  return env.APP_ENV === 'preview' && !!env.SUPABASE_DRAFT_PRIVATE_JWT
}

/** The private store (tokens, exchange claims, install_state, webhook dedupe): live uses (SUPABASE_LIVE_JWT, ghl_private),
 * the draft uses (SUPABASE_DRAFT_PRIVATE_JWT, ghl_draft_private). Same tables and functions in both. */
export function privateDb(env) {
  return draftStore(env)
    ? roleClient(env, 'SUPABASE_DRAFT_PRIVATE_JWT', 'ghl_draft_private')
    : roleClient(env, env.APP_ENV === 'preview' ? 'SUPABASE_PREVIEW_JWT' : 'SUPABASE_LIVE_JWT', 'ghl_private')
}

function roleClient(env, tokenName, schema) {
  const jwt = env[tokenName]
  if (!jwt) {
    throw new BackendNotReady(tokenName + ' is not set')
  }
  return createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false },
    db: { schema },
    global: { headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: 'Bearer ' + jwt } }
  })
}
