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
    console.log(
      name,
      'fit, four mappings, drift, dialogs, JSON errors, redacted download and failure recovery OK',
    )
    await page.close()
  }
} finally {
  await browser.close()
}
