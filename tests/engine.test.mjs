import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, read, define, compare, simulate, sourceNote } from '../public/engine.js'
import sample, { project } from '../api/sample.js'
const catalog = JSON.parse(readFileSync('public/catalog.json', 'utf8'))

for (const item of catalog) {
  test(item.id + ' matches public baseline and preserves array positions', () => {
    const filtered = project(item.id, item.sample)
    assert.deepEqual(filtered, item.sample)
    assert.deepEqual(compare(item.fields, filtered).counts, {
      matched: item.fields.length,
      moved: 0,
      changed: 0,
      missing: 0,
    })
  })
  test(item.id + ' simulation produces exactly three issues without modifying the sample', () => {
    const original = structuredClone(item.sample)
    assert.deepEqual(compare(item.fields, simulate(item)).counts, {
      matched: item.fields.length - 3,
      moved: 1,
      changed: 1,
      missing: 1,
    })
    assert.deepEqual(item.sample, original)
  })
}
test('limited JSON paths use own keys and exact array offsets', () => {
  assert.deepEqual(parse('$.items[1].item-id'), ['items', 1, 'item-id'])
  assert.equal(read({ items: [false, 0] }, '$.items[1]'), 0)
  assert.equal(read(Object.create({ a: 1 }), '$.a'), undefined)
  assert.equal(read({ a: { 0: 4 } }, '$.a[0]'), undefined)
  for (const bad of ['$..a', '$.x[*]', '$.x[-1]', '$.x[01]', '$' + '.a'.repeat(17)])
    assert.throws(() => parse(bad))
})
test('null, removed and changed types remain distinct from zero, false and empty string', () => {
  const fields = define({ a: 1, b: 'a', c: true, d: 1, e: 1, f: '1' })
  const { rows, counts } = compare(fields, { a: 0, b: '', c: false, d: null, e: '1' })
  assert.deepEqual(counts, { matched: 3, moved: 0, changed: 2, missing: 1 })
  assert.equal(rows[3].actual, 'null')
})
test('a move requires one unclaimed same-name, same-type match and one missing origin', () => {
  const fields = define({ user: { id: 1 } })
  assert.equal(compare(fields, { other: { id: 2 } }).rows[0].candidate, '$.other.id')
  assert.equal(compare(fields, { other: { id: '1' } }).counts.missing, 1)
  assert.equal(compare(fields, { a: { id: 1 }, b: { id: 2 } }).rows[0].ambiguous, true)
  const pair = define({ user: { id: 1 }, team: { id: 2 } })
  assert.equal(compare(pair, { team: { id: 2 } }).counts.missing, 1)
  assert.equal(compare(pair, { record: { id: 1 } }).counts.missing, 2)
})
test('invalid and unbounded baselines are rejected', () => {
  for (const bad of [
    {},
    { k: null },
    { k: Infinity },
    { 'user.id': 1 },
    Array(101).fill(0),
    Array(3001).fill(0),
  ])
    assert.throws(() => define(bad))
})
test('time and content checks are independent of path shape', () => {
  for (const { id, sample, observed } of catalog) {
    assert.match(sourceNote(id, sample, observed + 180001), /stale/)
    assert.match(sourceNote(id, sample, observed - 30001), /ahead/)
    assert.match(sourceNote(id, {}, observed), /missing/)
    assert(!sourceNote(id, sample, observed).includes('missing'))
  }
  const { sample: q, observed: t } = catalog.find((x) => x.id === 'quote')
  assert.match(sourceNote('quote', { ...q, halted: true }, t), /halted/)
  assert.match(sourceNote('quote', q, t + 120001), /stale/)
  assert.match(sourceNote('trace', { checked: t, networks: [{ id: 1 }] }, t), /network ID/)
  assert.match(sourceNote('sentinel', { time: t }, t), /SDK/)
})
test('only public fields are projected, including in nested records', () => {
  assert.deepEqual(
    project('sentinel', { checks: [{ extra: 1 }, { extra: 2 }, { version: '1', other: 2 }] }),
    { checks: [null, null, { version: '1' }] },
  )
  assert.deepEqual(project('trace', { networks: [{ id: 1, other: 'unused' }, { id: 2 }] }), {
    networks: [{ id: 1 }],
  })
  assert.throws(() => project('trace', { networks: [{ error: 'failure' }] }))
  assert.deepEqual(project('quote', { bid: { other: 'unused' }, ask: 0 }), { bid: {}, ask: 0 })
})
async function run(query = 'source=trace', method = 'GET') {
  const headers = {}
  const res = {
    setHeader(k, v) {
      headers[k] = v
    },
    end(s) {
      this.body = JSON.parse(s)
    },
  }
  await sample({ method, url: '/api/sample?' + query }, res)
  return { status: res.statusCode, headers, body: res.body }
}
test('unknown sources, extra parameters and writes never fetch', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', () => {
    throw Error('unexpected')
  })
  for (const q of ['', 'source=bad', 'source=trace&source=base', 'source=base&url=x'])
    assert.equal((await run(q)).status, 400)
  assert.equal((await run('source=trace', 'POST')).status, 405)
  assert.equal(mock.mock.callCount(), 0)
})
test('GET uses the catalog and excludes redirects and unrelated fields', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ checked: 1, other: 2 }),
  )
  const r = await run()
  assert.equal(r.status, 200)
  assert.deepEqual(r.body.data, { checked: 1 })
  const [url, opts] = mock.mock.calls[0].arguments
  assert.equal(url, catalog.find((c) => c.id === 'trace').url)
  assert.equal(opts.redirect, 'error')
  assert.equal(r.headers['Cache-Control'], 'no-store')
})
test('failed, malformed and oversized sources show no false result', async (t) => {
  for (const reply of [
    () => {
      throw Error('unavailable')
    },
    () => new Response('', { status: 503 }),
    () => new Response('text'),
    () => Response.json({ error: 'failed' }),
    () => Response.json(null),
    () => Response.json('a'.repeat(2000001)),
    () => new Response('{', { headers: { 'Content-Type': 'application/json' } }),
  ]) {
    const mock = t.mock.method(globalThis, 'fetch', reply)
    const r = await run()
    assert.equal(r.status, 502)
    assert.deepEqual(Object.keys(r.body), ['error'])
    mock.mock.restore()
  }
})
