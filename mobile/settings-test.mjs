import { preview } from 'vite'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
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
  const snap = async (name) => {
    await page.screenshot({ path: 'dist/' + name + '.png' })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name)
  }
  await page.goto(server.resolvedUrls.local[0])
  await page.locator('.hero').waitFor()
  await snap('start')
  assert.equal(await page.locator('.guide').count(), 0)
  await tap('Settings')
  const expand = (name) => page.locator('summary').filter({ hasText: name }).click()
  await expand('Storage')
  await page.getByText(/Imported EPUBs/).waitFor()
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.waitForSelector('html[data-mode=dark]')
  await tap('Dark theme')
  await tap('Indigo · Accent color')
  await snap('preferences')
  await page.locator('.choice-row').first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'العربية' }).click()
  await page.waitForSelector('html[dir=rtl]')
  await snap('arabic')
  await page.locator('.choice-row').first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'English' }).click()
  const heading = page.locator('.pref-group summary').filter({ hasText: 'Home screen' })
  assert.equal(
    await heading.evaluate((el) => getComputedStyle(el).webkitTapHighlightColor),
    'rgba(0, 0, 0, 0)'
  )
  await expand('Home screen')
  await expand('Privacy')
  await expand('Reader font')
  for (const name of ['Online lookups', 'Daily activity', 'Track reading time'])
    await page.getByRole('switch', { name }).tap()
  await page
    .locator('.font-file')
    .setInputFiles('node_modules/@fontsource/lora/files/lora-latin-500-normal.woff2')
  await page.getByText(/lora-latin/).waitFor()
  await page.emulateMedia({ colorScheme: 'light' })
  await page.reload()
  await page.waitForSelector('html[data-mode=dark][data-accent=Indigo] .hero')
  assert.equal(await page.locator('.guide,.activity').count(), 0)
  await snap('dark-home')
  await tap('Library')
  await snap('dark-library')
  for (const name of ['Library', 'Add', 'Search Open Library']) await tap(name)
  await page.getByText(/Online lookups are off/).waitFor()
  assert.equal(await page.locator('.search-field').count(), 0)
  await tap('Settings')
  await expand('Home screen')
  await tap('Show getting started guide')
  await tap('Next')
  await tap('Next')
  await tap('Done')
  await page.locator('.hero').tap()
  await tap('Reading style')
  await expand('Typography')
  assert.equal(await page.getByLabel('Typeface').inputValue(), 'UserFont')
  console.log('PASS guide, system theme, preferences, Arabic layout, privacy and custom font')
} finally {
  await browser.close()
  server.httpServer.close()
}
