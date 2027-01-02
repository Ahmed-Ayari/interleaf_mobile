import { useState, useRef, useEffect, type ReactNode } from 'react'
import { ChevronRight, Trash2 } from 'lucide-react'
import { deviceData } from './deviceData'
import { Sheet } from './organize'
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
  const seen = new Set<string>()
  for (const entry of root.localName === 'entry' ? [root] : children(root, 'entry')) {
    const title = text(entry, 'title')
    const epub = link(entry, 'epub')
    const href = (epub || link(entry, 'browse'))?.href
    if (!title || !href || seen.has(href)) continue
    seen.add(href)
    const author = children(entry, 'author')
      .map((a) => text(a, 'name'))
      .join(', ')
    const by =
      author || (new URL(url).hostname === 'www.gutenberg.org' ? text(entry, 'content') : '')
    const format = epub?.format
    items.push({
      title,
      by: format ? [by, format.slice(0, 100)].filter(Boolean).join(' · ') : by,
      url: href,
      epub: !!epub
    })
  }
  return {
    url,
    title: text(root, 'title') || new URL(url).hostname,
    items,
    next: link(root, 'next')?.href
  }
}
type Page = ReturnType<typeof parse>

export function Opds({
  fetchFeed,
  stop,
  downloading,
  controls
}: {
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
  const top = useRef<HTMLParagraphElement>(null)
  const page = stack.at(-1)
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
    if (page) top.current?.scrollIntoView({ block: 'nearest' })
  }, [page])
  function save(list: Source[]) {
    deviceData.setItem(storage, JSON.stringify(list))
    setSources(list)
  }
  async function load(raw: string, add = false) {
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
      const result = parse(response)
      if (add) {
        if (!result.items.length) throw Error()
        if (url !== gutenberg && !sources.some((s) => s.url === url))
          save([...sources, { title: result.title, url }])
        setInput('')
        connect(false)
      }
      setStack((old) => [...old, result])
    } catch {
      if (request.signal.aborted) return
      warn(
        t(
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
      <button disabled={disabled} onClick={() => load(gutenberg)}>
        Project Gutenberg <ChevronRight size={18} />
      </button>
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
      {!page && status}
      {page && (
        <Sheet
          title={page.title}
          close={() => {
            pending.current?.abort()
            if (disabled) stop()
            setStack([])
            warn('')
            type('')
          }}
        >
          <section className="opds">
            <p ref={top} dir="ltr">
              {new URL(page.url).host}
            </p>
            {stack.length > 1 && (
              <button
                disabled={disabled}
                onClick={() => {
                  warn('')
                  setStack(stack.slice(0, -1))
                }}
              >
                {t('Back')}
              </button>
            )}
            {page.url.startsWith(gutenberg) && (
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
            {page.items.map((item) => (
              <section key={item.url} className="classic-row">
                {item.epub ? (
                  <>
                    <strong dir="auto">{item.title}</strong>
                    <span dir="auto">{item.by}</span>
                    {controls(item.url, item.title)}
                  </>
                ) : (
                  <button className="opds-row" disabled={disabled} onClick={() => load(item.url)}>
                    <bdi>
                      {item.title}
                      {item.by && <small dir="auto">{item.by}</small>}
                    </bdi>
                    <ChevronRight size={18} />
                  </button>
                )}
              </section>
            ))}
            {page.next && (
              <button disabled={disabled} onClick={() => load(page.next!)}>
                {t('Next page', 'الصفحة التالية')}
              </button>
            )}
          </section>
        </Sheet>
      )}
    </section>
  )
}
