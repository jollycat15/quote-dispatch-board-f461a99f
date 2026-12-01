// Scope helpers of the v2 runtime (design 2026-10-19 section 3.2). Platform file: the builder rewrites it every turn.
// parseScopes and withScopes are v1 server/ghl-scopes.mjs unchanged (the token store stores the install's scopes as a list).
/** An OAuth scope string (space separated) or a list as a list of scope names; undefined when there are none. */
export function parseScopes(value) {
  const list = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/\s+/) : []
  const scopes = list.filter((scope) => typeof scope === 'string' && scope.length > 0)
  return scopes.length > 0 ? scopes : undefined
}

/** The session data to store: the token response plus its scopes as a list (kept as stored when the response has none). */
export function withScopes(sessionData) {
  const scopes = parseScopes(sessionData.scope) || parseScopes(sessionData.scopes)
  return scopes ? { ...sessionData, scopes } : sessionData
}

/** The first scope opScopes needs that the install's list lacks (any one of them suffices); undefined when covered, or
 * when the install row carries no scopes list (then the check is skipped, as in v1). */
export function missingScope(opScopes, installScopes) {
  if (!Array.isArray(installScopes) || installScopes.length === 0) return undefined
  if (!Array.isArray(opScopes) || opScopes.length === 0) return undefined
  return opScopes.some((scope) => installScopes.includes(scope)) ? undefined : opScopes[0]
}
