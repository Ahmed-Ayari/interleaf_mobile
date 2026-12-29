import { makeEpub } from '../tests/helpers/epub.ts'
import { preview } from 'vite'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const server = await preview({ build: {outDir: '.cache/test-dist'}, preview: { host: '127.0.0.1' } })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true
  })
  page.setDefaultTimeout(5000)
  await page.goto(server.resolvedUrls.local[0])
  await page.locator('.hero').waitFor()
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.locator('html[data-mode=dark][data-accent=Black]').waitFor()
  assert.equal(
    await page.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor),
    'rgb(0, 0, 0)'
  )
  await page.screenshot({ path: 'dist/black-home.png' })
  const prose =
    'The morning ferry was already halfway across the bay when the clouds lifted. Along the eastern shore, rows of white houses caught the first light. '
  await page.locator('input[accept*="epub"]').setInputFiles({
    name: 'bay.epub',
    mimeType: 'application/epub+zip',
    buffer: Buffer.from(
      makeEpub({ title: 'The morning ferry', chapters: ['<p>' + prose.repeat(50) + '</p>'] })
    )
  })
  await page.waitForFunction(() => document.querySelector('footer')?.innerText.includes('%'))
  await page.getByLabel('Night mode').click()
  await page.locator('article').evaluate((el) => el.setAttribute('data-immersive', 'true'))
  await page.waitForTimeout(500)
  const frame = page.frames().find((f) => f.url().startsWith('blob:'))
  const measure = () =>
    frame.evaluate(() => {
      const r = document.createRange()
      r.selectNodeContents(document.querySelector('p'))
      return {
        lines: [...r.getClientRects()].filter((x) => x.left >= 0 && x.left < 195).length,
        height: innerHeight,
        background: getComputedStyle(document.body).backgroundColor
      }
    })
  const before = await measure()
  await page.touchscreen.tap(190, 405)
  await page.locator('article.quiet').waitFor()
  await page.waitForTimeout(300)
  const after = await measure()
  console.log('Reader before and after hiding controls', before, after)
  await page.screenshot({ path: 'dist/reader-space.png' })
  assert.deepEqual(before, after)
  assert.equal(after.background, 'rgb(0, 0, 0)')
  assert.ok(after.height >= 800 && after.lines >= 24)
  await page.touchscreen.tap(190, 405)
  await page.locator('article:not(.quiet)').waitFor()
  const position = await page.locator('footer output').innerText()
  await page.getByLabel('Next page').click()
  await page.waitForFunction(
    (initial) => document.querySelector('footer output')?.innerText !== initial,
    position
  )
  await page.setViewportSize({ width: 844, height: 390 })
  await page.waitForFunction(
    () =>
      document.querySelector('.pages').clientHeight > 340 &&
      document.querySelector('.pages').clientHeight < 390
  )
  await page.getByRole('button', { name: 'Reading style' }).click()
  await page.getByText('Done', { exact: true }).click()
  await page.getByLabel('Back to library').click()
  await page.locator('.hero').waitFor()
} finally {
  await browser.close()
  server.httpServer.close()
}
