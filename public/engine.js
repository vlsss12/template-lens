// Deliberately small JSONPath subset. No expression evaluation or recursive descent.
const scalar = ['string', 'number', 'boolean']
export const kind = (x) => (x === null ? 'null' : Array.isArray(x) ? 'array' : typeof x)
export function parse(path) {
  if (
    typeof path !== 'string' ||
    path.length > 240 ||
    !/^\$(?:\.[A-Za-z_][\w-]*|\[(?:0|[1-9]\d{0,3})\]){1,16}$/.test(path)
  )
    throw Error('Use paths like $.data.name or $.items[0].id, up to 16 levels.')
  return [...path.matchAll(/\.([\w-]+)|\[(\d+)\]/g)].map((m) => m[1] ?? Number(m[2]))
}
export function read(obj, path) {
  for (const key of parse(path)) {
    if (
      !obj ||
      typeof obj !== 'object' ||
      Array.isArray(obj) !== (typeof key === 'number') ||
      !Object.hasOwn(obj, key)
    )
      return undefined
    obj = obj[key]
  }
  return obj
}
export function leaves(obj) {
  const results = []
  let nodes = 0
  function walk(x, path, depth) {
    if (++nodes > 3000 || depth > 16)
      throw Error('Use a smaller sample with at most 3,000 nodes and 16 levels.')
    if (kind(x) === 'object' || Array.isArray(x)) {
      for (const k of Object.keys(x)) {
        if (!Array.isArray(x) && !/^[A-Za-z_][\w-]*$/.test(k))
          throw Error(
            'Only simple keys with letters, digits, underscores and hyphens are supported.',
          )
        walk(x[k], path + (Array.isArray(x) ? '[' + k + ']' : '.' + k), depth + 1)
      }
    } else {
      if (typeof x === 'number' && !Number.isFinite(x)) throw Error('Numbers must be finite.')
      parse(path)
      results.push({ path, type: kind(x), value: x })
    }
  }
  walk(obj, '$', 0)
  return results
}
export function define(baseline) {
  const data = leaves(baseline)
  if (!data.length || data.length > 100 || data.some((x) => !scalar.includes(x.type)))
    throw Error('The baseline needs 1–100 non-null fields of type string, number or boolean.')
  return data.map(({ path, type }) => ({ path, type }))
}
export function compare(fields, source) {
  const values = leaves(source)
  const pinned = new Set(fields.map((f) => f.path))
  const rows = fields.map((f) => {
    const value = read(source, f.path)
    if (value !== undefined)
      return {
        ...f,
        status: kind(value) === f.type ? 'matched' : 'changed',
        actual: kind(value),
        value,
      }
    const name = parse(f.path).at(-1)
    const options = values.filter(
      (x) =>
        typeof name === 'string' &&
        parse(x.path).at(-1) === name &&
        x.type === f.type &&
        !pinned.has(x.path),
    )
    const unique =
      options.length === 1 &&
      fields.filter((x) => parse(x.path).at(-1) === name && read(source, x.path) === undefined)
        .length === 1
    return unique
      ? { ...f, status: 'moved', candidate: options[0].path }
      : { ...f, status: 'missing', ambiguous: options.length > 0 }
  })
  const counts = Object.fromEntries(
    ['matched', 'moved', 'changed', 'missing'].map((k) => [
      k,
      rows.filter((r) => r.status === k).length,
    ]),
  )
  return { rows, counts }
}
export function simulate(entry) {
  const obj = structuredClone(entry.sample)
  const [first, second, third] = entry.fields
  const parent = (f) => {
    const keys = parse(f.path),
      key = keys.pop()
    return [keys.reduce((x, k) => x[k], obj), key]
  }
  const [a, k] = parent(first),
    [b, j] = parent(second),
    [c, h] = parent(third)
  obj.revised = { [k]: a[k] }
  delete a[k]
  b[j] = typeof b[j] === 'number' ? String(b[j]) : 123
  delete c[h]
  return obj
}
export function sourceNote(id, s, now = Date.now()) {
  const time = {
    base: s.observed,
    trace: s.checked,
    sentinel: s.time,
    quote: typeof s.generatedAt === 'string' ? Date.parse(s.generatedAt) : NaN,
  }[id]
  if (
    !Number.isSafeInteger(time) ||
    now - time > (id === 'quote' ? 120000 : 180000) ||
    time - now > 30000
  )
    return 'Source time is missing, stale or ahead of this device.'
  if (
    id === 'trace' &&
    (s.networks?.[0]?.id !== 42161 ||
      s.networks[0].addr?.toLowerCase?.() !== '0x982cef8d9f184566c2bec48c4fb9b6e7b0b4a58b')
  )
    return 'Check the network ID and verifier address before use.'
  if (
    id === 'sentinel' &&
    (s.checks?.[2]?.name !== 'Primus JS SDK' || s.checks?.[3]?.name !== 'Primus Core SDK')
  )
    return 'SDK names or list positions differ from the baseline.'
  if (
    id === 'base' &&
    (s.registry?.toLowerCase?.() !== '0x9c1bb8197720d08da6b9dab5704a406a24c97642' ||
      !['Insufficient', 'Available'].includes(s.selection))
  )
    return 'Registry or selection result requires review.'
  if (id === 'quote') {
    if (s.halted !== false || s.stale !== false || s.currency !== 'USD')
      return 'Reference is stale, halted or in an unexpected currency.'
    return 'Upstream receipt status reported by ProofRoute: ' + String(s.primus ?? 'unknown') + '.'
  }
  return ''
}
