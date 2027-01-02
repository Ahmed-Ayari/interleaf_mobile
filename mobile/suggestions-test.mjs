import { preview } from 'vite'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const server = await preview({
  build: { outDir: '.cache/test-dist' },
  preview: { host: '127.0.0.1' }
})
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage({ viewport: { width: 340, height: 740 } })
  p.setDefaultTimeout(4500)
  const tap = (name) => p.getByRole('button', { name, exact: true }).first().click()
  const requests = []
  await p.route('https://openlibrary.org/**', (route) => {
    const url = new URL(route.request().url())
    if (url.pathname !== '/search.json')
      return route.fulfill({ json: { description: 'A desert novel' } })
    requests.push(url)
    return route.fulfill({
      json: {
        docs: ['Dune', 'The Martian', 'Dune Messiah', 'The Martian'].map((title, i) => ({
          title,
          key: '/works/OL' + (i + 1) + 'W',
          author_name: [i === 2 ? 'Frank Herbert' : 'Andy Weir'],
          subject: ['Science fiction']
        }))
      }
    })
  })
  await p.goto(server.resolvedUrls.local[0])
  await tap('Library')
  await p.evaluate(
    async () =>
      new Promise((resolve) => {
        const req = indexedDB.open('interleaf')
        req.onsuccess = () => {
          const tx = req.result.transaction('books', 'readwrite')
          const id = 'manual-' + crypto.randomUUID()
          tx.objectStore('books').put(
            {
              id,
              title: 'Dune',
              author: 'Frank Herbert',
              subjects: ['Science fiction'],
              manual: true,
              status: 'Finished',
              rating: 5,
              time: Date.now()
            },
            id
          )
          tx.oncomplete = () => {
            req.result.close()
            resolve()
          }
        }
      })
  )
  await p.reload()
  await p.evaluate(() => (window.Capacitor.isNativePlatform = () => true))
  await tap('Discover')
  await p.getByText('Personalize suggestions').click()
  assert.equal(requests.length, 0)
  await tap('Enable suggestions')
  const rows = p.locator('.suggestions button')
  await rows.first().waitFor()
  assert.equal(requests.length, 1)
  assert.equal(requests[0].searchParams.get('subject'), 'Science fiction')
  assert(!requests[0].href.includes('Dune'))
  assert.equal(await rows.count(), 2)
  assert.match(await rows.first().innerText(), /Dune Messiah/)
  const widths = await p
    .locator('.suggestions .catalog-thumb')
    .evaluateAll((nodes) => nodes.map((n) => n.clientWidth))
  assert.equal(widths[0], widths[1])
  await rows.first().scrollIntoViewIfNeeded()
  await p.screenshot({ path: '.cache/suggestions.png' })
  await rows.first().click()
  await tap('Add to Want to read')
  await tap('Close')
  await p.waitForFunction(() => document.querySelectorAll('.suggestions button').length === 1)
  await tap('Library')
  await p
    .locator('.item button')
    .filter({ hasText: /^Dune\s/ })
    .first()
    .click()
  await p.getByText('Similar books', { exact: true }).waitFor()
  assert.equal(requests.length, 1)
  console.log(
    'PASS consent, minimal request, ranking, deduplication, save, shared cache and similar books'
  )
} finally {
  await browser.close()
  server.httpServer.close()
}
