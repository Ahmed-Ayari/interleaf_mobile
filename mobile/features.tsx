import { Classics } from './Classics'
import { deviceData } from './deviceData'
import { searchCatalog, isbnKey, metadata, useCatalogCover, type Result } from './catalog'
import { Sheet, Format } from './organize'
import { Report } from './Report'
import { t, prefs, change } from './preferences'
import { SearchField } from './SearchField'
import { useRef, useEffect } from 'react'
import { useState } from 'react'
import { BookOpen, ChevronDown, ChevronRight, Clock3 } from 'lucide-react'
import type { Book } from './main'

import { day, seconds } from './readingTime'
export function Activity({ books }: { books: Book[] }) {
  const [goal, set] = useState(Number(deviceData.getItem('goal') || 15))
  const [report, openReport] = useState(false)
  const [more, expand] = useState(false)
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - 6 + i)
    return d
  })
  const today = seconds(week[6])
  return (
    <>
      <aside className="activity">
        <button onClick={() => expand(!more)} aria-expanded={more}>
          <Clock3 size={19} />
          <div>
            <strong>{t('Today’s reading')}</strong>
            <span>
              {Math.floor(today / 60)} {t('min', 'د')} {Math.floor(today % 60)} {t('sec', 'ث')} ·{' '}
              {goal} {t('min goal', 'د هدف اليوم')}
            </span>
          </div>
          {!more && (
            <div className="week" aria-hidden="true">
              {week.map((d) => (
                <i
                  key={day(d)}
                  style={{ height: Math.min(34, 4 + (30 * seconds(d)) / (goal * 60)) }}
                />
              ))}
            </div>
          )}
          {more ? <ChevronDown size={20} /> : <ChevronRight size={20} />}
        </button>
        {more && (
          <div className="activityMore">
            <h2>{t('Last seven days')}</h2>
            <div className="days">
              {week.map((d) => (
                <div key={day(d)}>
                  {d.toLocaleDateString(prefs().language, { weekday: 'short' })}
                  <strong>
                    {seconds(d) > 0 && seconds(d) < 60 ? '<1' : Math.floor(seconds(d) / 60)}
                    {t('m', 'د')}
                  </strong>
                </div>
              ))}
            </div>
            <label>
              {t('Daily goal')}
              <select
                value={goal}
                onChange={(e) => {
                  set(Number(e.target.value))
                  deviceData.setItem('goal', e.target.value)
                }}
              >
                {[5, 10, 15, 20, 30, 45, 60].map((n) => (
                  <option key={n} value={n}>
                    {n} {t('minutes')}
                  </option>
                ))}
              </select>
            </label>
            <button className="report-link" onClick={() => openReport(true)}>
              {t('Reading report', 'تقرير القراءة')}
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </aside>
      {report && <Report books={books} close={() => openReport(false)} goal={goal} />}
    </>
  )
}

function Thumbnail({ hit }: { hit: Result }) {
  const [failed, fail] = useState(false)
  const src = useCatalogCover(hit.cover_i)
  return (
    <span className="catalog-thumb" aria-hidden="true">
      {src && !failed ? (
        <img
          referrerPolicy="no-referrer"
          loading="lazy"
          src={src}
          onError={() => fail(true)}
          alt=""
        />
      ) : (
        <BookOpen />
      )}
    </span>
  )
}

function Preview({
  hit,
  close,
  children
}: {
  hit: Result
  close: () => void
  children: React.ReactNode
}) {
  const [description, describe] = useState<string>()
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 9000)
    let active = true
    async function load() {
      if (!prefs().online || !/^\/works\/OL\d+W$/.test(hit.key)) return ''
      const res = await fetch('https://openlibrary.org' + hit.key + '.json', {
        signal: controller.signal,
        credentials: 'omit'
      })
      if (!res.ok) return ''
      const { description: d } = await res.json()
      const text = typeof d === 'string' ? d : d?.value
      return typeof text === 'string' ? text.trim().slice(0, 4000) : ''
    }
    load()
      .catch(() => '')
      .then((text) => {
        if (active) describe(text)
      })
      .finally(() => clearTimeout(timer))
    return () => {
      active = false
      clearTimeout(timer)
      controller.abort()
    }
  }, [hit.key])
  return (
    <Sheet title={t('Book preview', 'معاينة الكتاب')} close={close}>
      <div className="catalog-preview">
        <div className="preview-heading">
          <Thumbnail hit={hit} />
          <div>
            <strong dir="auto">{hit.title}</strong>
            <p dir="auto">{hit.author_name?.join(', ') || t('Unknown author')}</p>
            {hit.first_publish_year && (
              <small>
                {t('First published', 'النشر الأول')} · {hit.first_publish_year}
              </small>
            )}
            {hit.isbn && <small dir="ltr">ISBN {hit.isbn}</small>}
          </div>
        </div>
        {children}
        <div className="topics">
          {hit.subjects.slice(0, 4).map((topic) => (
            <span key={topic} dir="auto">
              {topic}
            </span>
          ))}
        </div>
        <div className="synopsis" role="status" dir="auto">
          {description === undefined ? (
            t('Loading description…', 'تحميل الوصف…')
          ) : description ? (
            <Format text={description} />
          ) : (
            t('No description available.', 'لا يوجد وصف متاح.')
          )}
        </div>
        <small>Open Library</small>
      </div>
    </Sheet>
  )
}
const norm = (v: string) => v.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ')
const suggestionsCache = new Map<string, { until: number; results: Promise<Result[]> }>()
function Suggestions({
  books,
  related,
  inspect
}: {
  books: Book[]
  related?: Book
  inspect: (h: Result) => void
}) {
  const [results, set] = useState<Result[]>([])
  const [failed, fail] = useState(false)
  const [retry, refresh] = useState(0)
  const enabled = prefs().recommendations
  const weight = (b: Book) =>
    (b.rating || 0) * 2 +
    Number(!!b.marked) * 3 +
    Number(b.status === 'Finished') * 2 +
    Number(!!b.cfi)
  const candidates = related
    ? [related]
    : books
        .filter(
          (b) =>
            b.id.length > 1 &&
            b.status !== 'Dropped' &&
            (!b.rating || b.rating >= 3) &&
            weight(b) > 0
        )
        .sort((a, b) => weight(b) - weight(a) || b.time - a.time)
  const subject = (b: Book) =>
    b.subjects?.find(
      (v) =>
        v.trim() &&
        v.length <= 70 &&
        !/^(fiction|books|general|nonfiction|literature)$/i.test(v.trim())
    )
  const seed = candidates.find(
    (b) => subject(b) || (b.author && b.author !== 'Unknown author' && b.author.length <= 80)
  )
  const topic = seed && subject(seed)
  const term = topic || seed?.author
  const field = topic ? 'subject' : 'author'
  useEffect(() => {
    set([])
    fail(false)
    if (!enabled || !term) return
    let live = true
    const key = field + ':' + norm(term)
    let entry = suggestionsCache.get(key)
    if (!entry || entry.until < Date.now()) {
      if (suggestionsCache.size >= 20)
        suggestionsCache.delete(suggestionsCache.keys().next().value!)
      entry = { until: Date.now() + 3600000, results: searchCatalog(term, field) }
      suggestionsCache.set(key, entry)
    }
    entry.results
      .then((rows) => {
        if (live) set(rows)
      })
      .catch(() => {
        suggestionsCache.delete(key)
        if (live) fail(true)
      })
    return () => {
      live = false
    }
  }, [enabled, field, term, retry])
  if (!seed)
    return enabled && !related ? (
      <p>
        {t(
          'Add a book with an author or subject to get suggestions.',
          'أضف كتابًا بمؤلف أو موضوع للحصول على اقتراحات.'
        )}
      </p>
    ) : null
  if (!enabled)
    return (
      <details className="suggest-opt">
        <summary>{t('Personalize suggestions', 'تخصيص الاقتراحات')}</summary>
        <p>
          {t(
            'Send one subject or author to Open Library when you visit Discover or book details. Interleaf ranks results on your device. Turn off suggestions in Settings → Privacy.',
            'إرسال موضوع أو مؤلف إلى Open Library عند فتح الاستكشاف أو تفاصيل الكتاب. تُرتّب النتائج محليًا ويمكن تعطيلها من إعدادات الخصوصية.'
          )}
        </p>
        <button className="add" onClick={() => change({ recommendations: true })}>
          {t('Enable suggestions', 'تفعيل الاقتراحات')}
        </button>
      </details>
    )
  if (failed)
    return (
      <button className="suggest-retry" onClick={() => refresh(retry + 1)}>
        {t('Retry book suggestions', 'إعادة محاولة تحميل الاقتراحات')}
      </button>
    )
  const seen = new Set(books.map((b) => norm(b.title)))
  const topics = new Set((seed.subjects || []).map(norm))
  const authors = new Set(candidates.map((b) => norm(b.author)))
  const score = (r: Result) =>
    r.subjects.filter((v) => topics.has(norm(v))).length +
    Number(r.author_name?.some((a) => authors.has(norm(a)))) * 3
  const picks = results
    .filter((r) => {
      const title = norm(r.title)
      if (
        seen.has(title) ||
        books.some(
          (b) => b.catalogWork === r.key || (r.isbn && b.isbn && isbnKey(b.isbn) === r.isbn)
        )
      )
        return false
      seen.add(title)
      return true
    })
    .sort((a, b) => score(b) - score(a))
    .slice(0, 6)
  if (!picks.length) return null
  return (
    <div className="suggestions">
      <h2>
        {related ? t('Similar books', 'كتب مشابهة') : t('Inspired by', 'مستوحاة من') + ' '}{' '}
        {!related && <bdi>{seed.title}</bdi>}
      </h2>
      <div>
        {picks.map((hit) => (
          <button key={hit.key} aria-haspopup="dialog" onClick={() => inspect(hit)}>
            <Thumbnail hit={hit} />
            <strong dir="auto">{hit.title}</strong>
            <small dir="auto">{hit.author_name?.join(', ') || t('Unknown author')}</small>
          </button>
        ))}
      </div>
    </div>
  )
}
export function Catalog({
  importBook,
  discover,
  related,
  books,
  show,
  read,
  add
}: {
  importBook?: (file: File, path: string) => Promise<boolean | undefined>
  discover?: boolean
  related?: Book
  books: Book[]
  show: (id: string) => void
  read: (book: Book) => void
  add: (book: Book) => Promise<void>
}) {
  const [preview, inspect] = useState<Result>()
  const [query, type] = useState(''),
    [hits, set] = useState<Result[]>([]),
    [message, status] = useState(''),
    [busy, wait] = useState(false)
  const request = useRef(0)
  const [adding, addingNow] = useState(false)
  function exact(h: Result, b: Book) {
    if (h.isbn && b.isbn) return isbnKey(b.isbn) === h.isbn
    if (h.edition && b.catalogEdition) return h.edition === b.catalogEdition
    return b.catalogWork === h.key
  }
  function existing(h: Result) {
    return (
      books.find((b) => exact(h, b)) ||
      books.find(
        (b) =>
          norm(b.title) === norm(h.title) &&
          (!h.author_name?.length || norm(b.author) === norm(h.author_name.join(', ')))
      )
    )
  }

  async function search() {
    if (busy || !prefs().online || !query.trim()) return
    const id = ++request.current
    wait(true)
    status('Searching…')
    set([])
    try {
      const docs = await searchCatalog(query)

      if (id !== request.current) return
      set(docs)
      status(docs.length ? '' : 'No books found.')
    } catch {
      if (id === request.current) status('Catalogue unavailable. You can still read offline.')
    } finally {
      if (id === request.current) wait(false)
    }
  }
  function actions(hit: Result, expanded = false) {
    const book = existing(hit)
    return book ? (
      <>
        {expanded && !exact(hit, book) && (
          <>
            <p>
              {t(
                'A similar title is in your library. Check the edition before adding another copy.',
                'يوجد عنوان مشابه في مكتبتك. تحقق من الطبعة قبل إضافة نسخة أخرى.'
              )}
            </p>
            <button className="collect" disabled={adding} onClick={() => collect(hit, true)}>
              {t('Add separate edition', 'إضافة طبعة منفصلة')}
            </button>
          </>
        )}
        {expanded && !book.manual && (
          <button className="add" onClick={() => read(book)}>
            {book.cfi ? t('Resume') : t('Start reading')}
          </button>
        )}
        <button className="collect" onClick={() => show(book.id)}>
          {t('View in library', 'عرض في المكتبة')}
        </button>
      </>
    ) : (
      <button className="collect" disabled={adding} onClick={() => collect(hit)}>
        {t('Add to Want to read', 'أضف إلى أريد قراءته')}
      </button>
    )
  }
  async function collect(h: Result, separate = false) {
    const found = existing(h)
    if (adding || (found && (!separate || exact(h, found)))) return
    addingNow(true)
    try {
      await add({
        id: 'manual-' + crypto.randomUUID(),
        manual: true,
        ...metadata(h),
        isbn: h.isbn,
        title: h.title.trim(),
        author: h.author_name?.join(', ') || 'Unknown author',
        status: 'Want to read',
        time: Date.now()
      })
    } catch {
      status(t('Could not save this book.', 'تعذّر حفظ الكتاب.'))
    } finally {
      addingNow(false)
    }
  }
  return (
    <>
      {!related && <h2>{t('Explore Open Library')}</h2>}
      {prefs().online ? (
        <>
          {!related && (
            <>
              {' '}
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void search()
                }}
              >
                <SearchField
                  label="Catalogue search"
                  placeholder={t('Title, author or ISBN', 'العنوان أو المؤلف أو الرقم الدولي')}
                  submit="Search"
                  busy={busy}
                  value={query}
                  onChange={(text) => {
                    request.current++
                    type(text)
                    set([])
                    status('')
                    wait(false)
                  }}
                />
              </form>
              <span className="catalogue-hint">
                {t(
                  'Searches go to Open Library. Covers load from its image servers.',
                  'يُرسل البحث إلى المكتبة المفتوحة وتُحمّل الأغلفة من خوادمها.'
                )}
              </span>
              <p role="status">{t(message)}</p>
              {hits.length > 0 && (
                <p className="record-hint">
                  {t(
                    'Adds book details only. Import an EPUB or PDF to read.',
                    'تُضاف بيانات الكتاب فقط. استورد ملف EPUB أو PDF للقراءة.'
                  )}
                </p>
              )}
              {hits.length > 0 && (
                <div className="catalog-grid">
                  {hits.map((h) => (
                    <div className="catalogue-result" key={h.key}>
                      <button className="inspect" onClick={() => inspect(h)} aria-haspopup="dialog">
                        <Thumbnail hit={h} />
                        <strong dir="auto">{h.title}</strong>
                        <span dir="auto">{h.author_name?.join(', ') || t('Unknown author')}</span>
                      </button>
                      {actions(h)}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          {(discover || related) && !query && (
            <Suggestions books={books} related={related} inspect={inspect} />
          )}
          {preview && (
            <Preview hit={preview} close={() => inspect(undefined)}>
              {actions(preview, true)}
              {importBook && (!existing(preview) || existing(preview)?.manual) && (
                <Classics match={preview} books={books} read={read} importBook={importBook} />
              )}
              {!existing(preview) && (
                <small>{t('Saves book details only.', 'يتم حفظ بيانات الكتاب فقط.')}</small>
              )}
              {message && <p role="alert">{t(message)}</p>}
            </Preview>
          )}
        </>
      ) : (
        <p>{t('Online lookups are off in Settings.', 'البحث عبر الإنترنت معطّل في الإعدادات.')}</p>
      )}
    </>
  )
}
