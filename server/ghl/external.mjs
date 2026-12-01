// Third-party API calls on an end-customer's connected account (design 2026-10-19 section 3.2), moved from v1
// server/ghl-external.mjs. Platform file. App code calls it as ghl.external(c, locationId, url, init, { accountId }).
import { GhlError } from './errors.mjs'
import { ghlSessionStorage } from './session.mjs'

function badExternalUrl(hint) {
  return new GhlError('app_bug', { opId: 'external', hint })
}

/** Returns the parsed href (fetch uses that exact string, never the caller's value). Only public https hosts: the platform's own network (localhost, loopback, private and link-local ranges, IPv6 literals) is never a third-party API. */
function assertExternalUrl(url) {
  let parsed
  try {
    parsed = new URL(url instanceof URL ? url.href : String(url))
  } catch {
    throw badExternalUrl('ghl.external needs an absolute https URL as a string')
  }
  if (parsed.protocol !== 'https:') throw badExternalUrl('ghl.external only calls https URLs')
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '')
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.indexOf(':') !== -1) {
    throw badExternalUrl('ghl.external does not call local or private hosts')
  }
  const quad = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host)
  if (quad) {
    const a = Number(quad[1])
    const b = Number(quad[2])
    if (a === 0 || a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)) {
      throw badExternalUrl('ghl.external does not call local or private hosts')
    }
  }
  return parsed.href
}

/** ghl.external(c, locationId, url, init, { accountId }) - calls a third-party API through the platform's outbound
 * Worker. It sends two headers the outbound Worker strips before the request leaves the platform: 'x-ghl-external-auth'
 * (the connected account id, or empty for the default account) and 'x-ghl-app-token' (this install's own access token,
 * which proves which install is acting). It NEVER sets Authorization: the outbound Worker injects the third-party bearer
 * token. Any public https host is reachable; the outbound Worker replies 403 only for internal addresses, platform control planes and other App Studio apps. */
export async function external(c, locationId, url, init = {}, { accountId } = {}) {
  if (!locationId) {
    throw new Error('ghl.external requires a locationId')
  }
  const checkedUrl = assertExternalUrl(url)
  const session = await ghlSessionStorage(c).getSession(locationId)
  if (!session || !session.access_token) {
    throw new Error('No stored GHL session for resource ' + locationId)
  }
  const headers = new Headers(init.headers || {})
  headers.delete('Authorization')
  headers.set('x-ghl-external-auth', accountId || '')
  headers.set('x-ghl-app-token', session.access_token)
  return fetch(checkedUrl, { ...init, headers })
}
