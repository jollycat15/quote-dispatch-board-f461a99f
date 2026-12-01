import { mkdirSync, writeFileSync } from 'node:fs'

const COMPAT_DATE = '2024-09-23'

const manifest = {
  compatDate: COMPAT_DATE,
  compatFlags: ['nodejs_compat'],
  entry: 'index.mjs'
}

mkdirSync('dist', { recursive: true })
writeFileSync('dist/manifest.json', JSON.stringify(manifest, null, 2) + '\n')
console.log('wrote dist/manifest.json')
