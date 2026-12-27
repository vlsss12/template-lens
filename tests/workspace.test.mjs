import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compare, define } from '../public/engine.js'
import { mappingFields, repairPlan, issueMarkdown, inspectPair } from '../public/workspace.js'
import { check } from '../sdk/validate.js'
const mapping = JSON.parse(readFileSync('public/release-mapping.json'))
const data = JSON.parse(readFileSync('public/manifest.json'))
test('published manifest matches all five Primus paths in both Skill formats', () => {
  for (const input of [
    mapping,
    { dataSourceTemplate: JSON.stringify(mapping.dataSourceTemplate) },
    mapping.dataSourceTemplate[0],
  ]) {
    const pair = inspectPair(JSON.stringify(input), JSON.stringify(data), 'mapping')
    assert.deepEqual(pair.fields, define(data))
    assert.equal(compare(pair.fields, pair.data).counts.matched, 5)
  }
})
test('unsupported and ambiguous mappings fail closed', () => {
  const entry = mapping.dataSourceTemplate[0],
    field = entry.responseTemplate[0]
  for (const m of [
    [entry, entry],
    null,
    { responseTemplate: [field, field] },
    { responseTemplate: [{ ...field, fieldType: 'OTHER' }] },
    { responseTemplate: [{ ...field, resolver: { expression: '$.*', type: 'JSON_PATH' } }] },
    { responseTemplate: [{ ...field, feilds: [] }] },
  ])
    assert.throws(() => mappingFields(m))
  assert.throws(() => inspectPair('{}', 'a'.repeat(65001), 'pair'))
})
test('local edits recalculate results and exclude original values', () => {
  const before = { account: { name: 'before', count: 2 }, active: true }
  const after = { profile: { name: 'new-name' }, active: true }
  const { rows } = compare(define(before), after)
  const plan = repairPlan(rows, after, new Map([['$.account.name', '$.profile.name']]))
  assert.equal(plan.counts.matched, 2)
  assert.deepEqual(plan.unresolved, ['$.account.count'])
  assert.equal(rows[0].status, 'moved')
  assert(!JSON.stringify(plan).includes('new-name'))
  for (const path of ['$.missing', '$.active', '$.profile[0]'])
    assert.throws(() => repairPlan(rows, after, new Map([['$.account.name', path]])))
})
test('two paths cannot claim a single replacement', () => {
  const b = { left: 1, right: 2 },
    a = { value: 3 }
  const { rows } = compare(define(b), a)
  assert.throws(
    () =>
      repairPlan(
        rows,
        a,
        new Map([
          ['$.left', '$.value'],
          ['$.right', '$.value'],
        ]),
      ),
    /same path/,
  )
})
test('report keeps simulation label, never emits values or unrelated headers', () => {
  const s = issueMarkdown({
    subject: 'Test',
    mode: 'demo',
    counts: { matched: 0 },
    observedAt: 'today',
    fields: [
      {
        path: '$.x',
        expected: 'number',
        value: 'not-for-export',
        actual: 'string',
        status: 'changed',
      },
    ],
  })
  assert.match(s, /Simulation only/)
  assert(!s.includes('not-for-export'))
})
const proof = {
  recipient: '0x' + '1'.repeat(40),
  request: { url: 'https://example.org/test', method: 'GET', body: '', header: '' },
  data: '{}',
  timestamp: 1700000000000,
  additionParams: '',
  attConditions: '',
  reponseResolve: [{ keyName: 'field', parseType: 'json', parsePath: '$.field' }],
  signatures: ['0x' + '1'.repeat(128) + '1b'],
  attestors: [],
}
const opts = { url: proof.request.url, paths: ['$.field'] }
test('malformed and multi-signature inputs never reach the SDK', async () => {
  for (const value of [
    null,
    {},
    'x',
    { ...proof, signatures: [...proof.signatures, ...proof.signatures] },
    { ...proof, timestamp: 1.5 },
  ]) {
    const res = await check(JSON.stringify(value), opts, () => assert.fail())
    assert.equal(res.status, 'malformed')
  }
})
test('separate source and resolver results for a mocked signature match', async () => {
  const s = JSON.stringify(proof)
  const result = await check(s, opts, () => true)
  assert.deepEqual(result, { status: 'signed', endpoint: true, paths: true, resolverCount: 1 })
  assert.deepEqual(await check(s, { paths: opts.paths }, () => true), {
    status: 'signed',
    paths: true,
    resolverCount: 1,
  })
  const wrong = await check(s, { url: 'other', paths: ['$.other'] }, () => true)
  assert.equal(wrong.endpoint, false)
  assert.equal(wrong.paths, false)
  assert.deepEqual(await check(s, opts, () => false), { status: 'mismatch' })
  assert.deepEqual(
    await check(s, opts, () => {
      throw Error()
    }),
    { status: 'rejected' },
  )
})
