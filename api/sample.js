import { readFileSync } from 'node:fs'
const catalog = JSON.parse(readFileSync(new URL('../public/catalog.json', import.meta.url)))
const publicKeys = new Set(
  catalog
    .flatMap((c) => c.fields.flatMap((f) => f.path.match(/[\w-]+/g)))
    .filter((k) => !/^\d+$/.test(k)),
)
const allowed = {
  trace: ['id', 'addr', 'time', 'block', 'contractStatus', 'checked'],
  base: ['registry', 'to', 'at', 'observed', 'selection'],
  sentinel: ['time', 'name', 'version'],
  quote: ['currency', 'bid', 'ask', 'multiplier', 'primus', 'generatedAt', 'stale', 'halted'],
}
// Only explicitly scoped public fields leave the function. Preserve array offsets.
function filterFields(input, keys) {
  if (!input || Array.isArray(input) || typeof input !== 'object') return {}
  const result = {}
  for (const k of keys)
    if (publicKeys.has(k) && Object.hasOwn(input, k)) {
      const v = input[k]
      if (v === null || ['number', 'boolean'].includes(typeof v)) result[k] = v
      else if (typeof v === 'string') {
        if (v.length > 96 || !/^[\w ,.\-:+/]+$/.test(v)) throw Error('Unexpected text')
        result[k] = v
      } else result[k] = Array.isArray(v) ? [] : {}
    }
  return result
}
export function project(id, src) {
  if (!src || typeof src !== 'object' || Array.isArray(src) || src.error)
    throw Error('Invalid source')
  if (id === 'trace') {
    if (src.networks?.[0]?.error) throw Error('Source check failed')
    const s = filterFields(src, ['checked'])
    if (Array.isArray(src.networks))
      s.networks = src.networks.slice(0, 1).map((x) => filterFields(x, allowed.trace.slice(0, 5)))
    return s
  }
  if (id === 'sentinel') {
    const s = filterFields(src, ['time'])
    if (Array.isArray(src.checks))
      s.checks = src.checks
        .slice(0, 4)
        .map((x, i) => (i < 2 ? null : filterFields(x, ['name', 'version'])))
    return s
  }
  return filterFields(src, allowed[id])
}
export default async function sample(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  const send = (status, payload) => {
    res.statusCode = status
    res.end(JSON.stringify(payload))
  }
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return send(405, { error: 'GET only' })
  }
  const q = new URL(req.url, 'https://localhost').searchParams
  const item = catalog.find((x) => x.id === q.get('source'))
  if (!item || q.size !== 1) return send(400, { error: 'Choose one listed source.' })
  try {
    const r = await fetch(item.url, {
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      headers: { Accept: 'application/json' },
    })
    if (!r.ok || !r.headers.get('content-type')?.includes('application/json'))
      throw Error('No JSON')
    const chunks = []
    let size = 0
    for await (const part of r.body) {
      size += part.byteLength
      if (size > 2_000_000) throw Error('Source too large')
      chunks.push(Buffer.from(part))
    }
    const data = project(item.id, JSON.parse(Buffer.concat(chunks).toString('utf8')))
    res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=30')
    send(200, { source: item.id, readAt: Date.now(), data })
  } catch {
    return send(502, { error: 'Public response unavailable. Try again or inspect a saved sample.' })
  }
}
