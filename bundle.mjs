import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const sdk = JSON.parse(readFileSync('node_modules/@primuslabs/zktls-js-sdk/package.json', 'utf8'))
assert.equal(sdk.version, JSON.parse(readFileSync('package.json', 'utf8')).dependencies[sdk.name])
assert(readFileSync('public/index.html', 'utf8').includes('Primus JS SDK v' + sdk.version))
const meta = await build({
  entryPoints: ['sdk/worker.js'],
  outfile: 'public/assets/primus-worker.js',
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  bundle: true,
  minify: true,
  legalComments: 'inline',
  metafile: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  // The SDK logs recovered addresses. No logs from the isolated verifier are needed.
  drop: ['console'],
})
assert(
  Object.keys(meta.metafile.inputs).some((k) =>
    k.endsWith('@primuslabs/zktls-js-sdk/dist/index.js'),
  ),
)
console.log('Bundled ' + sdk.name + ' v' + sdk.version + ' for local signature checks.')
