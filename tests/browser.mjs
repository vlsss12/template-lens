// Isolated UI regression against the local build. No persistent profile or external interactions.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'
const catalog = JSON.parse(await readFile('public/catalog.json', 'utf8'))
await mkdir('artifacts', { recursive: true })
const browser = await chromium.launch({ headless: true })
try {
  for (const [name, width, height] of [
    ['desktop', 1440, 1040],
    ['mobile', 390, 844],
    ['tablet', 920, 1000],
    ['small', 320, 720],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
    const errors = []
    const transmitted = []
    page.on('request', (r) => {
      const u = new URL(r.url())
      if (u.protocol === 'blob:') return
      if (
        r.method() !== 'GET' ||
        u.origin !== 'http://127.0.0.1:4173' ||
        (u.search && !/^\?source=(trace|base|sentinel|quote)$/.test(u.search))
      )
        transmitted.push(r.method())
    })
    page.on('pageerror', (err) => errors.push(err.message))
    page.setDefaultTimeout(5500)
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      if (url.origin !== 'http://127.0.0.1:4173') return route.abort()
      if (url.pathname === '/api/sample') {
        const item = catalog.find((c) => c.id === url.searchParams.get('source'))
        return route.fulfill({
          json: { source: item.id, readAt: item.observed, data: item.sample },
        })
      }
      return route.continue()
    })
    await page.goto('http://127.0.0.1:4173/')
    await page.locator('.row').first().waitFor()
    await page.locator('#releaseCheckStatus[data-state=matched]').waitFor()
    assert.equal(await page.locator('#releaseFields div').count(), 5)
    assert.match(await page.locator('#releaseCheckStatus').innerText(), /5\/5 required fields match/)
    assert.match(await page.locator('#releasePublicId').innerText(), /00f96562-e936-461e-9c2f-443bd35e4941/)
    assert.match(await page.locator('.releaseBottom').innerText(), /not an attestation/)
    await page.route('**/manifest.json', r => r.fulfill({ status: 502, body: '{}' }))
    await page.click('#releaseRefresh')
    await page.locator('#releaseCheckStatus[data-state=unavailable]').waitFor()
    assert.match(await page.locator('#releaseChecked').innerText(), /No current field result/)
    await page.unroute('**/manifest.json')
    await page.click('#releaseRefresh')
    await page.locator('#releaseCheckStatus[data-state=matched]').waitFor()
    await page.evaluate(() => document.fonts.ready)
    async function fit() {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      assert(overflow <= 1, name + ' overflows ' + overflow)
    }
    await page.screenshot({ path: 'artifacts/' + name + '.png', fullPage: true })
    await fit()
    for (const item of catalog) {
      await page.selectOption('#source', item.id)
      await page.waitForFunction(
        (n) => document.querySelectorAll('.row.matched').length === n,
        item.fields.length,
      )
      await page.click('[data-mode=demo]')
      for (const k of ['moved', 'changed', 'missing'])
        assert.equal(await page.locator('.row.' + k).count(), 1, item.id + ': ' + k)
      await fit()
      if (item.id === 'trace')
        await page.screenshot({ path: 'artifacts/' + name + '-demo.png', fullPage: true })
      await page.click('[data-mode=live]')
    }
    await page.click('[data-mode=local]')
    await page.fill('#incoming', '{')
    await page.click('#jsonForm [type=submit]')
    assert((await page.locator('#issue').innerText()).includes('valid JSON'))
    await page.click('#reset')
    await page.fill(
      '#incoming',
      JSON.stringify({ account: { limit: 'test-value-only' }, subscription: { plan: 'Tribe' } }),
    )
    await page.click('#jsonForm [type=submit]')
    assert.equal(await page.locator('.row').count(), 3)
    const dl = page.waitForEvent('download')
    await page.click('#export')
    const report = await readFile(await (await dl).path(), 'utf8')
    assert(!report.includes('test-value-only') && !report.includes('Tribe'))
    await page.click('#repair')
    assert(await page.locator('#planDownload').isDisabled())
    await page.click('.pickFix')
    assert.match(await page.locator('#comparison').innerText(), /1 of 3 after edits/)
    const planPromise = page.waitForEvent('download')
    await page.click('#planDownload')
    const plan = JSON.parse(await readFile(await (await planPromise).path(), 'utf8'))
    assert.equal(plan.changes[0].to, '$.subscription.plan')
    assert(!JSON.stringify(plan).includes('Tribe'))
    await page.fill('#fixList input:first-of-type >> nth=0', '$.bad')
    assert(await page.locator('#planDownload').isDisabled())
    await page.keyboard.press('Escape')
    const reportMD = page.waitForEvent('download')
    await page.click('#issueDownload')
    const md = await readFile(await (await reportMD).path(), 'utf8')
    assert(
      !md.includes('test-value-only') && !md.includes('Tribe') && md.includes('$.account.plan'),
    )
    await page.click('[data-mode=local]')
    await page.click('#mappingMode')
    await page.click('#clearInputs')
    for (const [id, path] of [
      ['baseline', 'public/release-mapping.json'],
      ['incoming', 'public/manifest.json'],
    ]) {
      const chooser = page.waitForEvent('filechooser')
      await page.click('[data-file=' + id + ']')
      await (await chooser).setFiles(path)
      await page.waitForFunction((id) => !!document.getElementById(id).value, id)
    }
    await page.click('#jsonForm [type=submit]')
    assert.equal(await page.locator('.row.matched').count(), 5)
    assert(await page.locator('#repair').isHidden())
    await page.click('#openProof')
    assert.equal(await page.locator('#expectedSource option[value=local]').count(), 1)
    await page.selectOption('#expectedSource', 'release')
    assert(await page.locator('#proofTemplateReference').isVisible())
    assert.match(await page.locator('#proofTemplateReference').innerText(), /00f96562-e936-461e-9c2f-443bd35e4941/)
    assert.match(await page.locator('#proofTemplateReference').innerText(), /does not establish template ID binding/)
    await page.selectOption('#expectedSource', 'local')
    assert(await page.locator('#proofTemplateReference').isHidden())
    await page.selectOption('#expectedSource', 'release')
    await page.fill('#proofInput', '{}')
    await page.click('#proofSubmit')
    await page.waitForFunction(
      () => document.querySelector('#proofResult').dataset.state !== 'reading',
    )
    assert.equal(await page.locator('#proofResult').getAttribute('data-state'), 'malformed')
    const fake = {
      recipient: '0x' + '1'.repeat(40),
      request: { url: 'https://example.org/test', method: 'GET', body: '', header: '' },
      data: '{}',
      timestamp: 1700000000000,
      additionParams: '',
      attConditions: '',
      reponseResolve: [{ keyName: 'field', parseType: 'json', parsePath: '$.field' }],
      signatures: ['0x' + '1'.repeat(128) + '1b'],
      attestors: [],
    }
    await page.fill('#proofInput', JSON.stringify(fake))
    await page.click('#proofSubmit')
    await page.waitForFunction(
      () => document.querySelector('#proofResult').dataset.state !== 'reading',
    )
    assert.equal(await page.locator('#proofResult').getAttribute('data-state'), 'rejected')
    fake.signatures = ['0x' + '1'.padStart(64, '0').repeat(2) + '1b']
    await page.fill('#proofInput', JSON.stringify(fake))
    await page.click('#proofSubmit')
    await page.waitForFunction(
      () => document.querySelector('#proofResult').dataset.state !== 'reading',
    )
    assert.equal(await page.locator('#proofResult').getAttribute('data-state'), 'mismatch')
    assert(await page.locator('#proof').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !document.getElementById('proofInput').value)
    console.log(name, 'file import, team report, repair plan and SDK negative checks passed')
    await page.click('nav [data-open=record]')
    assert(await page.locator('#record').isVisible())
    await page.keyboard.press('Escape')
    await page.route('**/api/sample*', (r) => r.fulfill({ status: 502, body: '{}' }))
    await page.click('[data-mode=live]')
    await page.click('#notice button')
    assert((await page.locator('#notice').innerText()).includes('Saved sample only'))
    await page.goto('http://127.0.0.1:4173/#build-record')
    await page.locator('#record[open]').waitFor()
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !location.hash)
    assert.deepEqual(errors, [])
    assert.deepEqual(transmitted, [])
    console.log(
      name,
      'fit, four mappings, drift, dialogs, JSON errors, redacted download and failure recovery OK',
    )
    await page.close()
  }
} finally {
  await browser.close()
}
