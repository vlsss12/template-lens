import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inspectManifest, readManifest } from '../public/manifest-check.js'
const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8'))
const json = (value, opts = {}) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' }, ...opts })

test('public manifest shows five observed scalar fields without a proof claim', () => {
  const r = inspectManifest(manifest)
  assert.equal(r.matched, 5); assert.equal(r.total, 5)
  assert.deepEqual(r.rows.map(x => x.value), Object.values(manifest))
  assert.equal(Object.hasOwn(r, 'proof'), false)
})
test('missing, incorrect and extra types are separated without displaying unrelated data', () => {
  const r = inspectManifest({ ...manifest, product: null, version: 7, mode: '', author: undefined, private: 'fixture' })
  assert.equal(r.matched, 1); assert(!JSON.stringify(r).includes('fixture'))
  assert.equal(inspectManifest({}).rows[0].status, 'missing')
  assert.throws(() => inspectManifest([]))
})
test('read uses only the fixed same-origin path, reports current successful read time', async () => {
  const r = await readManifest({ now: () => 42, fetchImpl: async (url, options) => {
    assert.equal(url, '/manifest.json'); assert.equal(options.cache, 'no-store'); assert.equal(options.redirect, 'error')
    return json(manifest)
  } })
  assert.equal(r.readAt, 42); assert.equal(r.matched, 5)
})
test('failure, malformed body, unexpected content type and oversized data cannot show a check', async () => {
  for (const response of [json({}, { status: 502 }), new Response('bad', { headers:{'content-type':'text/html'} }),
    new Response('{', { headers:{'content-type':'application/json'} }), json({ product:'x'.repeat(9000) })])
    await assert.rejects(readManifest({ fetchImpl: async () => response }))
})
