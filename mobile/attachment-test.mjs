import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import assert from 'node:assert/strict'
const native = process.env.INTERLEAF_EMULATOR === '1'
const server = native ? null : await preview({ preview: { host: '127.0.0.1' } })
const browser = native
  ? await chromium.connectOverCDP('http://127.0.0.1:9338', { noDefaults: true })
  : await chromium.launch({ channel: 'chrome' })
try {
  const page = native
    ? browser.contexts()[0].pages()[0]
    : await browser.newPage({ viewport: { width: 360, height: 800 } })
  page.setDefaultTimeout(8500)
  if (!native) await page.goto(server.resolvedUrls.local[0])
  const click = async (name) => {
    const action = page.getByRole('button', { name, exact: true })
    if (name === 'Add manually') await page.locator('header .add').click()
    if (name === 'Backup') await page.locator('.library-toolbar button').last().click()
    await action.click()
  }
  const manual = async (title) => {
    await click('Library')
    await click('Add manually')
    await page.getByLabel('Title', { exact: true }).fill(title)
    await page.getByLabel('Author', { exact: true }).fill('Reader')
    await page.locator('.shelf-field button').click()
    if (await page.getByRole('button', { name: 'My shelf', exact: true }).count())
      await click('My shelf')
    else {
      await click('Create shelf')
      await page.getByLabel('Shelf name').fill('My shelf')
      await click('Create shelf')
    }
    await click('Done')
    await page.locator('dialog select').selectOption('Finished')
    if (title === 'Attachment test')
      await page.locator('input[accept="image/*"]').setInputFiles({
        name: 'cover.png',
        mimeType: 'image/png',
        buffer: readFileSync('public/interleaf.png')
      })
    await click('Save book')
  }
  const epub = {
    name: 'test.epub',
    mimeType: 'application/epub+zip',
    buffer: readFileSync('.cache/test-dist/samples/2.epub')
  }
  const attach = async (accept) => {
    const prompt = page.waitForEvent('dialog')
    const action = page.locator('input[accept*="epub"]').setInputFiles(epub)
    const dialog = await prompt
    const message = dialog.message()
    await (accept ? dialog.accept() : dialog.dismiss())
    await action
    await page.locator('.detail[aria-busy=false],main:has(> [role=alert] + button.add)').waitFor()
    return message
  }
  await manual('Attachment test')
  await click('4 stars')
  await click('Favorite')
  await click('Write review')
  await page.getByLabel('Writing').fill('First review')
  await click('Save review')
  await click('New note')
  await page.getByLabel('Writing').fill('Original note')
  await click('Save entry')
  const image = await page.locator('.detail .cover img').getAttribute('src')
  await page.screenshot({ path: '.cache/attach-' + (native ? 'android' : 'web') + '.png' })
  await page.locator('input[accept*="epub"]').setInputFiles({
    name: 'invalid.epub',
    mimeType: 'application/epub+zip',
    buffer: Buffer.from('not an epub')
  })
  await page.locator('.detail [role=alert]').waitFor()
  assert.match(await attach(false), /Attach/)
  await page.getByText('Attach EPUB').waitFor()
  if (!native) {
    // Simulate an aborted write after the file and metadata have been queued.
    await page.evaluate(() => {
      const remove = IDBObjectStore.prototype.delete
      IDBObjectStore.prototype.delete = function (key) {
        const request = remove.call(this, key)
        if (this.name === 'books') {
          IDBObjectStore.prototype.delete = remove
          this.transaction.abort()
        }
        return request
      }
    })
    await attach(true)
    await page.locator('.detail [role=alert]').waitFor()
    await page.reload()
    await page.locator('.item button > strong').getByText('Attachment test').click()
    await page.getByText('Attach EPUB').waitFor()
    await page.getByText('Original note').waitFor()
  }
  const interrupted = native && process.env.INTERLEAF_INTERRUPT === '1'
  if (interrupted)
    await page.evaluate(() => {
      const cap = window.Capacitor
      const invoke = cap.nativePromise.bind(cap)
      cap.nativePromise = (plugin, method, ...args) => {
        if (plugin === 'ReadingStore' && method === 'put')
          return Promise.reject(new Error('Simulated mirror interruption'))
        return invoke(plugin, method, ...args)
      }
    })
  assert.match(await attach(true), /Attach/)
  if (interrupted) await page.getByText('Restart', { exact: true }).waitFor()
  else await page.getByText('Open book').waitFor()
  await page.reload()
  await page.locator('.item button > strong').getByText('Attachment test').click()
  assert.equal(await page.locator('.detail .cover img').getAttribute('src'), image)
  assert.equal(
    await page.getByRole('button', { name: '4 stars' }).getAttribute('aria-pressed'),
    'true'
  )
  await page.getByLabel('Status · Finished').waitFor()
  await page.getByLabel('Shelf · My shelf').waitFor()
  await page.getByText('Original note').waitFor()
  await page.getByText('First review').waitFor()
  await click('Open book')
  await page.waitForFunction(() => document.querySelector('footer')?.textContent.includes('%'))
  if (native) await page.locator('.show-controls').evaluate((el) => el.click())
  await click('Back to library')
  if (await page.locator('.detail').count()) await click('Back')
  await manual('Merged book')
  await click('Write review')
  await page.getByLabel('Writing').fill('Second review')
  await click('Save review')
  assert.match(await attach(false), /Merge/)
  assert.match(await attach(true), /Merge/)
  await page.reload()
  await page.locator('.item button > strong').getByText('Merged book').waitFor()
  assert.equal(await page.locator('.item').count(), 1)
  assert.equal(await page.locator('.mark').getAttribute('aria-pressed'), 'true')
  await page.locator('.item button > strong').click()
  await page.locator('.detail .add').filter({ hasText: 'Open book' }).waitFor()
  await page.getByText('Original note').waitFor()
  assert.match(
    await page.locator('.formatted').first().innerText(),
    /Second review[\s\S]*First review/
  )
  console.log(
    'PASS attachment, invalid input, cancellation, custom cover, rating, shelf, status, notes, duplicate merge, favorites, restart and progress'
  )
  if (!native) {
    await click('Back')
    await click('Library')
    await click('Backup')
    const event = page.waitForEvent('download')
    await click('Create backup')
    const file = await (await event).path()
    const clean = await browser.newPage()
    await clean.goto(server.resolvedUrls.local[0])
    clean.on('dialog', (d) => d.accept())
    await clean.getByRole('button', { name: 'Library', exact: true }).click()
    await clean.locator('.library-toolbar button').last().click()
    await clean.getByRole('button', { name: 'Backup', exact: true }).click()
    await clean.getByLabel('Restore file').setInputFiles(file)
    await clean.getByText(/Restored 1 book/).waitFor({ timeout: 6000 })
    await clean.reload()
    await clean.locator('.item button > strong').click()
    await clean.getByText('Original note').waitFor()
    await clean.locator('.detail .add').click()
    await clean.locator('footer').waitFor()
    console.log('PASS backup round trip and reopening EPUB')
  }
} finally {
  await browser.close()
  server?.httpServer.close()
}
