import { readManifest } from './manifest-check.js'
import { releaseTemplate } from './devhub.js'

const el = (id) => document.getElementById(id)
const text = (tag, content, cls) => {
  const n = document.createElement(tag)
  n.textContent = content
  if (cls) n.className = cls
  return n
}
export function mountManifestView({ copy } = {}) {
  const area = el('releaseFields'), status = el('releaseCheckStatus'), checked = el('releaseChecked'),
    button = el('releaseRefresh')
  el('releasePublicId').textContent = releaseTemplate.id
  el('releaseCopyId').onclick = () => copy?.(releaseTemplate.id)
  let generation = 0, controller
  async function refresh() {
    const revision = ++generation
    controller?.abort()
    const current = new AbortController()
    controller = current
    const timeout = setTimeout(() => current.abort(), 8000)
    button.disabled = true
    status.dataset.state = 'loading'
    status.textContent = 'Reading current manifest…'
    checked.textContent = 'No current result yet'
    area.replaceChildren()
    try {
      const result = await readManifest({ signal: current.signal })
      if (revision !== generation) return
      status.dataset.state = result.matched === result.total ? 'matched' : 'review'
      status.textContent = `${result.matched}/${result.total} required fields match`
      checked.textContent = `Read ${new Date(result.readAt).toISOString().replace('T', ' ').slice(0, 19)} UTC`
      for (const row of result.rows) {
        const dt = text('dt', row.path)
        const description = text('dd', row.status === 'matched' ? row.value :
          row.status === 'missing' ? 'Missing field' : 'Expected a non-empty string')
        description.dataset.state = row.status
        const item = document.createElement('div')
        item.append(dt, description)
        area.append(item)
      }
    } catch {
      if (revision !== generation) return
      status.dataset.state = 'unavailable'
      status.textContent = 'Manifest unavailable'
      checked.textContent = 'No current field result'
      area.replaceChildren(text('p', 'The latest response could not be read or validated. Recheck to try again.', 'releaseUnavailable'))
    } finally {
      clearTimeout(timeout)
      if (revision === generation) button.disabled = false
    }
  }
  button.onclick = refresh
  refresh()
}
