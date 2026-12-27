import { addSources, useComparison } from './proof.js'
import { releaseTemplate } from './devhub.js'
import { mountManifestView } from './manifest-view.js'
import { inspectPair, actionFor, repairPlan, issueMarkdown, parseInput } from './workspace.js'
import { compare, sourceNote, simulate } from './engine.js'
import { draw } from './mesh.js'
const $ = (q) => document.querySelector(q)
const all = (q) => document.querySelectorAll(q)
$('#devhubTemplateId').textContent = releaseTemplate.id
const node = (tag, cls = '', text = '') => {
  const n = document.createElement(tag)
  n.className = cls
  n.textContent = text
  return n
}
const icon = (name) => {
  const ns = 'http://www.w3.org/2000/svg',
    svg = document.createElementNS(ns, 'svg'),
    use = document.createElementNS(ns, 'use')
  for (const [k, v] of Object.entries({
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.8,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    class: 'ico',
    'aria-hidden': 'true',
  }))
    svg.setAttribute(k, v)
  use.setAttribute('href', '/assets/icons.svg#' + name)
  svg.append(use)
  return svg
}
all('[data-icon]').forEach((x) => x.replaceWith(icon(x.dataset.icon)))
new ResizeObserver(() => draw($('#mesh'))).observe($('.hero'))
const print = (t) => new Date(t).toISOString().slice(0, 19).replace('T', ' ') + ' UTC'
const names = { matched: 'Matched', moved: 'Moved?', changed: 'Changed', missing: 'Missing' }
const icons = {
  matched: 'circle-check',
  moved: 'arrow-right-left',
  changed: 'triangle-alert',
  missing: 'x',
}
const run = $('#run'),
  sel = $('#source'),
  code = $('#code'),
  box = $('#fields'),
  results = $('#status'),
  metrics = $('#metrics'),
  note = $('#notice')
let catalog = [],
  entry,
  mode = 'live',
  generation = 0,
  abort,
  shown,
  lines,
  custom,
  timer
