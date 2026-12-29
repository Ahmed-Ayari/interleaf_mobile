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
  const tap = (name) => page.getByRole('button', { name, exact: true }).tap()
  await page.goto(server.resolvedUrls.local[0])
  for (const colorScheme of ['dark', 'light']) {
    await page.emulateMedia({ colorScheme })
    await page.locator('html[data-mode=' + colorScheme + '] h1 .brand-leaf').waitFor()
    const fill = await page.locator('h1 .brand-leaf').evaluate((el) => getComputedStyle(el).fill)
    const [r, g, b] = fill.match(/\d+/g).map(Number)
    assert.ok(g > r && g > b, 'Green leaf in ' + colorScheme)
  }
  const open = async () => {
    await page.locator('.hero').tap()
    await page.waitForFunction(() => document.querySelector('footer')?.innerText.includes('%'))
  }
  const read = async () =>
    page.evaluate(() => {
      const doc = document.querySelector('foliate-view').renderer.getContents()[0].doc
      return [document.querySelector('article'), doc.documentElement, doc.body].map(
        (el) => el.ownerDocument.defaultView.getComputedStyle(el).backgroundColor
      )
    })
  const check = async (color) => {
    await page.waitForTimeout(200)
    const colors = await read()
    console.log(colors)
    assert.deepEqual(colors, [color, color, color])
  }
  await open()
  for (const [name, color] of [
    ['White', 'rgb(255, 255, 255)'],
    ['Ivory', 'rgb(255, 243, 215)'],
    ['Sepia', 'rgb(243, 226, 193)'],
    ['Ivory', 'rgb(255, 243, 215)']
  ]) {
    await tap('Reading style')
    await page.locator('dialog select').first().selectOption(name)
    await tap('Done')
    await check(color)
  }
  await tap('Night mode')
  await check('rgb(0, 0, 0)')
  await tap('Night mode')
  await check('rgb(255, 243, 215)')
  await tap('Next page')
  await page.waitForTimeout(750)
  await check('rgb(255, 243, 215)')
  await page.reload()
  await open()
  await check('rgb(255, 243, 215)')
  console.log('PASS paper changes, night mode, page turn and reopen')
} finally {
  await browser.close()
  server.httpServer.close()
}
