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
          el.offsetHeight < 380 &&
          el.children.length === 7 &&
          el.getBoundingClientRect().right <= innerWidth
      )
  )
  await click('Add to favorites')
  await page.locator('.mark[aria-pressed=true]').waitFor()
  await tile.click({ button: 'right' })
  await click('Remove from favorites')
  await page.locator('.mark[aria-pressed=false]').waitFor()
  await tile.click({ button: 'right' })
  await click('Mark as read')
  await page.getByText('100% · Finished', { exact: true }).waitFor()
  const hideCompleted = page.getByRole('switch', { name: 'Hide completed books' })
  await click('Filters')
  await hideCompleted.check()
  await click('Done')
  await click('Home')
  await click('Library')
  await page.reload()
  await click('Library')
  await click('Filters')
  assert(await hideCompleted.isChecked())
  await click('Done')
  assert.equal(await page.getByText('100% · Finished', { exact: true }).count(), 0)
  await click('Reset filters')
  await page.getByText('100% · Finished', { exact: true }).waitFor()
  await click('Filters')
  await hideCompleted.check()
  await click('Finished')
  await page.getByText('100% · Finished', { exact: true }).waitFor()
  await click('Filters')
  assert.equal(await hideCompleted.isChecked(), false)
  await page.getByRole('dialog').getByRole('button', { name: 'Reset filters' }).click()
  await tile.click()
  await page.locator('.book-stats > summary').click()
  await page
    .locator('.book-stats')
    .getByText(/Finished/)
    .waitFor()
  await click('Back')
  await tile.click({ button: 'right' })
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
  await click('Book actions')
  page.once('dialog', (d) => d.dismiss())
  await click('Delete book')
  await page.locator('.formatted').waitFor()
  page.once('dialog', (d) => d.accept())
  await click('Delete book')
  await page.getByText('Add a book to get started.').waitFor()
  await page.reload()
  await page.getByText('Add a book to get started.').waitFor()
  assert.equal(await page.locator('.item').count(), 0)
  await page.setViewportSize({ width: 360, height: 800 })
  await click('Library')
  for (const title of ['Field notes', 'Walking routes']) {
    await page.locator('header .add').click()
    await click('Add manually')
    await page.getByLabel('Title', { exact: true }).fill(title)
    await page.locator('.shelf-field button').click()
    await page.touchscreen.tap(6, 6)
    await page.locator('dialog dialog').waitFor({ state: 'detached' })
    let warned = false
    page.once('dialog', async (dialog) => {
      warned = dialog.message() === 'Discard changes?'
      await dialog.dismiss()
    })
    await page.touchscreen.tap(6, 6)
    assert(warned)
    assert.equal(await page.getByLabel('Title', { exact: true }).inputValue(), title)
    await click('Save book')
    await click('Back')
  }
  async function nameShelf(name, action = 'Create shelf') {
    await click(action)
    await page.getByLabel('Shelf name').fill(name)
    await page.getByRole('dialog').getByRole('button', { name: action }).click()
  }
  await click('Journal')
  await click('New note')
  await page.getByRole('button', { name: /Field notes/ }).click()
  assert(await page.getByRole('button', { name: 'Save entry' }).isDisabled())
  await page.getByLabel('Writing').fill('Check the trail')
  await page.getByLabel('Tags', { exact: true }).fill('outdoors, hiking')
  await click('Remove tag outdoors')
  assert.equal(await page.getByLabel('Tags', { exact: true }).inputValue(), 'hiking')
  await click('Save entry')
  await page.getByText('Check the trail').waitFor()
  await click('Library')
  await click('Shelves')
  await nameShelf('Travel')
  await click('Add books')
  await page.getByText('Add to Travel').waitFor()
  const move = page.getByRole('button', { name: 'Add selected books' })
  assert(await move.isDisabled())
  await click('Select all')
  await page.getByText('2 selected').waitFor()
  assert.equal(
    await page
      .locator('.item [aria-pressed=true] .cover')
      .first()
      .evaluate((el) => getComputedStyle(el).outlineStyle),
    'none'
  )
  assert.equal(await page.locator('.selection-check svg').count(), 2)
  await move.click()
  await click('Shelves')
  await click('Manage shelf · Travel')
  await click('Show on Home')
  await click('Manage shelf · Travel')
  await nameShelf('Trips', 'Rename shelf')
  await click('Home')
  await page.getByRole('heading', { name: 'Trips' }).waitFor()
  await page.reload()
  await page.getByRole('heading', { name: 'Trips' }).waitFor()
  await click('View all')
  await page.locator('.item').nth(1).waitFor()
  await click('Shelves')
  await nameShelf('Empty')
  await page.getByText('No matching books on this shelf.').waitFor()
  await click('Add books')
  await page.locator('.item button').first().click()
  await click('Add selected books')
  await page.locator('.item').first().waitFor()
  await page.evaluate(() => {
    localStorage.setItem('goal', '30')
    localStorage.setItem('seconds/2026-1-1', '300')
  })
  await click('Library actions')
  await click('Backup')
  const download = page.waitForEvent('download')
  await click('Create backup')
  const file = await (await download).path()
  const clean = await browser.newPage()
  clean.setDefaultTimeout(5000)
  clean.on('dialog', (d) => d.accept())
  await clean.goto(server.resolvedUrls.local[0])
  const tap = (name) => clean.getByRole('button', { name, exact: true }).click()
  await tap('Library')
  await tap('Library actions')
  await tap('Backup')
  await clean.getByLabel('Restore file').setInputFiles(file)
  await clean.getByText('Restored 2 books.').waitFor()
  await clean.getByLabel('Restore file').setInputFiles(file)
  await clean.getByText('All books already exist. Nothing changed.').waitFor()
  await clean.reload()
  await tap('Library')
  await tap('Shelves')
  assert.deepEqual(
    await clean.evaluate(() => [
      localStorage.getItem('goal'),
      localStorage.getItem('seconds/2026-1-1')
    ]),
    ['30', '300']
  )
  await clean.getByLabel('Manage shelf · Empty').waitFor()
  assert.deepEqual(await clean.locator('.shelf-list small').allTextContents(), ['1', '2'])
  await tap('Manage shelf · Trips')
  await tap('Merge shelves')
  await tap('Empty')
  await clean.getByLabel('Manage shelf · Trips').waitFor({ state: 'detached' })
  assert.equal(await clean.locator('.shelf-list small').innerText(), '2')
  await tap('Manage shelf · Empty')
  await tap('Delete shelf')
  await clean.getByLabel('Manage shelf · Empty').waitFor({ state: 'detached' })
  await clean.reload()
  await tap('Library')
  await clean.locator('.item').nth(1).waitFor()
  assert.equal(await clean.locator('.item').count(), 2)
  console.log('PASS bulk moves, Home collection, shelf rename, restore, merge and safe removal')
  console.log(
    'PASS long press, scroll cancellation, favorites, empty install, legacy samples, real import, adaptive details, cancel and delete after restart'
  )
} finally {
  await browser.close()
  server.httpServer.close()
}