const flash = (text) => {
  clearTimeout(timer)
  $('#toast').textContent = text
  timer = setTimeout(() => ($('#toast').textContent = ''), 2400)
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text)
    flash('Copied to clipboard')
  } catch {
    flash('Clipboard unavailable. Select the text and copy it manually.')
  }
}
mountManifestView({ copy })
function open(id) {
  const d = $('#' + id)
  if (!d.open) d.showModal()
}
all('[data-open]').forEach((b) => (b.onclick = () => open(b.dataset.open)))
all('.close').forEach((b) => (b.onclick = () => b.closest('dialog').close()))
all('dialog').forEach((d) =>
  d.addEventListener('click', (e) => {
    if (e.target === d) d.close()
  }),
)
function ring(count, total) {
  const n = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  n.setAttribute('viewBox', '0 0 64 64')
  n.setAttribute('class', 'ring')
  n.setAttribute('aria-hidden', 'true')
  const valid = count === total
  const circle = (color, amount) => {
    const c = document.createElementNS(n.namespaceURI, 'circle')
    for (const [k, v] of Object.entries({
      cx: 32,
      cy: 32,
      r: 27,
      fill: 'none',
      stroke: color,
      'stroke-width': 5,
      'stroke-dasharray': amount * 169.646 + ' 171',
      transform: 'rotate(-90 32 32)',
    }))
      c.setAttribute(k, v)
    n.append(c)
  }
  circle('#f7d9c6', 1)
  circle('#18a16e', count / total)
  const symbol = icon(valid ? 'check' : 'triangle-alert')
  for (const [k, v] of Object.entries({
    x: 18,
    y: 18,
    width: 28,
    height: 28,
    stroke: valid ? '#099461' : '#d06114',
    'stroke-width': 2.8,
    class: 'ring-icon',
  }))
    symbol.setAttribute(k, v)
  n.append(symbol)
  return n
}
function drawCode(obj) {
  lines = new Map()
  const frag = document.createDocumentFragment()
  function visit(x, path, depth, key, last) {
    const ln = node('span', 'line', '  '.repeat(depth))
    if (key !== null) ln.append(node('span', 'key', JSON.stringify(key)), ': ')
    lines.set(path, ln)
    frag.append(ln)
    const end = last ? '' : ','
    if (x !== null && typeof x === 'object') {
      const arr = Array.isArray(x),
        entries = Object.entries(x)
      ln.append(arr ? '[' : '{')
      entries.forEach(([k, v], i) =>
        visit(
          v,
          path + (arr ? '[' + k + ']' : '.' + k),
          depth + 1,
          arr ? null : k,
          i === entries.length - 1,
        ),
      )
      frag.append(node('span', 'line', '  '.repeat(depth) + (arr ? ']' : '}') + end))
    } else {
      ln.append(
        node(
          'span',
          typeof x === 'string' ? 'str' : typeof x === 'number' ? 'num' : 'other',
          JSON.stringify(x),
        ),
        end,
      )
    }
  }
  visit(obj, '$', 0, null, true)
  code.replaceChildren(frag)
  code.parentElement.scrollTop = code.parentElement.scrollLeft = 0
}
function focusRow(row, b) {
  for (const btn of box.children) btn.setAttribute('aria-pressed', String(btn === b))
  code.querySelector('.selected')?.classList.remove('selected')
  const ln = lines.get(row.candidate || row.path)
  if (ln) {
    ln.classList.add('selected')
    const frame = code.parentElement,
      top = ln.getBoundingClientRect().top - frame.getBoundingClientRect().top
    if (top < 0 || top > frame.clientHeight - 26) frame.scrollTop += top - frame.clientHeight / 2
  }
  const body = $('#explain')
  body.replaceChildren(node('strong', '', row.path))
  if (row.status === 'moved') {
    body.append(
      'Possible move to ' + row.candidate + '. Confirm the meaning before changing the resolver.',
    )
    const btn = node('button', '', 'Copy suggested path')
    btn.onclick = () => copy(row.candidate)
    body.append(btn)
  } else if (row.status === 'changed')
    body.append(
      'Expected ' +
        row.type +
        ', received ' +
        row.actual +
        '. Confirm the API type before adjusting the template.',
    )
  else if (row.status === 'missing')
    body.append(
      row.ambiguous
        ? 'Multiple possibilities. Check the original record and its context.'
        : 'Path absent. Check the source version, parent keys and array position.',
    )
  else
    body.append(
      'Expected ' + row.type + ' · Received ' + row.actual + '. The path and value type match.',
    )
}
function show(data, time, warning = '') {
  const fields = mode === 'local' ? custom.fields : entry.fields
  const { rows, counts } = compare(fields, data)
  shown = { rows, counts, data, time, hasWarning: Boolean(warning) }
  const issues = rows.length - counts.matched
  $('#reviewTools').hidden = false
  $('#repair').hidden = !issues
  $('#checkTitle').textContent = issues ? 'Review the changes' : 'Share this check'
  $('#checkAdvice').textContent = issues
    ? 'Test replacement paths before editing a template.'
    : 'Download a Markdown summary without response values.'
  const message = node('div')
  message.append(
    node(
      'h2',
      '',
      issues
        ? issues + (issues === 1 ? ' field needs' : ' fields need') + ' review'
        : 'All ' + rows.length + ' fields match',
    ),
    node(
      'p',
      '',
      {
        live: 'Compared with the fetched public response.',
        demo: 'Simulated changes to a saved sample.',
        saved: 'Compared with a saved public sample.',
        local: 'Compared locally in this tab.',
      }[mode],
    ),
  )
  results.replaceChildren(ring(counts.matched, rows.length), message)
  metrics.replaceChildren()
  for (const [key, count] of Object.entries(counts)) {
    const cell = node('div', 'meter ' + key)
    cell.append(
      node('strong', '', String(count)),
      node('small', '', key === 'moved' ? 'Moved?' : names[key]),
    )
    metrics.append(cell)
  }
  note.textContent = warning
  note.hidden = !warning
  $('#readTime').replaceChildren(
    icon('clock'),
    (mode === 'live' ? 'Fetched ' : mode === 'local' ? 'Checked ' : 'Sample ') + print(time),
  )
  drawCode(data)
  box.replaceChildren()
  for (const row of rows) {
    const btn = node('button', 'row ' + row.status)
    const status = node('span', 'pill')
    status.append(icon(icons[row.status]), names[row.status])
    btn.append(
      node('code', '', row.path),
      node('span', '', row.type),
      status,
      icon('chevron-right'),
    )
    btn.onclick = () => focusRow(row, btn)
    box.append(btn)
  }
  const index = Math.max(
    0,
    rows.findIndex((r) => r.status === 'moved'),
  )
  focusRow(rows[index], box.children[index])
  box.scrollTop = 0
  $('#copy').disabled = $('#export').disabled = false
}
function prepare() {
  shown = null
  useComparison(mode === 'local' ? custom.fields : null)
  $('#reviewTools').hidden = true
  sel.querySelector('[value="local"]')?.remove()
  if (mode === 'local') {
    const o = new Option(
      custom.format === 'mapping' ? 'Your Primus mapping' : 'Your JSON comparison',
      'local',
    )
    o.disabled = true
    sel.add(o)
    sel.value = 'local'
  } else if (entry) sel.value = entry.id
  results.replaceChildren(icon('refresh-cw'), ' Reading response…')
  metrics.replaceChildren()
  box.replaceChildren(node('p', 'empty', 'Checking paths and expected value types…'))
  code.replaceChildren()
  $('#explain').replaceChildren()
  $('#copy').disabled = $('#export').disabled = true
  $('#readTime').textContent = ''
  note.hidden = true
  const meta = $('#sourceMeta')
  meta.replaceChildren()
  if (mode === 'local') meta.append(icon('lock'), 'Local comparison · No upload')
  else {
    const a = node('a', '', entry.url.replace('https://', ''))
    a.href = entry.url
    a.target = '_blank'
    a.rel = 'noopener'
    a.append(icon('arrow-up-right'))
    meta.append(node('b', '', mode === 'live' ? 'GET' : 'SAMPLE'), a)
  }
  all('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)))
  run.querySelector('span').textContent =
    mode === 'local'
      ? 'Edit JSON'
      : mode === 'live'
        ? 'Run check'
        : mode === 'saved'
          ? 'Retry live'
          : 'Run simulation'
}
async function start(next) {
  if (!entry && next !== 'local') return
  generation++
  const gen = generation
  abort?.abort()
  abort = new AbortController()
  mode = next
  prepare()
  run.disabled = true
  const ctl = abort,
    deadline = setTimeout(() => ctl.abort(), 12000)
  try {
    if (mode === 'demo')
      return show(
        simulate(entry),
        entry.observed,
        'Simulation only. One key moved, one changed type and one was removed. Your template is unchanged.',
      )
    if (mode === 'saved')
      return show(
        entry.sample,
        entry.observed,
        'Saved sample only. Current source availability is unknown.',
      )
    if (mode === 'local') return show(custom.data, Date.now())
    const r = await fetch('/api/sample?source=' + entry.id, { signal: ctl.signal })
    if (!r.ok) throw Error()
    const json = await r.json()
    if (gen !== generation) return
    if (
      json.source !== entry.id ||
      !Number.isSafeInteger(json.readAt) ||
      !json.data ||
      typeof json.data !== 'object' ||
      Array.isArray(json.data)
    )
      throw Error()
    show(json.data, json.readAt, sourceNote(entry.id, json.data))
  } catch {
    if (gen !== generation) return
    shown = null
    metrics.replaceChildren()
    code.replaceChildren()
    results.replaceChildren(icon('triangle-alert'), 'No current result')
    box.replaceChildren(node('p', 'empty', 'Waiting for a valid response.'))
    note.textContent =
      mode === 'live'
        ? 'The live source could not be read. No field status was inferred.'
        : 'Could not compare this sample.'
    const use = node('button', '', 'View saved sample')
    use.onclick = () => start('saved')
    note.append(use)
    note.hidden = false
    $('#explain').textContent = 'No response to display.'
  } finally {
    clearTimeout(deadline)
    if (gen === generation) run.disabled = false
  }
}
let inputFormat = 'pair',
  exampleBaseline = ''
const example = () => {
  const baseline = { account: { plan: 'Core', limit: 100, active: true } }
  const mapping = {
    dataSourceTemplate: [
      {
        responseTemplate: ['plan', 'limit', 'active'].map((key) => ({
          resolver: { type: 'JSON_PATH', expression: '$.account.' + key },
          fieldType: 'FIELD_REVEAL',
          valueType: 'FIXED_VALUE',
          feilds: [{ key, DataType: typeof baseline.account[key] }],
        })),
      },
    ],
  }
  $('#baseline').value = JSON.stringify(inputFormat === 'pair' ? baseline : mapping, null, 2)
  exampleBaseline = $('#baseline').value
  $('#incoming').value = JSON.stringify(
    { account: { limit: '100' }, subscription: { plan: 'Core' } },
    null,
    2,
  )
  $('#issue').textContent = ''
}
function setFormat(next) {
  const replaceExample = exampleBaseline && $('#baseline').value === exampleBaseline
  inputFormat = next
  if (replaceExample) {
    const current = $('#incoming').value
    example()
    $('#incoming').value = current
  }
  const pair = next === 'pair'
  $('#pairMode').setAttribute('aria-pressed', String(pair))
  $('#mappingMode').setAttribute('aria-pressed', String(!pair))
  $('#firstLabel').textContent = pair ? 'Expected response' : 'Primus mapping'
  $('#baseline').placeholder = pair
    ? 'Paste expected JSON or open a file'
    : 'Paste a single endpoint mapping or open a file'
  $('#formatHelp').textContent = pair
    ? 'Compare an earlier response with a new sample.'
    : 'Use one JSON endpoint with fixed, revealed fields. Request URLs are ignored.'
  $('#issue').textContent = ''
}
setFormat('pair')
$('#pairMode').onclick = () => setFormat('pair')
$('#mappingMode').onclick = () => setFormat('mapping')
$('#reset').onclick = example
$('#clearInputs').onclick = () => {
  $('#baseline').value = $('#incoming').value = $('#issue').textContent = ''
  $('#filePicker').value = ''
  exampleBaseline = ''
  $('#baseline').focus()
}
const picker = $('#filePicker')
all('[data-file]').forEach(
  (btn) =>
    (btn.onclick = () => {
      picker.dataset.target = btn.dataset.file
      picker.value = ''
      picker.click()
    }),
)
picker.onchange = async () => {
  const file = picker.files[0]
  if (!file) return
  const field = $('#' + picker.dataset.target)
  try {
    if (file.size > 260000) throw Error('Choose a smaller JSON file.')
    const source = await file.text()
    if (!$('#local').open || picker.files[0] !== file) return
    parseInput(source)
    field.value = source
    field.focus()
    $('#issue').textContent = ''
  } catch (e) {
    $('#issue').textContent = e.message
  }
}
function edit() {
  if (!$('#baseline').value && !$('#incoming').value) example()
  $('#issue').textContent = ''
  open('local')
}
$('#jsonForm').onsubmit = (e) => {
  e.preventDefault()
  try {
    custom = inspectPair($('#baseline').value, $('#incoming').value, inputFormat)
    $('#local').close()
    start('local')
  } catch (e) {
    $('#issue').textContent = e.message
  }
}
all('[data-mode]').forEach(
  (b) => (b.onclick = () => (b.dataset.mode === 'local' ? edit() : start(b.dataset.mode))),
)
$('#copy').onclick = () => {
  if (shown) copy(JSON.stringify(shown.data, null, 2))
}
function makeReport() {
  if (!shown) return
  return {
    hasWarning: shown.hasWarning,
    format: 'template-lens/v1',
    source: mode === 'local' ? 'Local JSON' : entry.url,
    mode,
    subject:
      mode === 'local'
        ? custom.format === 'mapping'
          ? 'Primus mapping'
          : 'Custom comparison'
        : entry.name,
    observedAt: new Date(shown.time).toISOString(),
    exportedAt: new Date().toISOString(),
    scope: 'Structure only. No proof issued.',
    counts: shown.counts,
    fields: shown.rows.map(({ path, type, status, actual, candidate, ambiguous }) => ({
      path,
      expected: type,
      status,
      actual,
      candidate,
      ambiguous,
    })),
  }
}
function saveFile(title, content, type = 'application/json') {
  const url = URL.createObjectURL(
    new Blob([typeof content === 'string' ? content : JSON.stringify(content, null, 2)], { type }),
  )
  const a = node('a')
  a.download = 'template-lens-' + (mode === 'local' ? 'custom' : entry.id) + '-' + mode + title
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
$('#export').onclick = () => {
  if (shown) saveFile('.json', makeReport())
}
$('#issueDownload').onclick = () => {
  if (shown) saveFile('-review.md', issueMarkdown(makeReport()), 'text/markdown;charset=utf-8')
}
$('#repair').onclick = () => {
  if (!shown) return
  const inputs = new Map(),
    list = $('#fixList'),
    download = $('#planDownload'),
    error = $('#fixError'),
    score = $('#comparison')
  const report = makeReport(),
    before = shown.counts.matched,
    total = shown.rows.length
  let plan
  $('#fixScope').textContent =
    report.subject +
    ' · ' +
    {
      live: 'Public response',
      saved: 'Saved sample',
      demo: 'Simulation only',
      local: 'Local comparison',
    }[mode]
  function recalc() {
    try {
      plan = repairPlan(
        shown.rows,
        shown.data,
        new Map([...inputs].map(([key, el]) => [key, el.value])),
      )
      score.textContent =
        before +
        ' of ' +
        total +
        ' matching → ' +
        plan.counts.matched +
        ' of ' +
        total +
        ' after edits · ' +
        plan.unresolved.length +
        ' unresolved'
      score.classList.toggle('ready', plan.unresolved.length === 0)
      error.textContent = ''
      download.disabled = plan.changes.length === 0
    } catch (e) {
      plan = null
      score.textContent = 'Preview paused · Check your edits'
      score.classList.remove('ready')
      error.textContent = e.message
      download.disabled = true
    }
  }
  list.replaceChildren()
  for (const row of shown.rows) {
    if (row.status === 'matched') continue
    const section = node('section', 'fixRow'),
      input = node('input')
    input.type = 'text'
    input.placeholder = 'Keep current path'
    input.autocomplete = 'off'
    input.spellcheck = false
    input.maxLength = 240
    input.setAttribute('aria-label', 'Replacement for ' + row.path)
    input.oninput = recalc
    section.append(node('code', '', row.path), node('p', '', actionFor(row)))
    if (row.candidate) {
      const choose = node('button', 'pickFix', 'Use suggested path')
      choose.onclick = () => {
        input.value = row.candidate
        recalc()
        input.focus()
      }
      section.append(choose)
    }
    inputs.set(row.path, input)
    section.append(input)
    list.append(section)
  }
  $('#resetFixes').onclick = () => {
    for (const field of inputs.values()) field.value = ''
    recalc()
  }
  download.onclick = () => {
    if (!plan || !plan.changes.length) return
    saveFile('-plan.json', {
      format: 'template-lens/plan-v1',
      scope: 'Local suggestions only. Review field meaning in the source.',
      mode: report.mode,
      subject: report.subject,
      observedAt: report.observedAt,
      before: report.counts,
      after: plan.counts,
      changes: plan.changes,
      unresolved: plan.unresolved,
    })
  }
  recalc()
  open('fixes')
  $('#fixes').scrollTop = 0
}
$('#fixes').onclose = () => {
  $('#fixList').replaceChildren()
  $('#resetFixes').onclick = $('#planDownload').onclick = null
}
sel.onchange = () => {
  entry = catalog[sel.selectedIndex]
  start(mode === 'demo' ? 'demo' : 'live')
}
run.onclick = () => (mode === 'local' ? edit() : start(mode === 'saved' ? 'live' : mode))
fetch('/manifest.json')
  .then((r) => r.json())
  .then((d) => ($('#release').textContent = 'v' + d.version))
  .catch(() => {})
try {
  catalog = await (await fetch('/catalog.json')).json()
  addSources(catalog)
  sel.replaceChildren(...catalog.map((c) => new Option(c.name, c.id)))
  sel.disabled = false
  entry = catalog[0]
  start('live')
} catch {
  results.textContent = 'Could not load the template catalog.'
  const reload = node('button', 'btn subtle', 'Reload page')
  reload.onclick = () => location.reload()
  metrics.append(reload)
}

function viewRecord() {
  if (location.hash === '#build-record') open('record')
}
window.addEventListener('hashchange', viewRecord)
$('#record').addEventListener('close', () => {
  if (location.hash === '#build-record')
    history.replaceState(null, '', location.pathname + location.search)
})
viewRecord()
