function base64ToBytes(base64) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function pemToDer(pem) {
  // Env files and some secret stores deliver PEM newlines as the two characters backslash + n.
  const base64 = pem
    .replace(/\\r\\n|\\n/g, '\n')
    .replace(/-----BEGIN [^-]+-----/, '')
    .replace(/-----END [^-]+-----/, '')
    .replace(/\s+/g, '')
  return base64ToBytes(base64)
}

/** Verifies the Ed25519 signature (X-GHL-Signature, base64) over the EXACT raw request body bytes. */
export async function verifyEd25519Signature(rawBody, signatureBase64, publicKeyPem) {
  if (!rawBody || !signatureBase64 || !publicKeyPem) {
    return false
  }
  try {
    const keyDer = publicKeyPem.includes('BEGIN') ? pemToDer(publicKeyPem) : base64ToBytes(publicKeyPem)
    const key = await crypto.subtle.importKey('spki', keyDer, { name: 'Ed25519' }, false, ['verify'])
    const signatureBytes = base64ToBytes(signatureBase64)
    const bodyBytes = new TextEncoder().encode(rawBody)
    return await crypto.subtle.verify('Ed25519', key, signatureBytes, bodyBytes)
  } catch (err) {
    return false
  }
}

/** Webhook event time in ms epoch: body.timestamp when numeric (values < 1e12 are seconds), else undefined. */
export function eventTimeMs(timestamp) {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp) || timestamp <= 0) {
    return undefined
  }
  return timestamp < 1e12 ? timestamp * 1000 : timestamp
}

/** True when the event predates the stored install (eventTs/rowInstalledAt in ms). Unknown on either side => false. */
export function isStaleEvent(eventTs, rowInstalledAt) {
  if (typeof eventTs !== 'number' || typeof rowInstalledAt !== 'number') {
    return false
  }
  return eventTs < rowInstalledAt
}
