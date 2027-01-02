import { useState, useRef, useEffect, useLayoutEffect, type ReactNode } from 'react'
import { ArrowLeft, ChevronRight, Trash2 } from 'lucide-react'
import { deviceData } from './deviceData'
import type { Result } from './catalog'
import { prefs, t } from './preferences'
import { SearchField } from './SearchField'

const gutenberg = 'https://www.gutenberg.org/ebooks/search.opds/'
const storage = 'opds-catalogs'
type Source = { title: string; url: string }
type Item = Source & { by: string; epub: boolean }
function address(value: string, base?: string) {
  if (!value.trim() || value.length > 4096) throw Error()
  const url = new URL(value, base)
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) throw Error()
  return url.href
}
function saved(): Source[] {
  try {
    const sources = JSON.parse(deviceData.getItem(storage) || '[]')
    return sources.filter((s: Source) => typeof s.title === 'string' && address(s.url) === s.url)
  } catch {
    return []
  }
}
function parse({ xml, url }: { xml: string; url: string }) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error()
  const root = new DOMParser().parseFromString(xml, 'application/xml').documentElement
  if (
    root.namespaceURI !== 'http://www.w3.org/2005/Atom' ||
    !['feed', 'entry'].includes(root.localName)
  )
    throw Error()
  const children = (el: Element, tag: string) =>
    Array.from(el.children).filter((c) => c.localName === tag)
  const text = (el: Element, tag: string) =>
    children(el, tag)[0]?.textContent?.trim().slice(0, 200) || ''
  function link(el: Element, rel: string) {
    for (const node of children(el, 'link')) {
      const relation = node.getAttribute('rel') || 'alternate'
      const mime = node.getAttribute('type')?.split(';')[0].trim()
      if (rel === 'epub') {
        if (
          !['application/epub+zip', 'application/pdf'].includes(mime || '') ||
          !/^https?:\/\/opds-spec\.org\/acquisition(?:\/open-access)?$/.test(relation)
        )
          continue
      } else if (rel === 'browse') {
        if (
          !['subsection', 'alternate', 'collection'].includes(relation) ||
          mime !== 'application/atom+xml'
        )
          continue
      } else if (relation !== rel) continue
      try {
        const href = address(node.getAttribute('href') || '', url)
        if (new URL(href).origin === new URL(url).origin)
          return { href, format: node.getAttribute('title')?.slice(0, 100) }
      } catch {
        continue
      }
    }
  }
  const items: Item[] = []
  let summary = ''
  const seen = new Set<string>()
  for (const entry of root.localName === 'entry' ? [root] : children(root, 'entry')) {
    const title = text(entry, 'title')
    const epub = link(entry, 'epub')
    const href = (epub || link(entry, 'browse'))?.href
    if (!title || !href || seen.has(href)) continue
    if (url.startsWith(gutenberg) && !epub && !/\/ebooks\/\d+\.opds$/.test(href)) continue
    seen.add(href)
    const author = children(entry, 'author')
      .map((a) => text(a, 'name'))
      .join(', ')
    const by =
      epub && new URL(url).hostname === 'www.gutenberg.org'
        ? ''
        : author || (new URL(url).hostname === 'www.gutenberg.org' ? text(entry, 'content') : '')
    if (epub && !summary) {
      const paragraphs = Array.from(
        entry.getElementsByTagNameNS('*', 'p'),
        (p) => p.textContent?.trim() || ''
      )
      summary = (
        paragraphs.find((p) => /^Summary:/i.test(p))?.replace(/^Summary:\s*/i, '') ||
        children(entry, 'summary')[0]?.textContent?.trim() ||
        ''
      ).slice(0, 4000)
    }
    const format = epub?.format
    items.push({
      title,
      by: format
        ? [by, format.slice(0, 100)].filter(Boolean).join(' · ')
        : by || (epub ? 'EPUB' : ''),
      url: href,
      epub: !!epub
    })
  }
  return {
    url,
    title: text(root, 'title') || new URL(url).hostname,
    items,
    summary,
    next: link(root, 'next')?.href
  }
}
type Page = ReturnType<typeof parse>

