import { preview } from 'vite'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const server = await preview({
  build: { outDir: '.cache/test-dist' },
  preview: { host: '127.0.0.1' }
})
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({
    viewport: { width: 320, height: 740 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce'
  })
  page.setDefaultTimeout(5000)
  await page.goto(server.resolvedUrls.local[0])
  await page.locator('.hero').waitFor()
  await page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'))
  const failures = []
  async function check(screen) {
    const errors = await page.evaluate(async () => {
      const { violations } = await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
      })
      return violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary])
    })
    if (errors.length) failures.push({ screen, errors })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), screen)
  }
  const tap = async (name) => {
    const action = page.getByRole('button', { name, exact: true })
    if (name === 'Add manually') await page.locator('header .add').click()
    if (name === 'Backup') await page.locator('.library-toolbar button').last().click()
    await action.tap()
  }
  await check('home')
  await tap('Library')
  for (const name of ['Backup', 'Add manually']) {
    await tap(name)
    await check(name)
    await tap('Close')
  }
  await tap('Home')
  await page.locator('.hero').tap()
  await page.waitForFunction(() => document.querySelector('footer')?.innerText.includes('%'))
  await check('reader')
  for (const [name, close] of [
    ['Contents and search', 'Close contents'],
    ['Reading style', 'Done'],
    ['Save page', 'Cancel']
  ]) {
    await tap(name)
    await check(name)
    await tap(close)
  }
  await tap('Back to library')
  await page.getByText('Today’s reading').tap()
  await tap('Reading report')
  await check('calendar')
  await tap('Close')
  assert.equal(await page.locator('.dock button').count(), 3)
  for (const name of ['Library', 'Add', 'Search Open Library']) await tap(name)
  await check('Open Library')
  for (const name of ['Journal', 'Library', 'Settings']) {
    await tap(name)
    await check(name)
  }
  await tap('Dark theme')
  await check('dark')
  await page.locator('summary').filter({ hasText: 'Home screen' }).click()
  await page.locator('.choice-row').last().click()
  await check('Home collection')
  await page.touchscreen.tap(8, 8)
  await page.locator('dialog').waitFor({ state: 'detached' })
  await page.locator('header button').first().click()
  await tap('Library')
  await tap('Filters')
  await check('Dark filters')
  await page.locator('.choice-row').last().click()
  await check('Sort options')
  await tap('Title')
  await page.locator('.item button').first().click()
  await tap('Book actions')
  await tap('Edit book')
  await check('Dark editor')
  await tap('Close')
  await tap('New note')
  await check('Dark note')
  await tap('Close')
  await tap('Back')
  await tap('Settings')
  await page.locator('.choice-row').first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'العربية' }).click()
  await check('Arabic')
  await page.setViewportSize({ width: 800, height: 1024 })
  await check('tablet')
  if (failures.length) console.log(JSON.stringify(failures))
  assert.equal(failures.length, 0)
  await page.evaluate(async () => {
    const req = indexedDB.open('interleaf')
    const db = await new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const tx = db.transaction('books', 'readwrite')
    for (let i = 0; i < 3000; i++) {
      const id = 'manual-' + crypto.randomUUID()
      tx.objectStore('books').put(
        {
          id,
          manual: true,
          title: 'Synthetic ' + i,
          author: 'Writer ' + (i % 40),
          marked: i % 3 === 0,
          time: i
        },
        id
      )
    }
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  })
  await page.locator('.choice-row').first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'English' }).click()
  await page.reload()
  await page.locator('.hero').waitFor()
  const start = Date.now()
  await tap('Library')
  await page.locator('.item').first().waitFor()
  const elapsed = Date.now() - start
  assert.equal(await page.locator('.item').count(), 48)
  await page.getByText(/Show more books/).tap()
  assert.equal(await page.locator('.item').count(), 96)
  await page.getByLabel('Search library').fill('Synthetic 2999')
  await page.locator('.item').waitFor()
  assert.equal(await page.locator('.item').count(), 1)
  console.log(
    'PASS 3000 synthetic books, Library tap to first book ' +
      elapsed +
      ' ms, paging and full-library filtering'
  )
  console.log('PASS automated accessibility and overflow checks')
} finally {
  await browser.close()
  server.httpServer.close()
}
