import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
const server = await preview({ preview: { host: '127.0.0.1' } })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } })
  page.setDefaultTimeout(5000)
  const tap = (name) => page.getByRole('button', { name, exact: true }).click()
  const urls = []
  const work = (key, title, author, subject) => ({
    key,
    title,
    author_name: [author],
    subject: [subject]
  })
  const original = work('1', 'My favorite', 'A Writer', 'Space opera')
  await page.route('https://openlibrary.org/**', (route) => {
    const params = new URL(route.request().url()).searchParams
    urls.push(params)
    return route.fulfill({
      json: {
        docs: params.has('q')
          ? [original]
          : [
              original,
              work('2', 'Other worlds', 'Someone', 'Space opera'),
              work('3', 'New skies', 'A Writer', 'Space opera'),
              work('3', 'New skies', 'A Writer', 'Space opera')
            ]
      }
    })
  })
  await page.goto(server.resolvedUrls.local[0])
  await tap('Discover')
  await page.getByLabel('Catalogue search').fill('My favorite')
  await tap('Search')
  await tap('Add to Want to read')
  await tap('View in library')
  await tap('Favorite')
  assert.equal(urls.length, 1)
  await tap('Space opera')
  const cards = page.locator('.catalogue-result')
  await cards.first().waitFor()
  assert.equal(await cards.count(), 2)
  assert.equal(await cards.first().locator('strong').innerText(), 'New skies')
  assert.equal(urls[1].get('subject'), 'Space opera')
  assert(!urls[1].has('q') && !urls[1].has('author'))
  await cards.first().getByText('Not interested').click()
  await page.reload()
  await tap('Discover')
  await page.locator('.suggest-topics summary').click()
  await tap('Space opera')
  await cards.first().waitFor()
  assert.equal(await cards.count(), 1)
  await tap('Show hidden suggestions')
  assert.equal(await cards.count(), 2)
  await tap('A Writer')
  await page.waitForFunction(() =>
    document.querySelector('.match-reason')?.textContent.includes('A Writer')
  )
  assert.equal(urls.at(-1).get('author'), 'A Writer')
  await cards.first().getByText('Add to Want to read').click()
  await page.waitForFunction(() => document.querySelectorAll('.catalogue-result').length === 1)
  const before = urls.length
  await page.evaluate(() =>
    localStorage.setItem('interleaf.preferences.v1', JSON.stringify({ online: false }))
  )
  await page.reload()
  await tap('Discover')
  await page.getByText('Picked for you').waitFor()
  await page.getByText('Online lookups are off in Settings.').waitFor()
  assert.equal(await page.locator('.suggest-topics').count(), 0)
  assert.equal(urls.length, before)
  console.log(
    'PASS topic privacy, ranking, duplicate suppression, persistent dismissal, reset and author lookup'
  )
} finally {
  await browser.close()
  server.httpServer.close()
}
