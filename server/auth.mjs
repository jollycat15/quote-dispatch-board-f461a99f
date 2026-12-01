import { verifyJwt } from './jwt.mjs'
import { getEnv } from './env.mjs'
import { log, safeMessage } from './log.mjs'
import { getSessionVersion } from './install-state.mjs'
import { verifyTestIdentity } from './test-identity.mjs'

export const SESSIONS_LIVE_ONLY_MESSAGE = 'Sessions on the test copy need a test identity; open the app from App Studio'

const SESSION_VERSION_CACHE_TTL_MS = 60 * 1000
const sessionVersionCache = new Map()

async function currentSessionVersion(env, resourceId) {
  const cached = sessionVersionCache.get(resourceId)
  if (cached && Date.now() - cached.cachedAt < SESSION_VERSION_CACHE_TTL_MS) {
    return cached.version
  }
  const version = await getSessionVersion(env, resourceId)
  sessionVersionCache.set(resourceId, { version, cachedAt: Date.now() })
  return version
}

export async function requireAuth(c, next) {
  const env = getEnv(c)
  const authHeader = c.req.header('Authorization') || ''
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length) : null

  // The candidate only: a developer's signed test identity ("Open as me") is the session, shaped like the SSO one.
  if (env.APP_ENV === 'preview' && token) {
    const identity = await verifyTestIdentity(env, token)
    if (identity) {
      c.set('user', {
        role: 'app_preview',
        sub: identity.userId,
        location_id: identity.activeLocation ?? null,
        company_id: identity.companyId || null,
        app_id: env.APP_ID,
        user_role: identity.role,
        session_version: 1,
        iss: 'app-studio',
        aud: identity.aud
      })
      if (identity.companyId) {
        c.set('companyId', identity.companyId)
      }
      return next()
    }
  }

  if (!env.SESSION_KEY) {
    return c.json({ error: SESSIONS_LIVE_ONLY_MESSAGE }, 401)
  }

  if (!token) {
    return c.json({ error: 'Not signed in' }, 401)
  }

  const claims = await verifyJwt(token, env.SESSION_KEY)
  if (!claims || claims.aud !== env.APP_ID) {
    return c.json({ error: 'Invalid or expired token' }, 401)
  }

  const resourceId = claims.location_id ?? claims.company_id
  let currentVersion
  try {
    currentVersion = await currentSessionVersion(env, resourceId)
  } catch (err) {
    log.error('session version unavailable', { resourceId, error: safeMessage(err) })
    return c.json({ error: 'Invalid or expired token' }, 401)
  }
  if (claims.session_version !== currentVersion) {
    return c.json({ error: 'Invalid or expired token' }, 401)
  }

  c.set('user', claims)
  if (claims.company_id) {
    // Lets ghl.call(...) mint a location token on demand for agency installs in /api/* routes.
    c.set('companyId', claims.company_id)
  }
  await next()
}
