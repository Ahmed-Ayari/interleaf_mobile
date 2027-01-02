import { preview } from 'vite'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { makeEpub } from '../tests/helpers/epub.ts'
const server = await preview({
  build: { outDir: '.cache/test-dist' },
  preview: { host: '127.0.0.1' }
})
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage({
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true
  })
  p.setDefaultTimeout(4000)
  const epub = makeEpub({
    title: 'Catalog test',
    author: 'Test',
    chapters: ['<p>An imported chapter.</p>']
  })
  await p.route('**/mock.epub', (r) =>
    r.fulfill({ body: Buffer.from(epub), contentType: 'application/epub+zip' })
  )
  const feed = (content) =>
    '<feed xmlns="http://www.w3.org/2005/Atom"><title>Example feed</title>' + content + '</feed>'
  const entry =
    '<entry><title>Pride and Prejudice</title><content type="text">Jane Austen</content><link type="application/atom+xml;profile=opds-catalog" rel="subsection" href="/ebooks/1342.opds"/></entry>'
  const book = feed(
    '<entry><title>Example book</title><link type="application/epub+zip" rel="http://opds-spec.org/acquisition/open-access" href="1342.epub.noimages"/></entry>'
  )
  const custom = feed(
    entry +
      '<entry><title>Unsafe</title><link type="application/atom+xml" rel="subsection" href="http://other.org/"/></entry><link rel="next" href="?page=2"/>'
  )
  const captured = process.env.INTERLEAF_CACHED_OPDS
  const sample = (file, fallback) =>
    captured ? readFileSync('.cache/' + file + '.xml', 'utf8') : fallback
  await p.addInitScript(
    ({ home, details, search, custom, book, size }) => {
      const methods = (name, list) => ({
        name,
        methods: list.map((name) => ({ name, rtype: 'promise' }))
      })
      window.downloads = []
      window.Capacitor = {
        PluginHeaders: [
          methods('Classics', ['catalog', 'download', 'cancel', 'addListener', 'removeListener']),
          methods('Filesystem', ['getUri', 'stat', 'deleteFile'])
        ],
        nativePromise: async (_, method, opts) => {
          if (method === 'catalog') {
            const url = new URL(opts.url)
            if (url.hostname === 'www.gutenberg.org')
              return {
                url: url.href,
                xml: url.pathname.endsWith('1342.opds')
                  ? details
                  : url.searchParams.get('query') === 'austen'
                    ? search
                    : home
              }
            return {
              url: url.href,
              xml: url.pathname === '/broken' ? '<!DOCTYPE x><x/>' : url.search ? book : custom
            }
          }
          if (method === 'download') {
            window.downloads.push(opts)
            if (window.downloads.length === 1) throw Error('offline')
            return { path: 'incoming-123.epub' }
          }
          if (method === 'getUri') return { uri: '/mock.epub' }
          if (method === 'stat') return { size }
          return {}
        }
      }
    },
    {
      home: sample('gutenberg', custom),
      details: sample('book', book),
      search: sample('opds-search', feed(entry)),
      custom,
      book,
      size: epub.length
    }
  )
  const tap = (name) => p.getByRole('button', { name, exact: true }).tap()
  const sources = async () => {
    await p.locator('.hero').waitFor()
    await p.evaluate(() => {
      window.Capacitor.isNativePlatform = () => true
    })
    await tap('Settings')
    await p.getByText('Book sources').tap()
  }
  await p.goto(server.resolvedUrls.local[0])
  await sources()
  await p.getByText('Connect OPDS catalog').tap()
  const input = p.getByLabel('Catalog URL')
  await input.fill('https://example.org/broken')
  await tap('Connect')
  await p.getByRole('alert').waitFor()
  await input.fill('https://example.org/catalog')
  await tap('Connect')
  await p.getByText('Example feed', { exact: true }).first().waitFor()
  await tap('Back')
  await tap('Discover')
  await tap('Downloads')
  await p.locator('.source-choice select').selectOption('https://example.org/catalog')
  await tap('Load more')
  await p.getByText('Example book').waitFor()
  assert.equal(await p.getByText('Unsafe').count(), 0)
  await p.reload()
  await sources()
  p.once('dialog', (d) => d.accept())
  await tap('Remove catalog Example feed')
  await tap('Back')
  await tap('Discover')
  await p.route('https://openlibrary.org/**', (route) =>
    route.fulfill({
      json: {
        docs: [
          { key: 'a', title: 'Pride and Prejudice', author_name: ['Jane Austen'] },
          { key: 'b', title: 'Pride and Prejudice', author_name: ['Different author'] }
        ]
      }
    })
  )
  await p.getByLabel('Catalogue search').fill('Pride')
  await tap('Search')
  await p.locator('.inspect').first().tap()
  await tap('Check Project Gutenberg')
  await p.getByText(/Matching title and author/).waitFor()
  assert.equal(await p.evaluate(() => window.downloads.length), 0)
  await tap('Close')
  await p.locator('.inspect').last().tap()
  await tap('Check Project Gutenberg')
  await p.getByText(/No unambiguous/).waitFor()
  await tap('Close')
  await tap('Downloads')
  await p.getByLabel('Search Gutenberg').fill('austen')
  await tap('Search')
  await p.getByRole('button', { name: 'Back', exact: true }).waitFor()
  await p.screenshot({ path: '.cache/catalog-search.png' })
  assert(
    await p
      .locator('.catalog-browser')
      .last()
      .evaluate((el) => el.scrollWidth <= el.clientWidth)
  )
  await p
    .getByRole('button', { name: /^Pride and Prejudice/ })
    .first()
    .tap()
  await p.locator('.edition-info').waitFor()
  await p.screenshot({ path: '.cache/b4edition.png' })
  assert.equal(await p.getByLabel('Search Gutenberg').count(), 0)
  if (captured) {
    await tap('Read more')
    await p
      .locator('.edition-info')
      .getByText(/Elizabeth Bennet/)
      .waitFor()
    await tap('Show less')
  }
  await tap('Back')
  assert.equal(await p.getByLabel('Search Gutenberg').inputValue(), 'austen')
  await p
    .getByRole('button', { name: /^Pride and Prejudice/ })
    .first()
    .tap()
  await p.getByRole('button', { name: 'Download book', exact: true }).first().tap()
  await tap('Retry')
  await p.waitForFunction(() => document.querySelector('article footer')?.innerText.includes('%'))
  assert.deepEqual(await p.evaluate(() => window.downloads[1]), {
    url: 'https://www.gutenberg.org/ebooks/1342.epub.noimages',
    catalog: true
  })
  await tap('Back to library')
  await p.getByText('Catalog test', { exact: true }).first().waitFor()
  console.log('PASS OPDS add, rejection, paging, removal, search, retry and EPUB import')
} finally {
  await browser.close()
  server.httpServer.close()
}
