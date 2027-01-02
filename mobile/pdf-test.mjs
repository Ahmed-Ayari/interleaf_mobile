import { preview } from 'vite'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
function sample() {
  let data = '%PDF-1.4\n',
    offsets = []
  function obj(body) {
    offsets.push(data.length)
    data += offsets.length + ' 0 obj\n' + body + '\nendobj\n'
  }
  obj('<< /Type /Catalog /Pages 2 0 R >>')
  obj('<< /Type /Pages /Kids [4 0 R 6 0 R 8 0 R] /Count 3 >>')
  obj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  for (const [i, text] of ['Morning light', 'An afternoon walk', 'Evening sky'].entries()) {
    obj(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 600] /Resources << /Font << /F1 3 0 R >> >> /Contents ' +
        (5 + i * 2) +
        ' 0 R >>'
    )
    const content = 'BT /F1 24 Tf 32 490 Td (' + text + ') Tj ET\n'
    obj('<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream')
  }
  return (
    data +
    'xref\n0 10\n0000000000 65535 f \n' +
    offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size 10 /Root 1 0 R >>\nstartxref\n' +
    data.length +
    '\n%%EOF'
  )
}
const server = await preview({ preview: { host: '127.0.0.1' } })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage({ viewport: { width: 360, height: 740 } })
  p.setDefaultTimeout(5000)
  const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
  await p.goto(server.resolvedUrls.local[0])
  await click('Library')
  await p
    .locator('input[accept*="pdf"]')
    .setInputFiles({ name: 'Day.pdf', mimeType: 'application/pdf', buffer: Buffer.from(sample()) })
  await p.getByText('Morning light').waitFor()
  assert((await p.locator('.pdf-page').boundingBox()).width >= 350)
  await click('Next page')
  await p.getByText('An afternoon walk').waitFor()
  await click('Save page')
  await click('Back to library')
  await p.locator('.item button').first().click()
  await click('Resume')
  await p.getByText('An afternoon walk').waitFor()
  await click('Contents')
  await p.getByText('Page 2 · 2').waitFor()
  await click('Close')
  await click('Reading style')
  await click('Vertical scroll')
  await click('Close')
  await click('Next page')
  await p.getByText('Evening sky').waitFor()
  await p.waitForTimeout(700)
  await p.getByText('3 / 3').waitFor()
  await click('Back to library')
  await click('Resume')
  await p.getByText('Evening sky').waitFor()
  await p.waitForTimeout(700)
  await p.getByText('3 / 3').waitFor()
  console.log('PASS PDF import, width, page navigation, resume and bookmark')
} finally {
  await browser.close()
  server.httpServer.close()
}
