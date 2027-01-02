import { makeEpub } from '../tests/helpers/epub.ts'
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
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true
  })
  page.setDefaultTimeout(4500)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.stack) && console.error(e.stack))
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text())
  })
  await page.goto(server.resolvedUrls.local[0])
  await page.locator('.hero').waitFor()
  await page.screenshot({ path: 'dist/home.png' })
  await page.locator('input[type=file]').setInputFiles('.cache/test-dist/samples/2.epub')
  const progress = page.locator('footer')
  await progress.waitFor()
  await page.waitForFunction(() => document.querySelector('footer')?.innerText === '31%')
  await page.screenshot({ path: 'dist/read.png' })
  const first = await progress.innerText()
  await page.getByLabel('Next page').click()
  await page.waitForFunction((x) => document.querySelector('footer').innerText !== x, first)
  await page.waitForFunction(() => document.querySelector('footer')?.innerText === '69%')
  const second = await progress.innerText()
  await page.reload()
  await page.locator('.hero').filter({ hasText: 'Low Tide' }).click()
  await page.waitForFunction((x) => document.querySelector('footer')?.innerText === x, second)
  await page
    .frames()
    .find((f) => f.url().startsWith('blob:'))
    .getByText('I kept a ledger', { exact: false })
    .waitFor()
  assert.notEqual(first, second)
  await page.getByLabel('Back to library').click()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await page.locator('.library-toolbar button').first().click()
  await page.getByText('Imported', { exact: true }).click()
  await page.locator('.item').waitFor()
  assert.equal(await page.locator('.item').count(), 1)
  await page.getByLabel('Save Low Tide').click()
  await page.reload()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await page.locator('.library-toolbar button').first().click()
  await page.getByText('Saved', { exact: true }).click()
  await page.locator('.item').waitFor()
  assert.equal(await page.locator('.item').count(), 1)
  await page.getByPlaceholder('Search by title or author').fill('missing')
  await page.getByText('No matching books.').waitFor()
  await page.getByLabel('Clear').click()
  await page.locator('.item').waitFor()
  await page.locator('input[type=file]').setInputFiles('.cache/test-dist/samples/2.epub')
  await progress.waitFor()
  await page.waitForFunction((x) => document.querySelector('footer')?.innerText === x, second)
  await page
    .frames()
    .find((f) => f.url().startsWith('blob:'))
    .getByText('I kept a ledger', { exact: false })
    .waitFor()
  await page.getByLabel('Back to library').click()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  const filters = page.locator('.library-toolbar button').first()
  if ((await filters.getAttribute('aria-expanded')) === 'false') await filters.click()
  await page.getByText('Imported', { exact: true }).click()
  assert.equal(await page.locator('.item').count(), 1)
  await page.locator('.item button').first().click()
  await page.getByLabel('4 stars').click()
  await page.locator('.detail .add').click()
  await page.waitForFunction(() => document.querySelector('footer')?.innerText === '69%')
  await page.getByLabel('Save page').click()
  await page.setViewportSize({ width: 390, height: 420 })
  await page.locator('textarea').fill('A note on the ledger')
  await page.getByText('Save to journal').click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForFunction(() => document.querySelector('footer')?.innerText === '69%')
  await page.getByLabel('Next page').click()
  await page.waitForFunction(() => document.querySelector('footer')?.innerText === '100%')
  await page.reload()
  await page.getByText('Journal', { exact: true }).click()
  await page.getByText('Low Tide · 69%').waitFor()
  await page.getByText('A note on the ledger').click()
  await page.waitForFunction(() => document.querySelector('footer')?.innerText === '69%')
  await page.getByLabel('Night mode').click()
  await page.locator('article.night').waitFor()
  await page.screenshot({ path: 'dist/night.png' })
  await page.getByLabel('Reading style').click()
  await page.getByText('Done').click()
  const chapter = page.frames().find((f) => f.url().startsWith('blob:'))
  await chapter
    .locator('p')
    .first()
    .evaluate((p) => {
      let r = document.createRange()
      r.selectNodeContents(p)
      getSelection().removeAllRanges()
      getSelection().addRange(r)
    })
  await page.getByLabel('Highlight yellow').click()
  await page.reload()
  await page.getByText('Journal', { exact: true }).click()
  await page.getByText(/I kept a ledger/).click()
  await page.waitForFunction(() => document.querySelector('footer')?.innerText === '69%')
  await page.reload()
  await page.getByText('Today’s reading').click()
  await page.locator('select').selectOption('20')
  for (const name of ['Library', 'Add', 'Search Open Library'])
    await page.getByRole('button', { name, exact: true }).click()
  await page.getByText('Explore Open Library').waitFor()
  await page.getByText('Home', { exact: true }).click()
  await page.locator('.hero').click()
  await page.waitForFunction(() => document.querySelector('footer')?.innerText === '69%')
  const aa = page.getByRole('button', { name: 'Reading style' })
  await aa.click()
  await page.screenshot({ path: 'dist/style.png' })
  await page.getByText('Done').click()
  await page.getByLabel('Previous page').dblclick({ delay: 35 })
  await page.waitForFunction(
    () =>
      !!document.documentElement.dataset.leaf ||
      Number(document.querySelector('.paper-edge')?.style.opacity) > 0
  )
  await page.waitForTimeout(180)
  await page.screenshot({ path: 'dist/turn.png' })
  await page.waitForFunction(() => document.querySelector('footer')?.innerText === '31%')
  await page.waitForFunction(() => !document.documentElement.dataset.leaf)
  await page.waitForTimeout(160)
  await aa.click()
  await page.getByText('Instant', { exact: true }).click()
  await page.getByText('Done').click()
  await page.reload()
  await page.locator('.hero').click()
  await page.waitForFunction(() => document.querySelector('footer')?.innerText === '31%')
  await aa.click()
  assert.equal(
    await page.getByText('Instant', { exact: true }).getAttribute('aria-pressed'),
    'true'
  )
  await page.getByText('Paper', { exact: true }).click()
  await page.getByText('Done').click()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByLabel('Next page').click()
  await page.waitForFunction(() => document.querySelector('footer')?.innerText === '69%')
  assert.equal(await page.locator('.paper-edge').evaluate((el) => Number(el.style.opacity)), 0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.waitForFunction(() => !document.documentElement.dataset.leaf)
  await page.waitForTimeout(160)
  await page.getByLabel('Next page').click()
  await page.waitForFunction(
    () =>
      !!document.documentElement.dataset.leaf ||
      Number(document.querySelector('.paper-edge')?.style.opacity) > 0
  )
  await page.getByLabel('Back to library').click()
  await page.waitForTimeout(550)
  await page.locator('input[type=file]').setInputFiles({
    name: 'long.epub',
    mimeType: 'application/epub+zip',
    buffer: Buffer.from(makeEpub({ chapters: ['<p>One page at a time. </p>'.repeat(80)] }))
  })
  await page.waitForFunction(() => document.querySelector('footer')?.innerText.includes('%'))
  // Wait for the embedded chapter to be painted before dispatching touch input.
  const chapterFrame = page.frames().find((f) => f.url().startsWith('blob:'))
  await chapterFrame.locator('p').first().waitFor()
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  const original = await progress.innerText()
  const cdp = await page.context().newCDPSession(page)
  const swipe = async (from, to) => {
    for (let i = 0; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: i ? 'touchMove' : 'touchStart',
        touchPoints: [{ x: from + ((to - from) * i) / 8, y: 340 }]
      })
      await page.waitForTimeout(24)
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await swipe(320, 75)
  await page.waitForFunction((old) => document.querySelector('footer').innerText !== old, original)
  await page.waitForFunction(
    () =>
      !document.documentElement.dataset.leaf &&
      Number(document.querySelector('.paper-edge')?.style.opacity) === 0
  )
  await swipe(75, 320)
  await page.waitForFunction((old) => document.querySelector('footer').innerText === old, original)
  await aa.click()
  await page.getByText('Swift', { exact: true }).click()
  await page.getByText('Done').click()
  await page.getByLabel('Next page').click()
  await page.waitForFunction((old) => document.querySelector('footer').innerText !== old, original)
  const swift = await progress.innerText()
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 300, y: 330 }]
  })
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: 230, y: 330 }]
  })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  await page.waitForTimeout(400)
  assert.equal(await progress.innerText(), swift)
  await page.getByLabel('Previous page').click()
  await page.waitForFunction((old) => document.querySelector('footer').innerText === old, original)
  assert.deepEqual(errors, [])
  console.log('Import, page turn and resume passed', first, second)
} finally {
  await browser.close()
  server.httpServer.close()
}
