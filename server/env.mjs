// Expected bindings/vars (platform-injected at deploy time): GHL_API_BASE (GHL API base URL of this
// environment; the platform sets it, generated code never hardcodes a GHL host), GHL_CLIENT_ID, GHL_CLIENT_SECRET,
// GHL_SSO_KEY, GHL_TOKEN_KEY (32-byte base64 AES-256-GCM key), GHL_WEBHOOK_PUBLIC_KEY (Ed25519 public
// key for inbound /webhooks/ghl signatures — REQUIRED, no fallback default), SUPABASE_URL,
// SUPABASE_PUBLISHABLE_KEY (alias SUPABASE_ANON_KEY), SUPABASE_LIVE_JWT (live script) / SUPABASE_PREVIEW_JWT
// (candidate and sandbox) — the platform-provided Supabase role tokens, never signed here — SESSION_KEY
// (live script only; signs and verifies user sessions), PREVIEW_WEBHOOK_PUBKEY / TEST_IDENTITY_PUBKEY (candidate only:
// base64 SPKI Ed25519 keys for test webhook events / the "Open as me" identity), APP_ID, APP_ENV ("live"|"preview"),
// APP_RELEASE_ID, APP_VERSION_ID, APP_BASE_URL. Any var named PUBLIC_* is served to the browser by GET /api/config.
export function getEnv(c) {
  return c.env ?? process.env
}

/** GHL API base URL for this environment (platform-set GHL_API_BASE). Throws at CALL time when unset,
 * never at import, and never defaults to production. */
export function ghlApiBase(env) {
  const base = env && env.GHL_API_BASE
  if (!base) {
    throw new Error('GHL_API_BASE is not set')
  }
  return base.endsWith('/') ? base.slice(0, -1) : base
}
