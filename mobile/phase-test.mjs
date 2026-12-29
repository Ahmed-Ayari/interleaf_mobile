import { preview } from 'vite'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const server = await preview({ build: {outDir: '.cache/test-dist'}, preview: { host: '127.0.0.1' } })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({
    viewport: { width: 360, height: 800 },
    hasTouch: true,
    isMobile: true
  })
  page.setDefaultTimeout(4500)
  const errors = []
  page.on('pageerror', (e) => {
    console.log(e.message)
    errors.push(e.message)
  })
  page.on('dialog', (dialog) => dialog.accept())
  const click = async (name) => {
    const action = page.getByRole('button', { name, exact: true })
    if (['Add manually', 'Backup'].includes(name)) {
      const menu = page.locator('.library-toolbar button').last()
      if (await menu.getAttribute('aria-expanded') === 'false') await menu.click()
    }
    if (['Finished', 'Imported'].includes(name)) {
      const filters = page.locator('.library-toolbar button').first()
      if (await filters.getAttribute('aria-expanded') === 'false') await filters.click()
    }
    await action.click()
  }
  await page.goto(server.resolvedUrls.local[0])
  await page.locator('.hero').click()
  await click('Contents and search')
  await page.getByPlaceholder('Search in this book').fill('apron')
  await click('Find')
  await page.getByText('apron', { exact: true }).click()
  await page.waitForFunction(() => document.querySelector('footer')?.innerText === '100%')
  await click('Contents and search')
  await click('Chapter 1')
  await page.waitForFunction(() => document.querySelector('footer')?.innerText === '32%')
  await page.getByLabel('Reading position').press('End')
  await page.waitForFunction(() => document.querySelector('footer')?.innerText === '100%')
  await click('Back to library')
  await click('Library')
  await click('Create shelf')
  await page.getByLabel('Shelf name').fill('Research')
  await page.getByRole('dialog').getByRole('button', { name: 'Create shelf' }).click()
  await page.getByText('No matching books on this shelf.').waitFor()
  await page.reload()
  await click('Library')
  await page.locator('.library-toolbar button').first().click()
  await page.getByLabel('Shelf', { exact: true }).selectOption('Research')
  await page.getByText('No matching books on this shelf.').waitFor()
  await click('Add manually')
  await page.getByLabel('Title', { exact: true }).fill('Field notebook')
  await page.getByLabel('Author', { exact: true }).fill('Test Writer')
  assert.equal(await page.locator('input[list]').inputValue(), 'Research')
  await page.locator('dialog select').selectOption('Finished')
  await click('Save book')
  await click('Write review')
  await page.getByLabel('Writing').fill('**Memorable**')
  await click('Save review')
  await page.locator('.review, .detail .formatted strong').first().waitFor()
  await click('New note')
  await page.getByLabel('Writing').fill('Remember the orchard')
  await page.getByPlaceholder('e.g. nature, ideas').fill('summer')
  await click('Save entry')
  await click('Edit entry')
  await page.getByLabel('Writing').fill('Return to the orchard')
  const pic = page.waitForEvent('download')
  await click('Share image')
  assert.equal((await pic).suggestedFilename(), 'Interleaf-quote.png')
  await click('Save entry')
  await click('Back')
  await click('Journal')
  await page.getByLabel('Search journal').fill('summer')
  await page.getByText('Return to the orchard').waitFor()
  const md = page.waitForEvent('download')
  await click('Export .md')
  assert.equal((await md).suggestedFilename(), 'Interleaf.md')
  await click('Library')
  await page.locator('.library-toolbar button').first().click()
  await page.getByLabel('Shelf', { exact: true }).selectOption('Research')
  assert.equal(await page.locator('.item').count(), 1)
  await page.locator('input[accept*="epub"]').setInputFiles('.cache/test-dist/samples/2.epub')
  await page.waitForFunction(() => document.querySelector('footer')?.innerText === '31%')
  await click('Back to library')
  await click('Backup')
  const archive = page.waitForEvent('download')
  await click('Create backup')
  const file = await (await archive).path()
  // Restore to a separate installation, including the EPUB bytes, before
  // checking the existing-library merge below.
  const clean = await browser.newPage({
    viewport: { width: 360, height: 800 },
    hasTouch: true,
    isMobile: true
  })
  clean.setDefaultTimeout(5000)
  clean.on('dialog', (dialog) => dialog.accept())
  const tap = async (name) => {
    const action = clean.getByRole('button', { name, exact: true })
    if (['Add manually', 'Backup'].includes(name)) {
      const menu = clean.locator('.library-toolbar button').last()
      if (await menu.getAttribute('aria-expanded') === 'false') await menu.click()
    }
    if (['Finished', 'Imported'].includes(name)) {
      const filters = clean.locator('.library-toolbar button').first()
      if (await filters.getAttribute('aria-expanded') === 'false') await filters.click()
    }
    await action.click()
  }
  await clean.goto(server.resolvedUrls.local[0])
  await tap('Library')
  await tap('Backup')
  await clean.getByLabel('Restore file').setInputFiles(file)
  await clean.getByText('Restored 3 books.').waitFor()
  await clean.reload()
  await tap('Journal')
  await clean.getByText('Return to the orchard').waitFor()
  await tap('Library')
  await tap('Imported')
  await clean.locator('.item button').first().click()
  await clean.locator('.detail .add').click()
  await clean.waitForFunction(() => document.querySelector('footer')?.innerText === '31%')
  await clean.close()
  await click('Close')
  await page.locator('.item button').first().click()
  await page.locator('.edit-book').click()
  await click('Delete book')
  await click('Backup')
  await page.getByLabel('Restore file').setInputFiles({
    name: 'bad.interleaf',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('bad')
  })
  await page.getByText(/Restore failed/).waitFor()
  await page.getByLabel('Restore file').setInputFiles(file)
  await page.getByText('Restored 1 book.').waitFor()
  await click('Close')
  await page.reload()
  await click('Library')
  await page.getByText('Field notebook', { exact: true }).first().waitFor()
  await click('Imported')
  assert.equal(await page.locator('.item').count(), 1)
  assert.deepEqual(errors, [])
  console.log(
    'PASS chapter search, seek, manual book, shelf, status, review, tagged note, edit, quote PNG, Markdown, backup, delete, invalid restore, recovery'
  )
} finally {
  await browser.close()
  server.httpServer.close()
}
