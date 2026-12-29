import { preview } from 'vite'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const server = await preview({ build: {outDir: '.cache/test-dist'}, preview: { host: '127.0.0.1' } })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } })
  page.setDefaultTimeout(5000)
  const tap = async (name) => {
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
  await page.evaluate(() => {
    // Feed actual EAN-13 bars into a video track without accessing a camera.
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 360
    const c = canvas.getContext('2d')
    window.drawCode = (digits) => {
      const left =
        '0001101 0011001 0010011 0111101 0100011 0110001 0101111 0111011 0110111 0001011'.split(' ')
      const flip = (s) => [...s].map((v) => (v === '1' ? '0' : '1')).join('')
      const parity = [
        'LLLLLL',
        'LLGLGG',
        'LLGGLG',
        'LLGGGL',
        'LGLLGG',
        'LGGLLG',
        'LGGGLL',
        'LGLGLG',
        'LGLGGL',
        'LGGLGL'
      ][digits[0]]
      const bits =
        '101' +
        [...digits.slice(1, 7)]
          .map((n, i) => (parity[i] === 'L' ? left[n] : [...flip(left[n])].reverse().join('')))
          .join('') +
        '01010' +
        [...digits.slice(7)].map((n) => flip(left[n])).join('') +
        '101'
      c.fillStyle = 'white'
      c.fillRect(0, 0, 640, 360)
      c.fillStyle = 'black'
      ;[...bits].forEach((bit, i) => {
        if (bit === '1') c.fillRect(225 + i * 2, 145, 2, 70)
      })
    }
    navigator.mediaDevices.getUserMedia = async () => {
      window.track = canvas.captureStream(12).getVideoTracks()[0]
      window.drawCode('4006381333931')
      return new MediaStream([window.track])
    }
  })
  await tap('Library')
  await tap('Add manually')
  await page.getByLabel('Title', { exact: true }).fill('Keep draft')
  await tap('Scan ISBN')
  await page.getByText(/Center the barcode/).waitFor()
  await page.waitForTimeout(550)
  await page.evaluate(() => window.drawCode('9780306406158'))
  await page.waitForTimeout(550)
  assert.ok(await page.locator('video').isVisible())
  await page.screenshot({ path: 'dist/live-scanner.png' })
  await page.evaluate(() => window.drawCode('9780306406157'))
  await page.getByText(/ISBN detected/).waitFor()
  assert.equal(await page.getByLabel('ISBN', { exact: true }).inputValue(), '9780306406157')
  assert.equal(await page.getByLabel('Title', { exact: true }).inputValue(), 'Keep draft')
  assert.equal(await page.evaluate(() => window.track.readyState), 'ended')
  await tap('Scan ISBN')
  await page.getByText(/Center the barcode/).waitFor()
  await page.keyboard.press('Escape')
  await page.locator('video').waitFor({ state: 'detached' })
  assert.equal(await page.evaluate(() => window.track.readyState), 'ended')
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('Denied', 'NotAllowedError')
    }
  })
  await tap('Scan ISBN')
  await page.getByText(/Allow camera access/).waitFor()
  await tap('Enter manually')
  assert.equal(await page.getByLabel('ISBN', { exact: true }).inputValue(), '9780306406157')
  console.log(
    'PASS live ISBN, invalid checksum, non-book barcode, cancellation, denial and camera cleanup'
  )
} finally {
  await browser.close()
  server.httpServer.close()
}
