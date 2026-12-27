// Reproduce the mapping only. No login, live capture, account key or tool call.
import { readFile, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir, homedir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const skill = join(
  process.env.CODEX_HOME || join(homedir(), '.codex'),
  'skills',
  'web-template-capture',
  'scripts',
)
const { collectCandidatesForSession } = await import(
  pathToFileURL(join(skill, 'find_candidates.mjs'))
)
const samples = JSON.parse(await readFile('public/catalog.json', 'utf8'))
const tmp = await mkdtemp(join(tmpdir(), 'template-lens-'))
const manifest = JSON.parse(await readFile('public/manifest.json', 'utf8'))
const base = process.argv[2] || 'https://template-lens.vercel.app'
if (!/^https:\/\/[a-z0-9-]+\.vercel\.app$|^http:\/\/localhost:4173$/.test(base))
  throw Error('Specify the site origin only')
const rule = {
  id: 'release',
  name: 'Template Lens Release Manifest',
  url: base + '/manifest.json',
  sample: manifest,
  fields: Object.keys(manifest).map((k) => ({ path: '$.' + k, type: 'string' })),
}
const evidence = []
try {
  for (const row of [...samples, rule]) {
    const source = new URL(row.url).origin + '/'
    const sessionDir = join(tmp, row.id)
    await mkdir(join(sessionDir, 'responses'), { recursive: true })
    await writeFile(
      join(sessionDir, 'session.json'),
      JSON.stringify({ site_url: source, website_icons: [] }),
    )
    await writeFile(
      join(sessionDir, 'responses', 'sample.json'),
      JSON.stringify({
        url: row.url,
        page_url: source,
        method: 'GET',
        json: row.sample,
      }),
    )
    const entries = []
    for (const field of row.fields) {
      const parts = field.path.match(/[a-zA-Z_]+|\d+/g)
      const hint = parts.reduce((o, k) => o[k], row.sample)
      const fieldName = parts.at(-1)
      const report = await collectCandidatesForSession({
        sessionDir,
        fieldName,
        fieldType: field.type,
        hintValue: String(hint),
        ownershipMode: 'any_visible_record',
      })
      const index = report.top_candidates.findIndex(
        (c) => c.json_path === field.path && c.request_url === row.url && c.sample_value === hint,
      )
      assert(index >= 0, 'Path not reproduced: ' + row.id + ' ' + field.path)
      const f = join(sessionDir, 'report.json')
      await writeFile(f, JSON.stringify(report))
      execFileSync(
        process.execPath,
        [join(skill, 'emit_template.mjs'), '--report', f, '--index', String(index)],
        { stdio: 'pipe' },
      )
      const draft = JSON.parse(await readFile(join(sessionDir, 'template-draft.json')))
      const entry = JSON.parse(draft.dataSourceTemplate)[0].responseTemplate[0]
      assert.equal(entry.resolver.expression, field.path)
      entries.push(entry)
    }
    console.log(row.id, entries.length, 'resolver paths reproduced')
    evidence.push({ source: row.id, paths: entries.map((e) => e.resolver.expression) })
    if (row.id === 'release') {
      const requestTemplate = {
        host: new URL(base).host,
        targetUrlExpression:
          '^' +
          base.replaceAll('.', String.fromCharCode(92) + '.') +
          '/manifest' +
          String.fromCharCode(92) +
          '.json$',
        targetUrlType: 'REGX',
        ext: {},
        dynamicParamters: [],
        method: 'GET',
      }
      const mapping = {
        dataPageTemplate: { baseUrl: source },
        dataSourceTemplate: [{ requestTemplate, responseTemplate: entries }],
      }
      if (process.argv.includes('--write'))
        await writeFile('public/release-mapping.json', JSON.stringify(mapping, null, 2) + '\n')
      else
        assert.deepEqual(mapping, JSON.parse(await readFile('public/release-mapping.json', 'utf8')))
    }
  }
  if (process.argv.includes('--write'))
    await writeFile('public/paths.json', JSON.stringify(evidence, null, 2) + '\n')
  else assert.deepEqual(evidence, JSON.parse(await readFile('public/paths.json', 'utf8')))
} finally {
  await rm(tmp, { recursive: true, force: true })
}
