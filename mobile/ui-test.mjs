import { preview } from 'vite'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const server = await preview({
  build: { outDir: '.cache/test-dist' },
  preview: { host: '127.0.0.1' }
})
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({
    viewport: { width: 360, height: 800 },
    isMobile: true,
    hasTouch: true
  })
  page.setDefaultTimeout(3500)
  const checkField = async (locator, fieldRing = false) => {
    const [outline, ring, radius] = await locator.evaluate(
      (el, fieldRing) => [
        getComputedStyle(el).outlineStyle,
        getComputedStyle(fieldRing ? el : el.parentElement).boxShadow,
        parseFloat(getComputedStyle(fieldRing ? el : el.parentElement).borderRadius)
      ],
      fieldRing
    )
    assert.equal(outline, 'none')
    assert.notEqual(ring, 'none')
    assert.ok(radius >= 10)
  }
  const tap = async (name) => {
    const action = page.getByRole('button', { name, exact: true })
    if (name === 'Add manually') await page.locator('header .add').click()
    if (['Finished', 'Imported'].includes(name)) {
      const filters = page.locator('.library-toolbar button').first()
      if ((await filters.getAttribute('aria-expanded')) === 'false') await filters.click()
    }
    await action.tap()
  }
  const snap = async (name) => {
    await page.screenshot({ path: 'dist/' + name + '.png' })
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      name + ' horizontal overflow'
    )
  }
  await page.goto(server.resolvedUrls.local[0])
  await page.locator('.hero').waitFor()
  await tap('Library')
  await tap('Finished')
  await snap('filter')
  const input = page.getByPlaceholder('Search by title or author')
  await input.tap()
  await input.fill('North')
  await checkField(input)
  await snap('search')
  await tap('Clear')
  assert.equal(await input.inputValue(), '')
  assert.ok(await input.evaluate((el) => el === document.activeElement))
  await tap('Reset filters')
  assert.equal(await page.locator('.item').count(), 3)
  await input.focus()
  await page.keyboard.press('Tab')
  assert.equal(
    await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle),
    'solid'
  )
  await tap('Add manually')
  await page.locator('dialog select').focus()
  await checkField(page.locator('dialog select'), true)
  await snap('manual')
  await tap('Close')
  for (const name of ['Library', 'Add', 'Search Open Library']) await tap(name)
  await page.getByLabel('Catalogue search').tap()
  await checkField(page.getByLabel('Catalogue search'))
  await snap('catalog')
  await page.route('https://openlibrary.org/**', async (route) => {
    const old = new URL(route.request().url()).searchParams.get('q') === 'first'
    if (old) await new Promise((resolve) => setTimeout(resolve, 250))
    await route.fulfill({
      json: { docs: [{ key: 'a', title: old ? 'Old title' : 'Correct title' }] }
    })
  })
  const lookup = page.getByLabel('Catalogue search')
  await lookup.fill('first')
  await lookup.press('Enter')
  await lookup.fill('second')
  await lookup.press('Enter')
  await page.getByText('Correct title').waitFor()
  await page.waitForTimeout(300)
  assert.equal(await page.locator('.catalogue-result strong').textContent(), 'Correct title')
  await tap('Journal')
  assert.equal(await page.getByLabel('Search journal').count(), 0)
  assert.equal(await page.getByText('Export .md').count(), 0)
  assert.equal(await page.locator('header .add').count(), 0)
  await snap('journal')
  await page.setViewportSize({ width: 320, height: 640 })
  await tap('Library')
  await snap('small')
  await page.setViewportSize({ width: 360, height: 464 })
  await input.fill('North')
  await snap('keyboard')
  const result = await page.locator('.item').first().boundingBox()
  const dock = await page.locator('.dock').boundingBox()
  assert.ok(result.y + result.height < dock.y, 'keyboard hides the first match')
  await tap('Clear')
  await page.setViewportSize({ width: 740, height: 360 })
  await snap('landscape')
  console.log('PASS rounded focus, clear, reset, tab focus, search ordering and viewport checks')
} finally {
  await browser.close()
  server.httpServer.close()
}
