import { preview } from 'vite'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const server = await preview({
  build: { outDir: '.cache/test-dist' },
  preview: { host: '127.0.0.1' }
})
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage({
    viewport: { width: 320, height: 640 },
    isMobile: true,
    hasTouch: true
  })
  const requests = []
  p.setDefaultTimeout(6000)
  await p.route(/^https:/, (route) => {
    requests.push(route.request().url())
    return requests.length === 1
      ? route.fulfill({ body: 'corrupt' })
      : route.fulfill({
          path: 'dictionaries/' + route.request().url().split('/').at(-1),
          contentType: 'application/octet-stream'
        })
  })
  const tap = (name) => p.getByRole('button', { name, exact: true }).tap()
  await p.goto(server.resolvedUrls.local[0])
  await tap('Settings')
  await p.getByText('Dictionaries', { exact: true }).tap()
  const download = p.getByRole('button', { name: /Download English/ })
  await download.tap()
  await p.getByRole('alert').waitFor()
  await download.tap()
  await p.getByText('Remove English dictionary').waitFor()
  await p.reload()
  await p.locator('.hero').tap()
  await p.waitForFunction(() => document.querySelector('footer')?.innerText.includes('%'))
  await p.context().setOffline(true)
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await tap('Night mode')
    await p.evaluate(() => {
      const doc = document.querySelector('foliate-view').renderer.getContents()[0].doc
      const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        const node = walker.currentNode
        const i = node.textContent.indexOf('road')
        if (i < 0) continue
        doc.getSelection().setBaseAndExtent(node, i, node, i + 4)
        return
      }
      throw Error('fixture missing')
    })
    await tap('Define')
    await p.locator('.dictionary em').first().waitFor()
    assert.equal(await p.locator('dialog strong').first().innerText(), 'road')
    assert.equal(
      await p
        .locator('.dictionary-options [aria-pressed=true]')
        .evaluate((el) => getComputedStyle(el).backgroundColor),
      'rgba(0, 0, 0, 0)'
    )
    assert.equal(requests.length, 2)
    assert(requests.every((u) => u.endsWith('/dictionaries/en-v1.gz')))
    assert.equal(
      await p.locator('.dictionary').evaluate((el) => getComputedStyle(el).display),
      'block'
    )
    await p.screenshot({ path: '.cache/definition-' + theme + '.png' })
    await tap('Close')
    await p.locator('dialog').waitFor({ state: 'detached' })
  }
  await p.context().setOffline(false)
  await p.reload()
  await tap('Settings')
  await p.getByText('Dictionaries', { exact: true }).tap()
  await tap('Remove English dictionary')
  await download.waitFor()
  for (const [language, name, word] of [
    ['Français', 'French', 'livre'],
    ['العربية', 'Arabic', 'كِتَاب']
  ]) {
    await p.locator('.dictionary-options').getByText(language).tap()
    await p.getByRole('button', { name: new RegExp('Download ' + name) }).tap()
    await p.getByText('Remove ' + name + ' dictionary').waitFor()
    await p.reload()
    await p.locator('.hero').tap()
    await p.waitForFunction(() => document.querySelector('footer')?.innerText.includes('%'))
    await p.context().setOffline(true)
    const before = requests.length
    await p.evaluate((word) => {
      const doc = document.querySelector('foliate-view').renderer.getContents()[0].doc
      const node = doc.createTextNode(word)
      doc.body.prepend(node)
      doc.getSelection().setBaseAndExtent(node, 0, node, word.length)
    }, word)
    await tap('Define')
    await p.locator('.dictionary em').first().waitFor()
    assert.match(await p.locator('.dictionary p').first().innerText(), /\bbook\b/)
    assert.equal(requests.length, before)
    await p.context().setOffline(false)
    await p.reload()
    await tap('Settings')
    await p.getByText('Dictionaries', { exact: true }).tap()
    await p.locator('.dictionary-options').getByText(language).tap()
    await tap('Remove ' + name + ' dictionary')
    await p.getByRole('button', { name: new RegExp('Download ' + name) }).waitFor()
  }
  console.log('PASS corrupt download, retry, offline lookup, return to reader and removal')
} finally {
  await browser.close()
  server.httpServer.close()
}
