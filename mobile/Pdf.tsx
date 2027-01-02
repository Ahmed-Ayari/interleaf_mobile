import { useEffect, useRef, useState, useLayoutEffect } from 'react'
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Search,
  List,
  Settings2,
  NotebookPen
} from 'lucide-react'
import {
  getDocument,
  GlobalWorkerOptions,
  TextLayer,
  PDFDataRangeTransport,
  type PDFDocumentProxy
} from 'pdfjs-dist/legacy/build/pdf.mjs'
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import type { Book, Place } from './main'
import { Sheet } from './organize'
import { t, prefs } from './preferences'
import { deviceData } from './deviceData'
import { useReadingTime } from './readingTime'
import { Definition } from './Dictionary'
import { SearchField } from './SearchField'
import './pdf.css'
GlobalWorkerOptions.workerSrc = worker
type Source = {
  size: number
  slice(start: number, end: number): { arrayBuffer(): Promise<ArrayBuffer> }
}
const passwords = new Map<string, string>()
async function load(file: Source, id: string) {
  const chunk = 262144
  const initial = new Uint8Array(await file.slice(0, Math.min(chunk, file.size)).arrayBuffer())
  const range = new PDFDataRangeTransport(file.size, initial)
  let fail!: (e: unknown) => void
  const failure = new Promise<never>((_, reject) => {
    fail = reject
  })
  range.requestDataRange = (begin, end) => {
    void file
      .slice(begin, end)
      .arrayBuffer()
      .then((data) => range.onDataRange(begin, new Uint8Array(data)))
      .catch(fail)
  }
  const task = getDocument({
    range,
    rangeChunkSize: chunk,
    disableAutoFetch: true,
    disableStream: true,
    isEvalSupported: false,
    enableXfa: false,
    useWasm: false,
    useSystemFonts: true,
    password: passwords.get(id),
    cMapUrl: new URL('/cmaps/', location.href).href,
    cMapPacked: true,
    standardFontDataUrl: new URL('/standard_fonts/', location.href).href
  })
  task.onPassword = (supply: (pass: string) => void) => {
    const pass = prompt(t('PDF password', 'كلمة مرور PDF'))
    if (pass === null) {
      fail(Error('cancelled'))
      return
    }
    passwords.set(id, pass)
    supply(pass)
  }
  try {
    return await Promise.race([task.promise, failure])
  } catch (e) {
    passwords.delete(id)
    await task.destroy()
    throw e
  }
}
export async function pdfInfo(file: File, id: string) {
  const pdf = await load(file, id)
  try {
    const { info } = await pdf.getMetadata()
    const data = info as Record<string, string>
    const page = await pdf.getPage(1)
    const view = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: 420 / Math.max(view.width, view.height) })
    const canvas = document.createElement('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    await page.render({ canvas, viewport }).promise
    return {
      title: data.Title,
      author: data.Author,
      subject: data.Subject ? [data.Subject] : [],
      cover: canvas.toDataURL('image/jpeg', 0.8)
    }
  } finally {
    await pdf.destroy()
  }
}
function number(cfi?: string) {
  return Math.max(1, Number(cfi?.split(':')[1]) || 1)
}
function Page({
  pdf,
  n,
  width,
  places,
  query
}: {
  pdf: PDFDocumentProxy
  n: number
  width: number
  places: Place[]
  query: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, set] = useState(false)
  const [error, warn] = useState(false)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => set(e.isIntersecting), {
      rootMargin: '150px',
      root: ref.current!.parentElement
    })
    io.observe(ref.current!)
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    if (!visible || !width) return
    const el = ref.current!
    let stale = false,
      cancel = () => {}
    const canvas = document.createElement('canvas')
    const text = document.createElement('div')
    text.className = 'textLayer'
    el.prepend(canvas, text)
    async function paint() {
      const page = await pdf.getPage(n)
      if (stale) return
      const view = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: width / view.width })
      el.style.aspectRatio = view.width + ' / ' + view.height
      const dpr = Math.min(
        window.devicePixelRatio,
        Math.sqrt(4000000 / (viewport.width * viewport.height)),
        4096 / Math.max(viewport.width, viewport.height)
      )
      canvas.width = Math.ceil(width * dpr)
      canvas.height = Math.ceil(viewport.height * dpr)
      text.style.setProperty('--total-scale-factor', String(viewport.scale * page.userUnit))
      const task = page.render({ canvas, viewport, transform: [dpr, 0, 0, dpr, 0, 0] })
      const layer = new TextLayer({
        container: text,
        viewport,
        textContentSource: page.streamTextContent()
      })
      cancel = () => {
        task.cancel()
        layer.cancel()
      }
      await Promise.all([task.promise, layer.render()])
      if (!stale && query)
        for (const span of text.querySelectorAll('span'))
          if (span.textContent?.toLowerCase().includes(query.toLowerCase()))
            span.classList.add('found')
    }
    warn(false)
    void paint().catch(() => {
      if (!stale) warn(true)
    })
    return () => {
      stale = true
      cancel()
      canvas.remove()
      text.remove()
      canvas.width = 0
    }
  }, [pdf, n, width, visible, query])
  return (
    <div ref={ref} data-page={n} className="pdf-page" style={{ width }}>
      {error && (
        <p role="alert">
          {t('Cannot render page', 'تعذر عرض الصفحة')} {n}
        </p>
      )}
      {places
        .filter((p) => p.color && number(p.cfi) === n)
        .flatMap((p) =>
          (p.cfi.split(':')[3] || '').split(';').map((r, i) => {
            const [x, y, w, h] = r.split(',').map(Number)
            if (![x, y, w, h].every((k) => k >= 0 && k <= 101)) return null
            return (
              <i
                key={p.date + '-' + i}
                style={{
                  left: x + '%',
                  top: y + '%',
                  width: w + '%',
                  height: h + '%',
                  background: p.color
                }}
              />
            )
          })
        )}
    </div>
  )
}

