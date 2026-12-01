import CryptoJS from 'crypto-js'

/** Decrypts a HighLevel custom-page SSO payload with the app's GHL_SSO_KEY. Returns the parsed JSON
 * (userId, companyId, activeLocation, role, type, email — per public docs; UNVERIFIED against a real
 * payload) or throws if decryption/parsing fails. */
export function decryptSsoPayload(ssoPayload, ssoKey) {
  const decrypted = CryptoJS.AES.decrypt(ssoPayload, ssoKey).toString(CryptoJS.enc.Utf8)
  if (!decrypted) {
    throw new Error('SSO payload decryption failed (wrong key, or not a CryptoJS AES payload)')
  }
  return JSON.parse(decrypted)
}

/** The claims of an SSO payload. A draft or version Worker (APP_ENV preview) holds no GHL_SSO_KEY: the platform's auth proxy
 * decrypts it. Live, and a preview that still holds the key, decrypt locally. Throws when the payload cannot be decrypted. */
export async function decryptSsoClaims(env, ssoPayload) {
  if (env.APP_ENV !== 'preview' || env.GHL_SSO_KEY || !env.AUTH_PROXY_BASE) {
    return decryptSsoPayload(ssoPayload, env.GHL_SSO_KEY)
  }
  const res = await fetch(env.AUTH_PROXY_BASE + '/sso/decrypt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ payload: ssoPayload }),
    signal: AbortSignal.timeout(15000)
  })
  if (!res.ok) {
    throw new Error('SSO payload decryption failed (auth proxy answered ' + res.status + ')')
  }
  return res.json()
}