export function Opds({
  settings = false,
  match,
  fetchFeed,
  stop,
  downloading,
  controls
}: {
  settings?: boolean
  match?: Result
  fetchFeed: (url: string) => Promise<{ xml: string; url: string }>
  stop: () => void
  downloading: boolean
  controls: (url: string, title: string) => ReactNode
}) {
  const [sources, setSources] = useState(saved)
  const [input, setInput] = useState('')
  const [query, type] = useState('')
  const [stack, setStack] = useState<Page[]>([])
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const [connecting, connect] = useState(false)
  const pending = useRef<AbortController | null>(null)
  const counts = useRef(new Map<Page, number>())
  const positions = useRef(new Map<Page, number>())
  const [source, selectSource] = useState(gutenberg)
  const [showing, show] = useState(12)
  const [empty, noMatch] = useState(false)
  const browse = !settings && !match
  const page = stack.at(-1)
  const [expanded, expand] = useState(false)
  const edition = page?.url.match(/^https:\/\/www\.gutenberg\.org\/ebooks\/(\d+)\.opds$/)?.[1]
  useEffect(
    () => () => {
      if (pending.current) {
        pending.current.abort()
        stop()
      }
    },
    []
  )
  useEffect(() => {
    if (!browse) return
    void load(source)
  }, [source])
  useLayoutEffect(() => {
    if (!page || !browse) return
    expand(false)
    window.scrollTo(0, positions.current.get(page) || 0)
    type(new URL(page.url).searchParams.get('query') || '')
  }, [page])
  function back() {
    if (!page || stack.length < 2) return
    positions.current.delete(page)
    show(counts.current.get(stack.at(-2)!) || 12)
    counts.current.delete(page)
    setStack(stack.slice(0, -1))
    warn('')
  }
  function saveListPosition() {
    if (page) positions.current.set(page, window.scrollY)
  }
  function save(list: Source[]) {
    deviceData.setItem(storage, JSON.stringify(list))
    setSources(list)
  }
  async function load(raw: string, add = false, append = false) {
    if (pending.current || downloading || !prefs().online) return
    warn('')
    let url
    try {
      url = address(raw.trim())
    } catch {
      warn(
        t(
          'Enter an HTTPS catalog URL without login details.',
          'أدخل رابط فهرس HTTPS دون بيانات تسجيل الدخول.'
        )
      )
      return
    }
    const request = new AbortController()
    pending.current = request
    wait(true)
    try {
      const response = await fetchFeed(url)
      if (request.signal.aborted) return
      let result = parse(response)
      if (match) {
        const norm = (s: string) =>
          s
            .normalize('NFKC')
            .toLowerCase()
            .replace(/[^\p{L}\p{N}]+/gu, ' ')
            .trim()
        const hits = result.items.filter(
          (item) =>
            !item.epub &&
            norm(item.title) === norm(match.title) &&
            match.author_name?.some((author) => norm(author) === norm(item.by))
        )
        if (hits.length !== 1) {
          noMatch(true)
          return
        }
        result = parse(await fetchFeed(hits[0].url))
        if (request.signal.aborted) return
        result.items = result.items.filter((item) => item.epub)
        if (!result.items.length) {
          noMatch(true)
          return
        }
      }
      if (add) {
        if (!result.items.length) throw Error()
        if (url !== gutenberg && !sources.some((s) => s.url === url))
          save([...sources, { title: result.title, url }])
        setInput('')
        connect(false)
      }
      if (settings) return
      saveListPosition()
      if (append && page) {
        const combined = {
          ...page,
          next: result.next === raw ? undefined : result.next,
          items: [
            ...page.items,
            ...result.items.filter((i) => !page.items.some((p) => p.url === i.url))
          ]
        }
        positions.current.set(combined, window.scrollY)
        setStack([...stack.slice(0, -1), combined])
        show(showing + 12)
      } else {
        setStack((old) => [...old, result])
        if (page) counts.current.set(page, showing)
        show(12)
      }
    } catch {
      if (request.signal.aborted) return
      warn(
        !navigator.onLine
          ? t(
              'You’re offline. Reconnect to browse books.',
              'لا يوجد اتصال. اتصل بالإنترنت لتصفح الكتب.'
            )
          : new URL(url).origin === new URL(gutenberg).origin
            ? t(
                'Couldn’t reach Project Gutenberg. Try again shortly.',
                'تعذر الاتصال بمشروع غوتنبرغ. حاول بعد قليل.'
              )
            : t(
                'Cannot open this catalog. Check your connection and the OPDS 1 link.',
                'تعذر فتح الفهرس. تحقق من الاتصال ورابط OPDS 1.'
              )
      )
    } finally {
      pending.current = null
      wait(false)
    }
  }
  const status = busy ? (
    <p role="status">{t('Loading…', 'جارٍ التحميل…')}</p>
  ) : error ? (
    <p role="alert">{error}</p>
  ) : null
  const disabled = busy || downloading
  return (
    <section className="opds">
      {browse && (
        <>
          {' '}
          {sources.length ? (
            <label className="source-choice">
              {t('Book source', 'مصدر الكتب')}
              <select
                value={source}
                disabled={disabled}
                onChange={(e) => {
                  setStack([])
                  positions.current.clear()
                  selectSource(e.target.value)
                }}
              >
                {[{ title: 'Project Gutenberg', url: gutenberg }, ...sources].map((s) => (
                  <option value={s.url} key={s.url}>
                    {s.title}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <h2>Project Gutenberg</h2>
          )}
          {stack.length > 1 && (
            <button className="catalog-back" disabled={disabled} onClick={back}>
              <ArrowLeft size={20} aria-hidden />
              {t('Back')}
            </button>
          )}
        </>
      )}
      {match && !page && !empty && (
        <button
          disabled={disabled}
          onClick={() => load(gutenberg + '?query=' + encodeURIComponent(match.title))}
        >
          {t('Check Project Gutenberg', 'تحقق من مشروع غوتنبرغ')}
        </button>
      )}
      {empty && (
        <p>
          {t(
            'No unambiguous title and author match. Try Downloads.',
            'لا توجد مطابقة مؤكدة. جرّب التنزيلات.'
          )}
        </p>
      )}
      {settings && (
        <>
          {sources.map((s) => (
            <div key={s.url} className="source-row">
              <button disabled={disabled} onClick={() => load(s.url)}>
                <bdi>{s.title}</bdi>
                <small>{new URL(s.url).host}</small>
              </button>
              <button
                disabled={disabled}
                aria-label={t('Remove catalog', 'إزالة الفهرس') + ' ' + s.title}
                onClick={() => {
                  if (
                    confirm(
                      t(
                        'Remove this catalog? Downloaded books will stay in your library.',
                        'إزالة الفهرس؟ ستبقى الكتب المنزلة في مكتبتك.'
                      )
                    )
                  )
                    save(sources.filter((i) => i.url !== s.url))
                }}
              >
                <Trash2 size={18} />
              </button>
            </div>
          ))}
          <details open={connecting} onToggle={(e) => connect(e.currentTarget.open)}>
            <summary>{t('Connect OPDS catalog', 'ربط فهرس OPDS')}</summary>
            <label className="note-field">
              {t('Catalog URL', 'رابط الفهرس')}
              <input
                type="url"
                dir="ltr"
                maxLength={4096}
                autoComplete="off"
                value={input}
                onChange={(e) => {
                  setInput(e.target.value)
                  warn('')
                }}
                placeholder="https://…"
              />
            </label>
            <p>
              {t(
                'Public OPDS 1 feeds over HTTPS. The address is saved on this device.',
                'فهرس OPDS 1 عام عبر HTTPS. يُحفظ الرابط على هذا الجهاز.'
              )}
            </p>
            <button disabled={disabled || !input.trim()} onClick={() => load(input, true)}>
              {t('Connect', 'ربط')}
            </button>
          </details>
        </>
      )}
      {!page && status}
      {browse && !page && error && (
        <button onClick={() => load(source)}>{t('Retry', 'إعادة المحاولة')}</button>
      )}
      {page && (
        <div className="catalog-browser">
          {match && (
            <p>
              {t(
                'Matching title and author. Check the edition before downloading.',
                'العنوان والمؤلف متطابقان. تحقق من الطبعة قبل التنزيل.'
              )}
            </p>
          )}
          {browse && stack.length > 1 && <h3 dir="auto">{page.title}</h3>}
          {edition && (
            <div className="edition-info">
              <img
                alt=""
                referrerPolicy="no-referrer"
                onError={(e) => (e.currentTarget.hidden = true)}
                src={
                  'https://www.gutenberg.org/cache/epub/' +
                  edition +
                  '/pg' +
                  edition +
                  '.cover.medium.jpg'
                }
              />
              {page.summary && (
                <p dir="auto">
                  {expanded || page.summary.length <= 200
                    ? page.summary
                    : page.summary.slice(0, 200).replace(/\s+\S*$/, '') + '…'}
                  {page.summary.length > 200 && (
                    <>
                      {' '}
                      <button
                        className="summary-toggle"
                        aria-expanded={expanded}
                        onClick={() => expand(!expanded)}
                      >
                        {expanded ? t('Show less', 'عرض أقل') : t('Read more', 'اقرأ المزيد')}
                      </button>
                    </>
                  )}
                </p>
              )}
            </div>
          )}
          {browse && !edition && source === gutenberg && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (query.trim())
                  void load(gutenberg + '?query=' + encodeURIComponent(query.trim()))
              }}
            >
              <SearchField
                label={t('Search Gutenberg', 'البحث في غوتنبرغ')}
                placeholder={t('Title or author')}
                value={query}
                onChange={type}
                busy={disabled}
                submit="Search"
              />
            </form>
          )}
          {status}
          {!page.items.length && !busy && (
            <p>
              {t(
                'No compatible books or sections found.',
                'لم يتم العثور على كتب EPUB أو أقسام متوافقة.'
              )}
            </p>
          )}
          <div className={edition ? 'feed-grid editions' : 'feed-grid'}>
            {page.items.slice(0, showing).map((item) => (
              <section key={item.url} className="classic-row">
                {item.epub ? (
                  <>
                    {!edition && <strong dir="auto">{item.title}</strong>}
                    <span dir="auto">{item.by}</span>
                    {controls(item.url, item.title)}
                  </>
                ) : (
                  <button className="opds-row" disabled={disabled} onClick={() => load(item.url)}>
                    {/^https:\/\/www\.gutenberg\.org\/ebooks\/\d+\.opds$/.test(item.url) ? (
                      <img
                        className="feed-cover"
                        alt=""
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        src={
                          'https://www.gutenberg.org/cache/epub/' +
                          item.url.match(/(\d+)\.opds$/)![1] +
                          '/pg' +
                          item.url.match(/(\d+)\.opds$/)![1] +
                          '.cover.medium.jpg'
                        }
                        onError={(e) => (e.currentTarget.hidden = true)}
                      />
                    ) : null}
                    <bdi>
                      {item.title}
                      {item.by && <small dir="auto">{item.by}</small>}
                    </bdi>
                    <ChevronRight size={18} />
                  </button>
                )}
              </section>
            ))}
          </div>
          {(showing < page.items.length || page.next) && (
            <button
              disabled={disabled}
              onClick={() =>
                showing < page.items.length ? show(showing + 12) : load(page.next!, false, true)
              }
            >
              {t('Load more', 'تحميل المزيد')}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
