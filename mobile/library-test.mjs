import { preview } from 'vite'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
assert(!existsSync('dist/samples'))
const server = await preview({ preview: { host: '127.0.0.1' } })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 360, height: 800 } })
  page.setDefaultTimeout(5000)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await page.goto(server.resolvedUrls.local[0])
  await click('Library')
  await page.getByText('Add a book to get started.').waitFor()
  assert.equal(await page.locator('.item').count(), 0)
  await page.locator('input[accept*="epub"]').setInputFiles('.cache/test-dist/samples/0.epub')
  await page.locator('footer').waitFor()
  await click('Back to library')
  await page.evaluate(async () => {
    const req = indexedDB.open('interleaf')
    await new Promise((resolve) => {
      req.onsuccess = () => {
        const tx = req.result.transaction('books', 'readwrite')
        tx.objectStore('books').put(
          { id: '0', title: 'North of June', author: 'Interleaf', time: 1 },
          '0'
        )
        tx.oncomplete = () => resolve()
      }
    })
  })
  await page.reload()

  await click('Library')
  const tile = page.locator('.item button > strong').getByText('North of June')
  await tile.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  let box = await page.locator('.item .cover').boundingBox()
  const touch = await page.context().newCDPSession(page)
  const send = (type, dy = 0) =>
    touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints:
        type === 'touchEnd' ? [] : [{ x: box.x + box.width / 2, y: box.y + box.height / 2 + dy }]
    })
  await send('touchStart')
  await send('touchMove', -40)
  await page.waitForTimeout(600)
  await send('touchEnd')
  assert.equal(await page.locator('dialog').count(), 0)
  await tile.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  box = await page.locator('.item .cover').boundingBox()
  await page.waitForTimeout(250)
  await send('touchStart')
  await page.waitForTimeout(720)
  await send('touchEnd')
  await page.locator('.quick-actions').waitFor()
  await page.screenshot({ path: '.cache/quick.png' })
  assert(
    await page
      .locator('.quick-actions')
      .evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth &&
          el.offsetHeight < 310 &&
          el.children.length === 5 &&
          el.getBoundingClientRect().right <= innerWidth
      )
  )
  await click('Add to favorites')
  await page.locator('.mark[aria-pressed=true]').waitFor()
  await tile.click({ button: 'right' })
  await click('Remove from favorites')
  await page.locator('.mark[aria-pressed=false]').waitFor()
  await page.getByRole('button', { name: 'Quick actions · North of June' }).click()
  await click('Mark as read')
  await page.getByText('100% · Finished', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Quick actions · North of June' }).click()
  await click('Mark unread')
  assert.equal(await page.getByText('100% · Finished', { exact: true }).count(), 0)

  await tile.click({ button: 'right' })
  await page.mouse.click(3, 3)
  await page.locator('.quick-actions').waitFor({ state: 'detached' })
  await tile.click({ button: 'right' })
  page.once('dialog', (d) => d.dismiss())
  await click('Delete')
  await tile.click({ button: 'right' })
  await click('Edit book')
  await page.getByLabel('Title', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await click('Back')
  await tile.click({ button: 'right' })
  await click('Book details')
  await click('Write review')
  await page.getByLabel('Writing').fill('The opening scene stayed with me.')
  await click('Save review')
  await page.locator('.formatted').waitFor()
  for (const [width, height, colorScheme] of [
    [360, 800, 'light'],
    [320, 640, 'dark'],
    [1080, 720, 'dark']
  ]) {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ colorScheme })
    await page.waitForSelector('html[data-mode=' + colorScheme + ']')
    await page.screenshot({ path: '.cache/book-' + width + '.png', fullPage: true })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  page.once('dialog', (d) => d.dismiss())
  await click('Delete book')
  await page.locator('.formatted').waitFor()
  page.once('dialog', (d) => d.accept())
  await click('Delete book')
  await page.getByText('Add a book to get started.').waitFor()
  await page.reload()
  await page.getByText('Add a book to get started.').waitFor()
  assert.equal(await page.locator('.item').count(), 0)
  console.log(
    'PASS long press, scroll cancellation, favorites, empty install, legacy samples, real import, adaptive details, cancel and delete after restart'
  )
} finally {
  await browser.close()
  server.httpServer.close()
}
