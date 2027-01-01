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
  const wide = { width: 1204, height: 753 }
  const p = await browser.newPage({ viewport: wide, isMobile: true, hasTouch: true })
  p.setDefaultTimeout(5000)
  const tap = (name) => p.getByRole('button', { name, exact: true }).click()
  await p.goto(server.resolvedUrls.local[0])
  await p.locator('.hero').waitFor()
  await p.screenshot({ path: 'dist/tablet-home.png' })
  assert.ok((await p.locator('main').boundingBox()).width >= 1180)
  assert.ok(
    (await p.locator('.activity').boundingBox()).x > (await p.locator('.hero').boundingBox()).width
  )
  const prose =
    'Early in the morning the ferry crossed the bay. On the distant shore, the houses still lay in shadow. '
  await p.locator('input[accept*="epub"]').setInputFiles({
    name: 'wide.epub',
    mimeType: 'application/epub+zip',
    buffer: Buffer.from(
      makeEpub({ title: 'Across the bay', chapters: ['<p>' + prose.repeat(180) + '</p>'] })
    )
  })
  await p.waitForFunction(() => document.querySelector('footer')?.innerText.includes('%'))
  const columns = async (n) => {
    await p.waitForTimeout(450)
    const frame = p.frames().find((f) => f.url().startsWith('blob:'))
    const width = await frame.evaluate(() =>
      parseFloat(getComputedStyle(document.documentElement).columnWidth)
    )
    console.log('column width', width, 'expected pages', n)
    const ratio = width / p.viewportSize().width
    assert.ok(n === 2 ? ratio > 0.32 && ratio < 0.5 : ratio > 0.65)
  }
  await columns(2)
  await p.screenshot({ path: 'dist/tablet-reader.png' })
  const layout = async (name) => {
    await tap('Reading style')
    await tap(name)
    await tap('Done')
  }
  await layout('One page')
  await columns(1)
  await layout('Two pages')
  await columns(2)
  await tap('Next page')
  await p.waitForTimeout(600)
  await p.setViewportSize({ width: 753, height: 1204 })
  await columns(1)
  await p.setViewportSize(wide)
  await columns(2)
  await tap('Back to library')
  await p.locator('.hero').click()
  await columns(2)
  assert.equal(await p.evaluate(() => localStorage.getItem('pageLayout')), 'double')
  await layout('Vertical scroll')
  await p.waitForFunction(() => document.querySelector('foliate-view').renderer.scrolled)
  const start = () => p.evaluate(() => document.querySelector('foliate-view').renderer.start)
  const before = await start()
  await p.mouse.move(600, 350)
  await p.mouse.wheel(0, 360)
  await p.waitForFunction((x) => document.querySelector('foliate-view').renderer.start > x, before)
  await p.waitForTimeout(350)
  await tap('Scroll down')
  await p.waitForFunction((x) => document.querySelector('foliate-view').renderer.start > x, before)
  await p.waitForTimeout(500)
  const at = await start()
  await tap('Back to library')
  await p.locator('.hero').click()
  await p.getByLabel('Scroll down', { exact: true }).waitFor()
  await p.waitForTimeout(650)
  assert.ok(Math.abs((await start()) - at) < wide.height, 'Scroll position restored')
  await layout('Pages')
  await columns(2)
  await tap('Back to library')
  const history = () =>
    p.evaluate(() =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith('session/'))
        .map((k) => Number(localStorage.getItem(k)))
    )
  const saved = await history()
  assert(saved.length >= 2 && saved.every((v) => v > 0))
  await tap('Settings')
  await p.locator('summary').filter({hasText:'Privacy'}).click()
  await p.getByRole('switch', { name: 'Track reading time' }).click()
  await p.locator('header button').first().click()
  await p.locator('.hero').click()
  await columns(2)
  await tap('Back to library')
  assert.deepEqual(await history(), saved)
  console.log('PASS scrolling, session history and tracking opt-out')
} finally {
  await browser.close()
  server.httpServer.close()
}
