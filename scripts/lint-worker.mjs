import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const BUNDLE_PATH = 'dist/server/index.mjs'
const CLIENT_DIR = 'dist/client'
const FORBIDDEN = ['.listen(', 'node:fs', 'child_process', 'caches.default', 'process.env.PORT']
const CLIENT_FORBIDDEN_SECRET_NAMES = [
  'SUPABASE_SERVICE_KEY',
  'SUPABASE_DB_PASSWORD',
  'SESSION_KEY',
  'SUPABASE_LIVE_JWT',
  'SUPABASE_PREVIEW_JWT',
  'SUPABASE_DRAFT_PRIVATE_JWT',
  'PREVIEW_TOKEN_KEY',
  'PREVIEW_SESSION_KEY',
  'GHL_TOKEN_KEY',
  'GHL_CLIENT_SECRET',
  'GHL_SSO_KEY'
]

const code = readFileSync(BUNDLE_PATH, 'utf8')
const hits = FORBIDDEN.filter((pattern) => code.includes(pattern))

if (hits.length > 0) {
  console.error('lint-worker: ' + BUNDLE_PATH + ' contains forbidden pattern(s): ' + hits.join(', '))
  console.error('The bundled Worker must never listen on a socket, touch the filesystem, spawn a child')
  console.error('process, use caches.default, or read process.env.PORT — see server/env.mjs / server/dev.mjs.')
  process.exit(1)
}

function listFilesRecursive(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      out.push(...listFilesRecursive(full))
    } else {
      out.push(full)
    }
  }
  return out
}

const clientHits = []
try {
  for (const file of listFilesRecursive(CLIENT_DIR)) {
    const contents = readFileSync(file, 'utf8')
    for (const secretName of CLIENT_FORBIDDEN_SECRET_NAMES) {
      if (contents.includes(secretName)) {
        clientHits.push(file + ': ' + secretName)
      }
    }
  }
} catch (err) {
  // dist/client missing/unreadable is not this script's concern — build:worker:client already failed loudly.
}

if (clientHits.length > 0) {
  console.error('lint-worker: ' + CLIENT_DIR + ' references backend-only secret name(s):')
  for (const hit of clientHits) {
    console.error('  ' + hit)
  }
  console.error('These must never be bundled into client-shipped code.')
  process.exit(1)
}

console.log('lint-worker: OK')
