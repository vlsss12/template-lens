import { releaseTemplate } from './devhub.js'

// The public manifest contains only the five owner-published release fields.
// No network proof, credential, wallet, or account information is used here.
export function inspectManifest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Expected a JSON object')
  const rows = releaseTemplate.paths.map((path) => {
    const key = path.slice(2)
    if (!Object.hasOwn(input, key)) return { key, path, value: null, status: 'missing' }
    const value = input[key]
    if (typeof value !== 'string' || !value.trim() || value.length > 200)
      return { key, path, value: null, status: 'invalid' }
    return { key, path, value, status: 'matched' }
  })
  return { rows, matched: rows.filter(r => r.status === 'matched').length, total: rows.length }
}

export async function readManifest({ fetchImpl = fetch, now = Date.now, signal } = {}) {
  const response = await fetchImpl('/manifest.json', { cache: 'no-store', redirect: 'error', signal })
  if (!response.ok || !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') || ''))
    throw Error('Manifest unavailable')
  const length = response.headers.get('content-length')
  if (length && Number(length) > 8192) throw Error('Manifest too large')
  const reader = response.body?.getReader()
  if (!reader) throw Error('Empty response')
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let text = '', size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 8192) throw Error('Manifest too large')
      text += decoder.decode(value, { stream: true })
    }
    text += decoder.decode()
    return { ...inspectManifest(JSON.parse(text)), readAt: now() }
  } finally { await reader.cancel().catch(() => {}) }
}
