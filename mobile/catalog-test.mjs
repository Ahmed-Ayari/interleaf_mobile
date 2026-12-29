import { preview } from 'vite'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const server = await preview({ preview: { host: '127.0.0.1' } })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } })
  page.setDefaultTimeout(6000)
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
  let hits = 0
  if (!process.env.INTERLEAF_LIVE_CATALOG) {
    await page.route('https://openlibrary.org/**', (route) => {
      if (route.request().url().includes('/works/'))
        return route.fulfill({ json: { description: { value: '**A test synopsis.**' } } })
      hits++
      const isbn = new URL(route.request().url()).searchParams.get('isbn')
      return route.fulfill({
        json: {
          docs: [
            {
              key: '/works/OL45804W',
              title: 'Fantastic Mr Fox',
              author_name: ['Roald Dahl'],
              cover_i: 1,
              editions: {
                docs: [
                  {
                    title: 'Fantastic Mr. Fox',
                    key: '/books/OL7353617M',
                    cover_i: isbn === '9780140328721' ? 15152634 : 9
                  }
                ]
              }
            }
          ]
        }
      })
    })
    await page.route('https://covers.openlibrary.org/**', (route) =>
      route.request().url().includes('15152634')
        ? route.fulfill({
            path: 'public/interleaf.png',
            contentType: 'image/png',
            headers: { 'Access-Control-Allow-Origin': '*' }
          })
        : route.abort()
    )
  }
  await page.goto(server.resolvedUrls.local[0])
  await click('Discover')
  await page.getByLabel('Catalogue search').fill('978-0-14-032872-1')
  await click('Search')
  await page.locator('.catalog-thumb img').first().waitFor({ timeout: 22000 })
  await page.screenshot({
    path: process.env.INTERLEAF_LIVE_CATALOG ? '.cache/catalog-live.png' : '.cache/catalog.png'
  })
  await page.locator('.inspect').first().click()
  const dialog = page.getByRole('dialog')
  if (!process.env.INTERLEAF_LIVE_CATALOG)
    await dialog.locator('.synopsis strong').getByText('A test synopsis.').waitFor()
  for (const width of [320, 1024, 360]) {
    await page.setViewportSize({ width, height: 740 })
    assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
  }
  await dialog.getByRole('button', { name: 'Add to Want to read' }).click()
  await dialog.getByText('View in library').waitFor()
  assert.equal(await dialog.getByText('Start reading').count(), 0)
  await click('Close')
  await page.getByLabel('Catalogue search').fill('0-14-032872-6')
  await click('Search')
  await click('View in library')
  await page.locator('.detail .cover img').waitFor({ timeout: 15000 })
  await page.waitForFunction(async () =>
    Boolean(await caches.match('https://covers.openlibrary.org/b/id/15152634-M.jpg?default=false'))
  )
  await page.route('https://covers.openlibrary.org/**', (route) => route.abort())
  await page.reload()
  await page.locator('.item .cover img').waitFor()
  await click('Library')
  await click('Add manually')
  const title = page.getByLabel('Title', { exact: true })
  await title.fill('My own title')
  await page.getByLabel('ISBN', { exact: true }).fill('9780140328721')
  await click('Look up ISBN')
  await page.getByRole('button', { name: 'Fill missing details' }).click({ timeout: 15000 })
  assert.equal(await title.inputValue(), 'My own title')
  assert.equal(await page.getByLabel('Author', { exact: true }).inputValue(), 'Roald Dahl')
  if (!process.env.INTERLEAF_LIVE_CATALOG) assert.equal(hits, 3)
  console.log('PASS ISBN lookup, edition thumbnail, offline cache and manual title preservation')
} finally {
  await browser.close()
  server.httpServer.close()
}
