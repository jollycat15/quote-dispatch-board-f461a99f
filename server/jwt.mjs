function base64UrlEncode(bytes) {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlDecode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function encodeJson(obj) {
  return base64UrlEncode(new TextEncoder().encode(JSON.stringify(obj)))
}

async function importHmacKey(secret) {
  if (!secret || typeof secret !== 'string') {
    throw new Error('JWT signing secret is not set')
  }
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify'
  ])
}

const DEFAULT_EXPIRY_SECONDS = 15 * 60

/** Signs an HS256 JWT with a 15-minute default expiry. claims should NOT include exp/iat — both are set here. */
export async function signJwt(claims, secret, expiresInSeconds = DEFAULT_EXPIRY_SECONDS) {
  const header = { alg: 'HS256', typ: 'JWT' }
  const now = Math.floor(Date.now() / 1000)
  const payload = { ...claims, iat: now, exp: now + expiresInSeconds }
  const signingInput = encodeJson(header) + '.' + encodeJson(payload)
  const key = await importHmacKey(secret)
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput))
  const token = signingInput + '.' + base64UrlEncode(new Uint8Array(signature))
  return { token, expiresIn: expiresInSeconds }
}

/** Verifies signature AND expiry. Returns the decoded claims, or null if invalid/expired. */
export async function verifyJwt(token, secret) {
  if (!token || typeof token !== 'string') {
    return null
  }
  const parts = token.split('.')
  if (parts.length !== 3) {
    return null
  }
  const [headerB64, payloadB64, signatureB64] = parts
  const key = await importHmacKey(secret)
  const valid = await crypto.subtle.verify(
    'HMAC',
    key,
    base64UrlDecode(signatureB64),
    new TextEncoder().encode(headerB64 + '.' + payloadB64)
  )
  if (!valid) {
    return null
  }
  let claims
  try {
    claims = JSON.parse(new TextDecoder().decode(base64UrlDecode(payloadB64)))
  } catch (err) {
    return null
  }
  const now = Math.floor(Date.now() / 1000)
  if (typeof claims.exp !== 'number' || claims.exp <= now) {
    return null
  }
  return claims
}
