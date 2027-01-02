import { preview } from 'vite'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const server = await preview({
  build: { outDir: '.cache/test-dist' },
  preview: { host: '127.0.0.1' }
})
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const [width, height, scale, lang] of [
    [320, 568, 2, 'en'],
    [360, 800, 3, 'ar'],
    [412, 915, 2.625, 'en'],
    [740, 360, 2, 'ar'],
    [768, 1024, 2, 'en'],
    [1280, 800, 1.5, 'ar']
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: scale,
      colorScheme: lang === 'ar' ? 'dark' : 'light'
    })
    page.setDefaultTimeout(4000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(server.resolvedUrls.local[0])
    await page.locator('.hero').waitFor()
    const check = async (screen) => {
      const overflow = await page.evaluate(() =>
        Math.max(
          document.documentElement.scrollWidth - innerWidth,
          ...Array.from(
            document.querySelectorAll('dialog[open]'),
            (el) => el.scrollWidth - el.clientWidth
          )
        )
      )
      assert.ok(overflow <= 1, screen + ' overflow ' + overflow + ' at ' + width + ' ' + lang)
    }
    await page.locator('.preferences-trigger').tap()
    await page.locator('.choice-row').first().click()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: lang === 'ar' ? 'العربية' : 'English' })
      .click()
    await check('settings')
    for (const summary of await page.locator('.pref-group > summary').all()) {
      if (await summary.evaluate((el) => el.parentElement.open)) continue
      await summary.tap()
      await check('expanded settings')
      await summary.tap()
    }
    await page.locator('header button').first().tap()
    for (const i of [1, 2, 3, 0]) {
      await page.locator('.dock button').nth(i).tap()
      await page
        .locator('.dock button')
        .nth(i)
        .evaluate((el) => {
          if (el.getAttribute('aria-current') !== 'page') throw Error('Tab did not activate')
        })
      await check('tab ' + i)
    }
    if (width === 320) {
      // Exercise native-only controls without making a real download.
      await page.evaluate(() => {
        window.Capacitor.isNativePlatform = () => true
      })
      const tap = (name) => page.getByRole('button', { name, exact: true }).tap()
      await tap('Discover')
      await page.getByText('Project Gutenberg').waitFor()
      await page.getByText('Connect OPDS catalog').tap()
      await check('Discover catalog form')
      await tap('Library')
      await tap('Add')
      await tap('More sources')
      await page.getByText('Import from URL', { exact: true }).tap()
      const link = page.getByLabel('EPUB or PDF link')
      await link.fill('http://example.org/file.epub')
      await tap('Download book')
      await page.getByRole('alert').waitFor()
      await link.fill('https://example.org/file.epub')
      assert.equal(await page.getByRole('alert').count(), 0)
      await page.getByText('Free classics').tap()
      await page.getByText('Pride and Prejudice').waitFor()
      await check('More sources')
      await page.reload()
      await page.locator('.hero').waitFor()
    }
    const toggle = page.locator('.activity button').first()
    assert.equal(await toggle.locator('.lucide-chevron-right').count(), 1)
    await toggle.tap()
    assert.equal(await toggle.locator('.lucide-chevron-down').count(), 1)
    assert.ok(
      await page
        .locator('.report-link')
        .evaluate(
          (link) =>
            link.closest('.activity').getBoundingClientRect().bottom -
              link.getBoundingClientRect().bottom >=
            16
        )
    )
    await page.locator('.report-link').tap()
    await page.locator('.calendar').waitFor()
    await check('calendar')
    await page.locator('.close').tap()
    await page.locator('.hero').tap()
    await page.locator('article footer button:enabled').first().waitFor()
    await check('reader')
    assert.deepEqual(errors, [])
    console.log('PASS', width, height, lang)
    await page.close()
  }
} finally {
  await browser.close()
  server.httpServer.close()
}
