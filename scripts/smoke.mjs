import { compare, sourceNote } from '../public/engine.js'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const entries = JSON.parse(readFileSync('public/catalog.json'))
const site = process.argv[2] || 'http://127.0.0.1:4173'
const get = async (path) => {
  const r = await fetch(site + path, { signal: AbortSignal.timeout(15000), redirect: 'error' })
  if (!r.ok) throw Error(path + ' returned HTTP ' + r.status)
  return r
}
const paths = [
  'index.html',
  'app.js',
  'workspace.js',
  'proof.js',
  'assets/primus-worker.js',
  'site.css',
  'engine.js',
  'mesh.js',
  'assets/mark.svg',
  'assets/icons.svg',
  'catalog.json',
  'paths.json',
  'manifest.json',
  'release-mapping.json',
]
await Promise.all(
  paths.map(async (name) => {
    try {
      const response = await get(name === 'index.html' ? '/' : '/' + name)
      const bytes = Buffer.from(await response.arrayBuffer())
      assert(bytes.equals(readFileSync('public/' + name)))
      console.log(name, 200, 'matches disk')
    } catch (e) {
      console.error(name, e.message, e.cause?.code || '')
      process.exitCode = 1
    }
  }),
)
await Promise.all(
  entries.map(async (e) => {
    try {
      const r = await get('/api/sample?source=' + e.id)
      const v = await r.json()
      assert(v.source === e.id && Number.isSafeInteger(v.readAt))
      const { counts } = compare(e.fields, v.data)
      console.log(e.id, r.status, counts, sourceNote(e.id, v.data))
      if (counts.matched !== e.fields.length) process.exitCode = 1
    } catch (err) {
      console.error(e.id, err.message, err.cause?.code || '')
      process.exitCode = 1
    }
  }),
)
