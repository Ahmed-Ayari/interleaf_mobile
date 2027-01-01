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
  page.setDefaultTimeout(5000)
  const tap = async (name) => {
    const action = page.getByRole('button', { name, exact: true })
    if (name === 'إضافة يدوية') await page.locator('header .add').click()
    if (name === 'نسخ احتياطي') await page.locator('.library-toolbar button').last().click()
    if (['Finished', 'Imported'].includes(name)) {
      const filters = page.locator('.library-toolbar button').first()
      if ((await filters.getAttribute('aria-expanded')) === 'false') await filters.click()
    }
    await action.tap()
  }
  async function check(name) {
    const dialog = page.locator('dialog[open]')
    await dialog.waitFor()
    assert.equal(await dialog.evaluate((d) => getComputedStyle(d).direction), 'rtl')
    assert.ok(
      await dialog.evaluate(
        (d) =>
          d.scrollWidth <= d.clientWidth + 1 &&
          d.getBoundingClientRect().left >= -1 &&
          d.getBoundingClientRect().right <= innerWidth + 1
      ),
      name
    )
    await page.screenshot({ path: 'dist/rtl-' + name + '.png' })
  }
  await page.goto(server.resolvedUrls.local[0])
  await tap('Settings')
  await page.locator('.choice-row').first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'العربية' }).click()
  await page.getByRole('button', { name: 'المظهر الداكن', exact: true }).waitFor()
  await page.getByRole('button', { name: 'أسود · لون التمييز', exact: true }).waitFor()
  await tap('رجوع')
  await tap('المكتبة')
  await tap('نسخ احتياطي')
  await check('backup')
  await page.getByLabel('ملف الاستعادة').setInputFiles({
    name: 'error.interleaf',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('bad')
  })
  await page.getByText(/فشلت الاستعادة/).waitFor()
  await tap('إغلاق')
  await tap('إضافة يدوية')
  await check('manual')
  await page.getByLabel('العنوان', { exact: true }).fill('قصص')
  await page.locator('dialog select').selectOption('Finished')
  await tap('حفظ الكتاب')
  await page.getByText('مؤلف غير معروف', { exact: true }).first().waitFor()
  await page
    .getByText(/أنهيته/)
    .first()
    .waitFor()
  await tap('رجوع')
  await tap('الرئيسية')
  await page.locator('.hero').tap()
  await tap('نمط القراءة')
  await page.locator('.type summary').tap()
  await check('style')
  await page.getByText('تباعد الأسطر', { exact: false }).first().waitFor()
  await page.locator('dialog select').first().selectOption('Sepia')
  await tap('تم')
  await tap('عودة للمكتبة')
  await tap('الإعدادات')
  await page.locator('.choice-row').first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'English' }).click()
  await tap('Back')
  await tap('Library')
  await tap('Finished')
  await page.getByText('قصص', { exact: true }).first().waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('paper')), 'Sepia')
  console.log('PASS Arabic dialogs, restore failure, status, paper and switching languages')
} finally {
  await browser.close()
  server.httpServer.close()
}
