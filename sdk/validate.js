// Validate the signed envelope as supplied. Never coerce, rename or reserialize signed fields.
function strings(object, keys) {
  return !!object && keys.every((k) => typeof object[k] === 'string')
}
export function decodeAttestation(raw) {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 150000) throw Error('input')
  const a = JSON.parse(raw)
  if (
    !strings(a, ['recipient', 'data', 'attConditions', 'additionParams']) ||
    !/^(?:0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/.test(a.recipient) ||
    !strings(a.request, ['url', 'method', 'header', 'body']) ||
    !Array.isArray(a.reponseResolve) ||
    a.reponseResolve.length > 128 ||
    !a.reponseResolve.every((x) => strings(x, ['keyName', 'parseType', 'parsePath'])) ||
    !Number.isSafeInteger(a.timestamp) ||
    a.timestamp <= 0 ||
    !Array.isArray(a.signatures) ||
    a.signatures.length !== 1 ||
    typeof a.signatures[0] !== 'string' ||
    !/^0x[0-9a-fA-F]{130}$/.test(a.signatures[0])
  )
    throw Error('input')
  return a
}

// Return aggregate results only. A signature does not imply that a URL or a field set is expected.
export async function check(raw, expected, verify) {
  let value
  try {
    value = decodeAttestation(raw)
  } catch {
    return { status: 'malformed' }
  }
  try {
    if ((await verify(value)) !== true) return { status: 'mismatch' }
  } catch {
    return { status: 'rejected' }
  }
  const result = { status: 'signed', resolverCount: value.reponseResolve.length }
  if (expected) {
    const actual = value.reponseResolve.map((x) => x.parsePath)
    if (expected.url)
      result.endpoint = value.request.url === expected.url && value.request.method === 'GET'
    result.paths =
      actual.length === expected.paths.length &&
      expected.paths.every((path) => actual.includes(path))
  }
  return result
}