export function Pdf({
  book,
  source,
  save,
  exit
}: {
  book: Book
  source: () => Promise<Source>
  save: (b: Book) => void
  exit: () => void
}) {
  const [pdf, ready] = useState<PDFDocumentProxy>(),
    [error, warn] = useState(false)
  const [page, setPage] = useState(number(book.cfi)),
    [zoom, scale] = useState(1),
    [width, resize] = useState(0)
  const [scroll, flow] = useState(deviceData.getItem('pdf-flow') === 'scroll')
  const [panel, show] = useState(''),
    [query, type] = useState(''),
    [term, find] = useState(''),
    [note, write] = useState('')
  const [results, list] = useState<number[]>([]),
    [busy, wait] = useState(false),
    [outline, toc] = useState<{ title: string; page: number }[]>([])
  const [selection, pick] = useState<{ text: string; cfi: string }>()
  const [places, record] = useState(book.places || [])
  const current = useRef(book),
    container = useRef<HTMLDivElement>(null)
  const y = useRef(Number(book.cfi?.split(':')[2]) || 0)
  const touch = useRef({ x: 0, y: 0, d: 0, z: 1 })
  const total = pdf?.numPages || 1
  useReadingTime(!!pdf && prefs().tracking, book.id)
  useEffect(() => {
    let stale = false,
      doc: PDFDocumentProxy | undefined
    source()
      .then((file) => load(file, book.id))
      .then(async (d) => {
        if (stale) {
          void d.destroy()
          return
        }
        doc = d
        ready(d)
        const chapters: { title: string; page: number }[] = []
        async function walk(items: Awaited<ReturnType<typeof d.getOutline>>) {
          for (const item of items || []) {
            if (stale || chapters.length >= 500) return
            const dest =
              typeof item.dest === 'string' ? await d.getDestination(item.dest) : item.dest
            if (dest?.length) {
              const i = typeof dest[0] === 'number' ? dest[0] : await d.getPageIndex(dest[0])
              chapters.push({ title: item.title, page: i + 1 })
            }
            if (item.items) await walk(item.items)
          }
        }
        try {
          await walk(await d.getOutline())
          if (!stale) toc(chapters)
        } catch {}
      })
      .catch(() => {
        if (!stale) warn(true)
      })
    const ro = new ResizeObserver(() => resize(container.current?.clientWidth || 0))
    ro.observe(container.current!)
    return () => {
      stale = true
      ro.disconnect()
      passwords.delete(book.id)
      void doc?.destroy()
    }
  }, [])
  function persist(next = current.current.places) {
    const row = { ...current.current, places: next, time: Date.now() }
    current.current = row
    save(row)
  }
  function position(n: number, offset: number) {
    y.current = Math.max(0, Math.min(1, offset))
    setPage(n)
    const cfi = 'pdf:' + n + ':' + y.current.toFixed(4)
    if (cfi === current.current.cfi) return
    current.current = {
      ...current.current,
      cfi,
      positionAt: Date.now(),
      fraction: n === total ? 1 : (n - 1 + y.current) / total,
      status: current.current.status === 'Finished' ? 'Finished' : 'Reading'
    }
  }
  function jump(n: number, offset = 0) {
    if (!pdf) return
    n = Math.max(1, Math.min(Math.round(n) || 1, total))
    position(n, offset)
    const wrap = container.current!
    const el = wrap.querySelector<HTMLElement>('[data-page="' + n + '"]')
    wrap.scrollTop = el ? el.offsetTop + y.current * el.offsetHeight : 0
    wrap.scrollLeft = 0
  }
  useLayoutEffect(() => {
    if (pdf && width) jump(page, y.current)
  }, [pdf, width, scroll, zoom])
  useEffect(() => {
    if (!pdf) return
    let timer = 0
    const flush = () => {
      clearTimeout(timer)
      if (current.current.cfi) persist()
    }
    const wrap = container.current!
    function moved() {
      if (scroll) {
        const rect = wrap.getBoundingClientRect()
        const atEnd =
          wrap.scrollTop > 0 && wrap.scrollHeight - wrap.clientHeight - wrap.scrollTop <= 2
        const el = atEnd
          ? wrap.querySelector<HTMLElement>('[data-page="' + total + '"]')
          : document
              .elementFromPoint(
                rect.left + rect.width / 2,
                rect.top + Math.min(110, rect.height * 0.2)
              )
              ?.closest<HTMLElement>('[data-page]')
        if (el && wrap.contains(el))
          position(Number(el.dataset.page), (wrap.scrollTop - el.offsetTop) / el.offsetHeight)
      } else if (wrap.firstElementChild)
        position(page, wrap.scrollTop / wrap.firstElementChild.clientHeight)
      clearTimeout(timer)
      timer = window.setTimeout(flush, 500)
    }
    wrap.addEventListener('scroll', moved)
    document.addEventListener('visibilitychange', flush)
    return () => {
      wrap.removeEventListener('scroll', moved)
      document.removeEventListener('visibilitychange', flush)
      flush()
    }
  }, [pdf, page, scroll])
  useEffect(() => {
    function selected() {
      const sel = document.getSelection()
      const el = sel?.anchorNode?.parentElement?.closest<HTMLElement>('[data-page]')
      if (!sel?.rangeCount || !el || !sel.toString().trim()) {
        pick(undefined)
        return
      }
      const box = el.getBoundingClientRect()
      const rects = Array.from(sel.getRangeAt(0).getClientRects())
        .filter((r) => r.top >= box.top && r.bottom <= box.bottom + 1)
        .slice(0, 120)
        .map((r) =>
          [
            (r.left - box.left) / box.width,
            (r.top - box.top) / box.height,
            r.width / box.width,
            r.height / box.height
          ]
            .map((x) => (x * 100).toFixed(2))
            .join(',')
        )
        .join(';')
      pick({
        text: sel.toString().trim().slice(0, 4000),
        cfi:
          'pdf:' +
          el.dataset.page +
          ':' +
          Math.max(
            0,
            (sel.getRangeAt(0).getBoundingClientRect().top - box.top) / box.height
          ).toFixed(4) +
          ':' +
          rects
      })
    }
    document.addEventListener('selectionchange', selected)
    return () => document.removeEventListener('selectionchange', selected)
  }, [])
  useEffect(() => {
    if (!pdf || !term) return
    let stop = false
    const doc = pdf
    async function scan() {
      wait(true)
      list([])
      const matches: number[] = []
      for (let n = 1; n <= total && !stop; n++) {
        const items = (await (await doc.getPage(n)).getTextContent()).items
        if (
          items
            .map((i) => ('str' in i ? i.str : ''))
            .join(' ')
            .toLowerCase()
            .includes(term.toLowerCase())
        )
          matches.push(n)
      }
      if (!stop) list(matches)
    }
    void scan()
      .catch(() => {
        if (!stop) list([])
      })
      .finally(() => {
        if (!stop) wait(false)
      })
    return () => {
      stop = true
    }
  }, [term, pdf])
  function mark(text: string, cfi: string, color?: string) {
    const duplicate =
      text === title + ' ' + page && !color
        ? places.find((p) => number(p.cfi) === page && p.text === text)
        : undefined
    const next = duplicate
      ? places.filter((p) => p !== duplicate)
      : [
          {
            id: crypto.randomUUID(),
            text,
            cfi,
            color,
            date: Date.now(),
            fraction: current.current.fraction || 0
          },
          ...places
        ]
    record(next)
    persist(next)
    document.getSelection()?.removeAllRanges()
    pick(undefined)
    show('')
    write('')
  }
  const size = Math.round(width * zoom),
    title = t('Page', 'صفحة')
  function setZoom(value: number) {
    scale(Math.min(4, Math.max(1, value)))
  }
  const distance = (s: React.TouchList) =>
    Math.hypot(s[1].clientX - s[0].clientX, s[1].clientY - s[0].clientY)
  return (
    <div className="pdf-reader">
      <header>
        <button aria-label={t('Back to library')} onClick={exit}>
          <ArrowLeft />
        </button>
        <strong dir="auto">{book.title}</strong>
        <button aria-label={t('Search')} onClick={() => show('search')}>
          <Search />
        </button>
        <button aria-label={t('Contents', 'المحتويات')} onClick={() => show('contents')}>
          <List />
        </button>
        <button aria-label={t('Reading style')} onClick={() => show('style')}>
          <Settings2 />
        </button>
      </header>
      <div
        ref={container}
        className="pdf-pages"
        dir="ltr"
        onDoubleClick={() => setZoom(zoom === 1 ? 2 : 1)}
        onTouchStart={(e) => {
          const a = e.touches[0]
          touch.current = {
            x: a.clientX,
            y: a.clientY,
            z: zoom,
            d: e.touches.length === 2 ? distance(e.touches) : 0
          }
        }}
        onTouchMove={(e) => {
          if (touch.current.d && e.touches.length === 2)
            setZoom((touch.current.z * distance(e.touches)) / touch.current.d)
        }}
        onTouchEnd={(e) => {
          const a = e.changedTouches[0],
            b = touch.current,
            dx = a.clientX - b.x
          if (
            !scroll &&
            !selection &&
            !b.d &&
            zoom === 1 &&
            Math.abs(dx) > Math.max(50, Math.abs(a.clientY - b.y) * 2)
          )
            jump(page + (dx < 0 ? 1 : -1))
        }}
      >
        {!pdf ? (
          <p role="status">
            {error ? t('Cannot open PDF.', 'تعذر فتح PDF.') : t('Loading…', 'جارٍ التحميل…')}
          </p>
        ) : (
          (scroll ? Array.from({ length: total }, (_, i) => i + 1) : [page]).map((n) => (
            <Page key={n} pdf={pdf} n={n} width={size} places={places} query={term} />
          ))
        )}
      </div>
      {selection && !panel && (
        <div className="pdf-selection" onPointerDown={(e) => e.preventDefault()}>
          <button onClick={() => mark(selection.text, selection.cfi, '#ffc229')}>
            {t('Highlight', 'تمييز')}
          </button>
          <button
            onClick={() => {
              write(selection.text)
              show('note')
            }}
          >
            {t('New note')}
          </button>
          <button onClick={() => show('define')}>{t('Define')}</button>
        </div>
      )}
      <footer>
        <button
          aria-label={t('Previous page', 'الصفحة السابقة')}
          disabled={page <= 1}
          onClick={() => jump(page - 1)}
        >
          <ChevronLeft />
        </button>
        <button onClick={() => show('contents')}>
          {page} / {total}
        </button>
        <button
          aria-label={t('Save page')}
          onClick={() => mark(title + ' ' + page, current.current.cfi || 'pdf:' + page)}
        >
          <Bookmark
            fill={
              places.some((p) => number(p.cfi) === page && p.text === title + ' ' + page)
                ? 'currentColor'
                : 'none'
            }
          />
        </button>
        <button aria-label={t('New note')} onClick={() => show('note')}>
          <NotebookPen />
        </button>
        <button
          aria-label={t('Next page', 'الصفحة التالية')}
          disabled={page >= total}
          onClick={() => jump(page + 1)}
        >
          <ChevronRight />
        </button>
      </footer>
      {panel === 'define' && <Definition text={selection?.text || note} close={() => show('')} />}
      {panel && panel !== 'define' && (
        <Sheet
          title={
            panel === 'search'
              ? t('Search')
              : panel === 'contents'
                ? t('Contents', 'المحتويات')
                : panel === 'style'
                  ? t('Reading style')
                  : t('New note')
          }
          close={() => show('')}
        >
          {panel === 'contents' && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  jump(Number(new FormData(e.currentTarget).get('page')))
                  show('')
                }}
              >
                <label>
                  {title}
                  <input
                    name="page"
                    type="number"
                    min="1"
                    max={total}
                    defaultValue={page}
                    required
                  />
                </label>
                <button>{t('Go', 'انتقال')}</button>
              </form>
              {outline.map((o, i) => (
                <button
                  key={i}
                  onClick={() => {
                    jump(o.page)
                    show('')
                  }}
                >
                  {o.title} · {o.page}
                </button>
              ))}
              {places
                .filter((p) => p.cfi.startsWith('pdf:'))
                .map((p) => (
                  <button
                    key={p.date}
                    onClick={() => {
                      jump(number(p.cfi), Number(p.cfi.split(':')[2]) || 0)
                      show('')
                    }}
                  >
                    {p.text.slice(0, 70)} · {number(p.cfi)}
                  </button>
                ))}
            </>
          )}
          {panel === 'style' && (
            <>
              <button
                aria-pressed={!scroll}
                onClick={() => {
                  flow(false)
                  deviceData.setItem('pdf-flow', 'pages')
                }}
              >
                {t('Pages', 'صفحات')}
              </button>
              <button
                aria-pressed={scroll}
                onClick={() => {
                  flow(true)
                  deviceData.setItem('pdf-flow', 'scroll')
                }}
              >
                {t('Vertical scroll', 'تمرير عمودي')}
              </button>
              <button onClick={() => setZoom(1)}>{t('Fit to width', 'ملاءمة العرض')}</button>
              <label>
                {t('Zoom', 'تكبير')} {Math.round(zoom * 100)}%{' '}
                <input
                  type="range"
                  min={1}
                  max={4}
                  step={0.1}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                />
              </label>
            </>
          )}
          {panel === 'note' && (
            <>
              <textarea
                aria-label={t('New note')}
                value={note}
                onChange={(e) => write(e.target.value)}
              />
              <button
                disabled={!note.trim()}
                onClick={() =>
                  mark(note.trim(), selection?.cfi || current.current.cfi || 'pdf:' + page)
                }
              >
                {t('Save to journal')}
              </button>
            </>
          )}
          {panel === 'search' && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  find(query.trim())
                }}
              >
                <SearchField
                  label="Search"
                  placeholder={t('Search')}
                  value={query}
                  submit="Search"
                  onChange={(v) => {
                    type(v)
                    if (!v) find('')
                  }}
                />
              </form>
              {busy ? (
                <p>{t('Searching…')}</p>
              ) : term && !results.length ? (
                <p>{t('No results', 'لا نتائج')}</p>
              ) : (
                results.map((n) => (
                  <button
                    key={n}
                    onClick={() => {
                      jump(n)
                      show('')
                    }}
                  >
                    {title} {n}
                  </button>
                ))
              )}
            </>
          )}
        </Sheet>
      )}
    </div>
  )
}
