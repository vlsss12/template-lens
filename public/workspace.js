import { compare, define, kind, parse, read } from './engine.js'

export function parseInput(text) {
  if (text.length > 65000) throw Error('Use up to 65,000 characters per input.')
  try {
    return JSON.parse(text)
  } catch {
    throw Error('Enter valid JSON in both inputs.')
  }
}

// Read only path metadata. Ignore hostnames, headers, request bodies and identifiers.
export function mappingFields(input) {
  let raw = input?.dataSourceTemplate ?? input
  if (typeof raw === 'string') raw = parseInput(raw)
  const records = Array.isArray(raw) ? raw : [raw]
  if (records.length !== 1)
    throw Error('Select one endpoint. Paste its dataSourceTemplate entry separately.')
  const rows = records[0]?.responseTemplate
  if (!Array.isArray(rows) || !rows.length || rows.length > 100)
    throw Error('Choose a Primus mapping with 1–100 responseTemplate fields.')
  const used = new Set()
  return rows.map((row, i) => {
    const path = row?.resolver?.expression
    const meta = row?.feilds ?? row?.fields
    const type = Array.isArray(meta) && meta.length === 1 ? meta[0]?.DataType : null
    if (
      row?.resolver?.type !== 'JSON_PATH' ||
      !['string', 'number', 'boolean'].includes(type) ||
      (row.valueType !== undefined && row.valueType !== 'FIXED_VALUE') ||
      (row.fieldType !== undefined && row.fieldType !== 'FIELD_REVEAL')
    )
      throw Error(
        'Field ' +
          (i + 1) +
          ' needs one fixed, revealed JSON_PATH with a string, number or boolean DataType.',
      )
    parse(path)
    if (used.has(path)) throw Error('The mapping contains duplicate paths. Use one entry per path.')
    used.add(path)
    return { path, type }
  })
}

export function inspectPair(expected, response, format) {
  const first = parseInput(expected)
  const fields = format === 'mapping' ? mappingFields(first) : define(first)
  const data = parseInput(response)
  if (data === null || typeof data !== 'object')
    throw Error('Use an object or array for the new response.')
  compare(fields, data)
  return { fields, data, format }
}

export function repairPlan(rows, data, edits) {
  const used = new Set(),
    changes = []
  const fields = rows.map(({ path, type, status }) => {
    const next = (edits.get(path) || '').trim() || path
    if (next !== path) {
      if (status === 'matched') throw Error('Keep matching fields unchanged.')
      parse(next)
      const value = read(data, next)
      if (value === undefined) throw Error('The replacement path is absent from this response.')
      if (kind(value) !== type) throw Error('The replacement must be a ' + type + '.')
      changes.push({ from: path, to: next, type })
    }
    if (used.has(next)) throw Error('Two fields cannot use the same path. Choose another path.')
    used.add(next)
    return { path: next, type }
  })
  const { counts, rows: updated } = compare(fields, data)
  return {
    changes,
    counts,
    unresolved: updated.filter((r) => r.status !== 'matched').map((r) => r.path),
  }
}

export const actionFor = (row) => {
  if (row.status === 'matched') return 'Check that the value belongs to the intended record.'
  if (row.status === 'changed')
    return (
      'Expected ' +
      row.type +
      ', received ' +
      row.actual +
      '. Check the source type before editing the mapping.'
    )
  if (row.status === 'moved')
    return 'Review ' + row.candidate + ' and confirm the record and meaning.'
  return row.ambiguous
    ? 'Several matches are possible. Inspect the parent and array position.'
    : 'Check the endpoint, parent object and array position.'
}

export function issueMarkdown(report) {
  const issues = report.fields.filter((r) => r.status !== 'matched')
  const title = issues.length ? 'Template field review' : 'Template structure check'
  const lines = [
    '# ' + title,
    '',
    report.subject + ' · ' + report.mode + ' · ' + report.observedAt,
    '',
    report.counts.matched +
      ' of ' +
      report.fields.length +
      ' paths match their expected types. ' +
      issues.length +
      ' need review.',
    '',
  ]
  if (report.mode === 'demo')
    lines.push('**Simulation only.** The input was intentionally altered.', '')
  if (report.mode === 'saved') lines.push('**Saved sample.** Current status is unknown.', '')
  if (report.mode === 'live') lines.push('Source: ' + report.source, '')
  if (report.hasWarning && report.mode === 'live')
    lines.push('Check the upstream status and freshness in the inspector.', '')
  for (const r of issues)
    lines.push(
      '- ' +
        String.fromCharCode(96) +
        r.path +
        String.fromCharCode(96) +
        ' (' +
        r.status +
        ', expected ' +
        r.expected +
        '). ' +
        actionFor({ ...r, type: r.expected }),
    )
  lines.push(
    '',
    'Recheck with a fresh, redacted sample before changing a resolver.',
    'Template Lens · Structure only. No proof issued. Response values omitted.',
  )
  return lines.join('\n')
}
