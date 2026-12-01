import { verifyEd25519Signature } from './webhook-verify.mjs'

// What the backend puts in activeLocation until the developer has picked a test sub-account (hosting.contract.ts).
const TEST_LOCATION_UNSET = 'test-location-unset'

function toBase64(text) {
  return text.replace(/-/g, '+').replace(/_/g, '/')
}

/** Returns the identity claims when the token is valid for THIS candidate, otherwise null. */
export async function verifyTestIdentity(env, token) {
  if (env.APP_ENV !== 'preview' || !env.TEST_IDENTITY_PUBKEY || !env.APP_ID || typeof token !== 'string') {
    return null
  }
  const parts = token.split('.')
  if (parts.length !== 2) {
    return null
  }
  try {
    const payloadText = new TextDecoder().decode(Uint8Array.from(atob(toBase64(parts[0])), (ch) => ch.charCodeAt(0)))
    if (!(await verifyEd25519Signature(payloadText, toBase64(parts[1]), env.TEST_IDENTITY_PUBKEY))) {
      return null
    }
    const claims = JSON.parse(payloadText)
    const valid =
      claims.aud === env.APP_ID + '-preview' &&
      typeof claims.exp === 'number' &&
      claims.exp * 1000 > Date.now() &&
      typeof claims.userId === 'string' &&
      claims.userId &&
      (claims.role === 'admin' || claims.role === 'user') &&
      (claims.activeLocation || claims.companyId) &&
      // The test location when one is bound, the placeholder when not: an identity never reaches another location.
      claims.activeLocation === (env.GHL_TEST_LOCATION_ID || TEST_LOCATION_UNSET)
    return valid ? claims : null
  } catch (err) {
    return null
  }
}
