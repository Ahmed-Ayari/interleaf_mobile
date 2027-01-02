import { preview } from 'vite'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const server = await preview({
  build: { outDir: '.cache/test-dist' },
  preview: { host: '127.0.0.1' }
})
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({
    viewport: { width: 340, height: 760 },
    isMobile: true,
    hasTouch: true
  })
  page.setDefaultTimeout(4000)
  const tap = (name) => page.getByRole('button', { name, exact: true }).tap()
  await page.clock.setFixedTime(new Date(2026, 2, 12, 10))
  await page.goto(server.resolvedUrls.local[0])
  await page.evaluate(() => {
    localStorage.setItem('seconds/2026-3-12', '3600')
    localStorage.setItem('seconds/2026-2-28', '1800')
  })
  await page.reload()
  await page.getByText('Today’s reading').tap()
  await tap('Reading report')
  await page.locator('summary').filter({ hasText: 'Reading goals' }).tap()
  await page.locator('.annual select').last().selectOption('10')
  assert.equal(await page.locator('.annual-progress').last().getAttribute('value'), '5400')
  await page.getByText('15%', { exact: true }).waitFor()
  await page.screenshot({ path: 'dist/report.png' })
  await tap('Week')
  await page.locator('summary').filter({ hasText: 'More statistics' }).tap()
  assert.equal(await page.locator('.reading-bars progress').count(), 7)
  await page.getByText('Consistency · 25%').waitFor()
  await tap('Year')
  assert.equal(await page.locator('.reading-bars progress').count(), 12)
  await page.getByText('Top month · Mar').waitFor()
  await tap('Month')
  await tap('Previous month')
  await page.locator('summary').filter({ hasText: 'Export' }).tap()
  assert.equal(await page.locator('.calendar button').count(), 28)
  const download = page.waitForEvent('download')
  await page.getByText('Export monthly totals', { exact: false }).tap()
  assert.match(
    await readFile(await (await download).path(), 'utf8'),
    /2026-02,1800,1\r\n2026-03,3600,1/
  )
  await tap('Close')
  await page.route('https://openlibrary.org/**', (route) =>
    route.fulfill({
      json: { docs: [{ key: 'book', title: 'A new leaf', author_name: ['Interleaf'] }] }
    })
  )
  const search = async () => {
    for (const name of ['Library', 'Add', 'Search Open Library']) await tap(name)
    await page.getByLabel('Catalogue search').fill('new')
    await tap('Search')
  }
  await search()
  await tap('Add to Want to read')
  await tap('View in library')
  assert.equal(await page.getByRole('heading', { name: 'Similar books' }).count(), 0)
  await tap('Favorite')
  await page.reload()
  await search()
  await page.getByText('View in library').waitFor()
  assert.equal(await page.getByText('Picked for you').count(), 0)
  await page.getByLabel('Catalogue search').fill('')
  assert.equal(await page.locator('.catalogue-result').count(), 0)
  await tap('Back')
  await page.getByLabel('Search library').waitFor()
  console.log(
    'PASS catalogue save, duplicate detection, library return, calendar, annual progress and CSV'
  )
} finally {
  await browser.close()
  server.httpServer.close()
}
