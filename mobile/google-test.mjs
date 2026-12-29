import { chromium } from 'playwright-core'
import { preview } from 'vite'
import assert from 'node:assert/strict'
import handler from './books-proxy/api/books.mjs'
const res = {
  setHeader() {},
  status(value) {
    this.code = value
    return this
  },
  end() {}
}
for (let i = 0; i < 9; i++) {
  await handler({ method: 'POST', headers: { origin: 'https://localhost' }, body: { q: '' } }, res)
  assert.equal(res.code, i === 8 ? 429 : 400)
}
await handler({ method: 'POST', headers: { origin: 'https://invalid.example' } }, res)
assert.equal(res.code, 403)
const server = await preview({ preview: { host: '127.0.0.1' } })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage({ viewport: { width: 320, height: 720 } })
  p.setDefaultTimeout(5000)
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  let requests = 0
  await p.route('https://interleaf-books.vercel.app/**', (route) => {
    if (route.request().method() === 'OPTIONS')
      return route.fulfill({
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': 'content-type'
        }
      })
    requests++
    assert.deepEqual(route.request().postDataJSON(), { q: 'isbn:9780140328721' })
    return route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      status: requests === 1 ? 429 : 200,
      json: {
        items: [
          {
            id: 'abc',
            volumeInfo: {
              title: 'Test edition',
              authors: ['Writer'],
              description: 'Synopsis',
              industryIdentifiers: [{ identifier: '9780140328721' }]
            }
          }
        ]
      }
    })
  })
  await p.route('https://books.google.com/**', (r) => r.abort())
  await p.goto(server.resolvedUrls.local[0])
  await click('Discover')
  await p.getByLabel('Catalogue search').fill('9780140328721')
  assert.equal(requests, 0)
  await click('Search Google Books')
  await p.getByText(/Search limit reached/).waitFor()
  await click('Search Google Books')
  await p.locator('.inspect').click()
  await p.getByText('Synopsis').waitFor()
  await p.getByRole('dialog').getByText('Add to Want to read').click()
  await p.getByRole('dialog').getByText('View in library').click()
  await p.getByText('Attach EPUB').waitFor()
  assert.equal(requests, 2)
  console.log('PASS proxy validation, rate limits, explicit fallback, preview and saving')
} finally {
  await browser.close()
  server.httpServer.close()
}
