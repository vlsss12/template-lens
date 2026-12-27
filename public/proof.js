import { releaseTemplate } from './devhub.js'

const get = (id) => document.getElementById(id)
const input = get('proofInput'),
  file = get('proofFile'),
  source = get('expectedSource'),
  output = get('proofResult'),
  submit = get('proofSubmit')
const sources = new Map()
let worker,
  timer,
  revision = 0
export function addSources(catalog) {
  for (const c of [
    ...catalog,
    {
      id: 'release',
      name: releaseTemplate.name,
      url: releaseTemplate.url,
      fields: releaseTemplate.paths.map((path) => ({ path })),
    },
  ]) {
    sources.set(c.id, { url: c.url, paths: c.fields.map((f) => f.path) })
    source.add(new Option(c.name, c.id))
  }
}
export function useComparison(fields) {
  source.querySelector('[value="local"]')?.remove()
  sources.delete('local')
  if (fields) {
    sources.set('local', { paths: fields.map((f) => f.path) })
    source.add(new Option('My template · paths only', 'local'))
  }
}
function stop() {
  revision++
  clearTimeout(timer)
  worker?.terminate()
  worker = undefined
  submit.disabled = false
  output.textContent = ''
  output.removeAttribute('data-state')
}
function showTemplateReference() {
  const note = get('proofTemplateReference')
  note.hidden = source.value !== 'release'
  note.textContent = note.hidden
    ? ''
    : 'Dev Hub template ID: ' + releaseTemplate.id +
      '. Reference only; a signature, endpoint and path match does not establish template ID binding.'
}
function reset() {
  stop()
  input.value = file.value = source.value = ''
  showTemplateReference()
}
function show(status, text) {
  output.dataset.state = status
  output.textContent = text
}
function done(result) {
  stop()
  const labels = {
    malformed: 'Unsupported JSON. Use one original Primus attestation with a single signature.',
    mismatch: 'Signature mismatch. The SDK could not confirm the production signer.',
    rejected: 'The Primus SDK rejected this input. No signature was confirmed.',
    unavailable: 'The SDK could not run. Reload the page and retry.',
  }
  if (result.status !== 'signed')
    return show(result.status, labels[result.status] || labels.unavailable)
  const text = 'Signature matches the SDK production signer.'
  if (!source.value) return show('signed', text + ' Source and field paths were not checked.')
  if (source.value === 'local')
    return show(
      result.paths ? 'signed' : 'different',
      text +
        ' Resolver paths ' +
        (result.paths ? 'match' : 'differ') +
        '. Source URL was not checked.',
    )
  show(
    result.endpoint && result.paths ? 'signed' : 'different',
    text +
      '\nGET endpoint ' +
      (result.endpoint ? 'matches' : 'differs') +
      ' · Resolver paths ' +
      (result.paths ? 'match' : 'differ') +
      '.',
  )
}
get('proof').addEventListener('close', reset)
get('proofClear').onclick = reset
input.oninput = stop
source.onchange = () => {
  stop()
  showTemplateReference()
}
get('proofBrowse').onclick = () => {
  file.value = ''
  file.click()
}
file.onchange = async () => {
  const item = file.files[0]
  if (!item) return
  stop()
  const current = revision
  input.value = ''
  try {
    if (item.size > 600000) throw Error()
    const body = await item.text()
    if (current !== revision) return
    if (body.length > 150000) throw Error()
    input.value = body
  } catch {
    if (current === revision)
      show('malformed', 'Choose a readable file of up to 150,000 characters.')
  }
  file.value = ''
}
get('proofForm').onsubmit = (e) => {
  e.preventDefault()
  stop()
  if (input.value.length > 150000) return show('malformed', 'Use up to 150,000 characters.')
  const current = revision
  const finish = (result) => {
    if (current === revision) done(result)
  }
  show('reading', 'Checking locally with Primus…')
  submit.disabled = true
  try {
    worker = new Worker('/assets/primus-worker.js')
    worker.onmessage = (e) => finish(e.data)
    worker.onerror = () => finish({ status: 'unavailable' })
    timer = setTimeout(() => finish({ status: 'unavailable' }), 12000)
    worker.postMessage({ raw: input.value, expected: sources.get(source.value) })
  } catch {
    finish({ status: 'unavailable' })
  }
}
