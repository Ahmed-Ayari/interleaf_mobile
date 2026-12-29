import { makeEpub } from '../tests/helpers/epub.ts'
import { preview } from 'vite'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const server = await preview({ build: {outDir: '.cache/test-dist'}, preview: { host: '127.0.0.1' } })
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
  await p
    .locator('input[accept*="epub"]')
    .setInputFiles({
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
} finally {
  await browser.close()
  server.httpServer.close()
}
