import { preview } from 'vite'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const server = await preview({
  build: { outDir: '.cache/test-dist' },
  preview: { host: '127.0.0.1' }
})
const browser = await chromium.launch({ channel: 'chrome' })
const cloud = new Map()
let serial = 0,
  offline = false,
  account = 'one'
async function route(r) {
  const req = r.request(),
    url = new URL(req.url()),
    id = url.pathname.split('/').at(-1)
  if (offline) return r.abort()
  if (id === 'about') return r.fulfill({ json: { user: { permissionId: account } } })
  if (req.method() === 'POST') {
    const raw = req.postDataBuffer()
    const boundary = req.headers()['content-type'].split('boundary=')[1]
    const segments = raw.toString('latin1').split('--' + boundary)
    const body = (part) => part.slice(part.indexOf('\r\n\r\n') + 4, -2)
    const { name } = JSON.parse(body(segments[1]))
    const bytes = Buffer.from(body(segments[2]), 'latin1')
    const key = String(++serial)
    cloud.set(key, { id: key, name, size: String(bytes.length), bytes })
    return r.fulfill({ json: { id: key } })
  }
  if (req.method() === 'DELETE') {
    assert(cloud.delete(id))
    return r.fulfill({ status: 204 })
  }
  if (id === 'files')
    return r.fulfill({ json: { files: [...cloud.values()].map(({ bytes, ...entry }) => entry) } })
  return r.fulfill({ body: cloud.get(id).bytes })
}
async function device(seed) {
  const p = await browser.newPage({ viewport: { width: 380, height: 760 } })
  p.setDefaultTimeout(6000)
  const conflicts = []
  let choice = null
  p.on('dialog', (dialog) => {
    if (dialog.type() !== 'prompt') return dialog.accept()
    conflicts.push(dialog.message())
    return choice ? dialog.accept(choice) : dialog.dismiss()
  })
  p.on('pageerror', (e) => console.error(e))
  await p.route('https://www.googleapis.com/**', route)
  await p.goto(server.resolvedUrls.local[0])
  const tap = (name) => p.getByRole('button', { name, exact: true }).first().click()
  await tap('Library')
  if (seed) {
    await p.locator('input[accept*="epub"]').setInputFiles('.cache/test-dist/samples/0.epub')
    await p.locator('footer').waitFor()
    await tap('Back to library')
  }
  await tap('Library actions')
  await tap('Backup')
  await p.locator('.drive-sync summary').click()
  const status = () => p.locator('.drive-sync [role=status]').innerText()
  async function sync() {
    await tap('Sync now')
    return status()
  }
  async function position(fraction) {
    const current = await p.evaluate(
      (next) =>
        new Promise((resolve, reject) => {
          const request = indexedDB.open('interleaf')
          request.onerror = () => reject(request.error)
          request.onsuccess = () => {
            const db = request.result
            const tx = db.transaction('books', 'readwrite')
            const store = tx.objectStore('books')
            const all = store.getAll()
            let book
            all.onsuccess = () => {
              book = all.result.find((row) => row.id.length === 64)
              if (next !== undefined) {
                book.fraction = next
                book.cfi = 'epubcfi(/6/2!/4/2/1:' + Math.round(next * 100) + ')'
                store.put(book, book.id)
              }
            }
            tx.onabort = () => reject(tx.error)
            tx.oncomplete = () => {
              db.close()
              resolve(book.fraction)
            }
          }
        }),
      fraction
    )
    if (fraction !== undefined) {
      await p.reload()
      await tap('Library')
      await tap('Library actions')
      await tap('Backup')
      await p.locator('.drive-sync summary').click()
    }
    return current
  }
  return {
    p,
    tap,
    sync,
    status,
    position,
    conflicts,
    choose: (value) => {
      choice = value
    }
  }
}
try {
  const a = await device(true)
  assert.equal(cloud.size, 0)
  assert.match(await a.sync(), /Synced/)
  assert.equal(cloud.size, 1)
  await a.p.getByRole('switch', { name: /Also upload/ }).check()
  assert.match(await a.sync(), /Synced/)
  assert.equal(cloud.size, 2)
  const b = await device(false)
  assert.match(await b.sync(), /Synced/)
  await b.p
    .locator('.drive-sync button')
    .filter({ hasText: /Download ·/ })
    .click()
  await b.p.getByText('Downloaded.', { exact: true }).waitFor()
  await a.position(0.8)
  assert.match(await a.sync(), /Synced/)
  assert.match(await b.sync(), /Synced/)
  assert.equal(await b.position(), 0.8)
  await b.position(0.2)
  assert.match(await b.sync(), /Synced/)
  assert.match(await a.sync(), /Synced/)
  assert.equal(await a.position(), 0.2)
  assert.equal(a.conflicts.length + b.conflicts.length, 0)
  await a.position(0.6)
  await b.position(0.4)
  assert.match(await a.sync(), /Synced/)
  const beforeCancel = serial
  assert.match(await b.sync(), /cancelled/)
  assert.equal(serial, beforeCancel)
  assert.equal(await b.position(), 0.4)
  assert.match(b.conflicts[0], /40%.*60%/s)
  b.choose('2')
  assert.match(await b.sync(), /Synced/)
  assert.equal(await b.position(), 0.6)
  console.log('PASS restart, deliberate rereading, conflicting progress, cancel and retry')
  await b.p.getByRole('switch', { name: 'Automatic sync' }).check()
  const beforeAuto = serial
  await b.p.reload()
  await b.tap('Library')
  await b.p.waitForTimeout(8300)
  assert.equal(serial, beforeAuto + 1, 'one automatic sync after startup')
  await b.p.context().setOffline(true)
  await b.p.evaluate(() => window.dispatchEvent(new Event('online')))
  await b.p.waitForTimeout(3800)
  assert.equal(serial, beforeAuto + 1)
  await b.p.context().setOffline(false)
  await b.p.waitForTimeout(4300)
  assert.equal(serial, beforeAuto + 2, 'retry on reconnect')
  await b.tap('Settings')
  await b.tap('Google Drive sync')
  await b.p.getByRole('switch', { name: 'Automatic sync' }).uncheck()
  console.log('PASS opt-in auto sync runs once on restart and can be disabled from Settings')
  offline = true
  assert.match(await b.sync(), /failed/)
  offline = false
  account = 'two'
  assert.match(await b.sync(), /Different account/)
  assert.equal(cloud.size, 2)
  account = 'one'
  await b.tap('Delete cloud data')
  await b.p.getByText('Cloud data deleted.').waitFor()
  assert.equal(cloud.size, 0)
  await b.p.reload()
  await b.tap('Library')
  await b.p.locator('.item').first().waitFor()
  console.log(
    'PASS opt-in, metadata-only, file sync, second-device download, offline failure, account isolation, cloud deletion and local retention'
  )
} finally {
  await browser.close()
  server.httpServer.close()
}
