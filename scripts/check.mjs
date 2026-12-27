import assert from 'node:assert/strict'
import { readFileSync, statSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { compare } from '../public/engine.js'
import { project } from '../api/sample.js'
import { releaseTemplate } from '../public/devhub.js'

for (const dir of ['public', 'api', 'scripts', 'tests']) {
  for (const file of readdirSync(dir).filter((x) => /\.m?js$/.test(x)))
    execFileSync(process.execPath, ['--check', dir + '/' + file])
}
const load = (f) => JSON.parse(readFileSync('public/' + f + '.json', 'utf8'))
const catalog = load('catalog'),
  paths = load('paths'),
  manifest = load('manifest')
const mapping = load('release-mapping')
assert.equal(new Set(catalog.map((e) => e.id)).size, 4)
assert.equal(manifest.version, JSON.parse(readFileSync('package.json', 'utf8')).version)
for (const item of catalog) {
  assert.equal(new URL(item.url).protocol, 'https:')
  assert.deepEqual(project(item.id, item.sample), item.sample)
  assert.equal(compare(item.fields, item.sample).counts.matched, item.fields.length)
  assert.deepEqual(
    paths.find((p) => p.source === item.id).paths,
    item.fields.map((f) => f.path),
  )
}
assert.equal(catalog.flatMap((e) => e.fields).length, 24)
const base = new URL(mapping.dataPageTemplate.baseUrl)
const [{ requestTemplate: req, responseTemplate: fields }] = mapping.dataSourceTemplate
assert.equal(req.host, base.host)
assert.equal(req.method, 'GET')
assert.equal(releaseTemplate.method, req.method)
assert.match(releaseTemplate.id, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
assert.equal(releaseTemplate.url, new URL('manifest.json', base).href)
assert.deepEqual(releaseTemplate.paths, fields.map((f) => f.resolver.expression))
assert(new RegExp(req.targetUrlExpression).test(new URL('manifest.json', base).href))
assert.deepEqual(
  fields.map((f) => f.resolver.expression),
  Object.keys(manifest).map((k) => '$.' + k),
)
assert.deepEqual(
  paths.find((p) => p.source === 'release').paths,
  fields.map((f) => f.resolver.expression),
)
assert.deepEqual(
  fields.map((f) => f.feilds[0].key),
  Object.keys(manifest),
)
const html = readFileSync('public/index.html', 'utf8'),
  css = readFileSync('public/site.css', 'utf8')
const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
assert.equal(ids.length, new Set(ids).size)
for (const [, asset] of (html + css).matchAll(/(?:href=|src=|url\()["']?(\/[\w./-]+)/g))
  assert(statSync('public' + asset).isFile(), asset)
console.log(
  'Ready to serve public/ and api/sample.js. Verified syntax, assets and 29 resolver paths.',
)
