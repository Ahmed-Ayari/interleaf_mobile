import { deviceData } from './deviceData'
import { memberships, onShelf } from './shelves'
import {
  googleSearch,
  googleImage,
  searchCatalog,
  isbnKey,
  metadata,
  useCatalogCover,
  type Result
} from './catalog'
import { stateOf, Sheet, Format } from './organize'
import { Report } from './Report'
import { t, prefs } from './preferences'
import { SearchField } from './SearchField'
import { useRef, useMemo, useEffect } from 'react'
import { useState } from 'react'
import { BookOpen, Compass, ChevronDown, ChevronRight, Clock3 } from 'lucide-react'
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
                    {Math.floor(seconds(d) / 60)}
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
  const src = useCatalogCover(hit.cover_i) || (!failed && googleImage(hit.googleId))
  return (
    <span className="catalog-thumb" aria-hidden="true">
      {src ? (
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

function GoogleLink({ hit }: { hit: Result }) {
  return (
    <a
      className="books-link"
      target="_blank"
      rel="noopener noreferrer"
      href={'https://books.google.com/books?id=' + hit.googleId}
    >
      Google Books
    </a>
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
      if (hit.googleId) return hit.description || ''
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
            {hit.published && <small>{hit.published}</small>}{' '}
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
        {hit.googleId ? <GoogleLink hit={hit} /> : <small>Open Library</small>}
      </div>
    </Sheet>
  )
}
const norm = (v: string) => v.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ')

type Topic = { field: 'subject' | 'author'; text: string }
function subjects(book: Book | Result) {
  return Array.isArray(book.subjects)
    ? book.subjects.filter(
        (value): value is string =>
          typeof value === 'string' &&
          value.trim().length > 1 &&
          value.length <= 60 &&
          !/^(fiction|general|accessible book|protected daisy|in library|large type books|literature|translations into english)$/i.test(
            value
          )
      )
    : []
}
function sharedSubject(a: Book, b: Book | Result) {
  const names = new Set(subjects(a).map(norm))
  return subjects(b).find((name) => names.has(norm(name)))
}
function likedBook(b: Book) {
  return (
    stateOf(b) !== 'Dropped' &&
    (b.marked ||
      (b.rating || 0) >= 4 ||
      (stateOf(b) === 'Finished' && (!b.rating || b.rating >= 3)))
  )
}
const genrePattern =
  /^(science fiction|mystery|history|historical fiction|fantasy|space opera|biography|horror|romance|adventure|thrillers?|poetry|classic literature|detective fiction|philosophy|science|nonfiction|short stories|dystopias|psychology|art|travel|خيال علمي|روايات|تاريخ|شعر|فلسفة|science-fiction|fantastique|histoire|poésie)$/iu
function topicsFor(book: Book): Topic[] {
  const topics: Topic[] = subjects(book)
    .filter((text) => genrePattern.test(text))
    .slice(0, 3)
    .map((text) => ({ field: 'subject', text }))
  if (book.author && norm(book.author) !== 'unknown author')
    topics.push({ field: 'author', text: book.author })
  return topics
}
function dismissedKeys(): string[] {
  try {
    const keys = JSON.parse(deviceData.getItem('dismissed-works') || '[]')
    return Array.isArray(keys) ? keys : []
  } catch {
    return []
  }
}
function match(a: Book, b: Book) {
  if (memberships(a).some((name) => onShelf(b, name))) return 3
  if (norm(a.author) === norm(b.author) && !['', 'unknown author'].includes(norm(a.author)))
    return 2
  return sharedSubject(a, b) ? 1 : 0
}
export function Similar({
  children,
  book,
  books,
  show
}: {
  book: Book
  books: Book[]
  show: (id: string) => void
  children: React.ReactNode
}) {
  const [expanded, expand] = useState(false)
  const online = !!children && topicsFor(book).length > 0
  const related = books
    .filter((b) => b.id !== book.id && match(book, b) && stateOf(b) !== 'Dropped')
    .sort((a, b) => match(book, b) - match(book, a))
    .slice(0, 3)
  if (!related.length && !online) return null
  return (
    <>
      <h3>{t('Similar books', 'كتب مشابهة')}</h3>
      {related.map((b) => (
        <button
          key={b.id}
          className="entry"
          onClick={() => {
            show(b.id)
            window.scrollTo(0, 0)
          }}
        >
          <Compass />
          <div>
            <strong>{b.title}</strong>
            <span>
              {match(book, b) === 3
                ? t('Same shelf', 'نفس الرف')
                : match(book, b) === 2
                  ? t('Same author', 'نفس المؤلف')
                  : sharedSubject(book, b)}{' '}
              · {b.author === 'Unknown author' ? t(b.author) : b.author}
            </span>
          </div>
        </button>
      ))}
      {online &&
        (expanded || !related.length ? (
          children
        ) : (
          <button className="shelf-link" onClick={() => expand(true)}>
            {t('Find more', 'البحث عن المزيد')}
            <ChevronRight size={18} />
          </button>
        ))}
    </>
  )
}
export function Discover({
  children,
  seed,
  books,
  show,
  read,
  add
}: {
  books: Book[]
  show: (id: string) => void
  children?: React.ReactNode
  seed?: Book
  read: (book: Book) => void
  add: (book: Book) => Promise<void>
}) {
  const [topic, pick] = useState<Topic>()
  const [dismissed, dismiss] = useState(dismissedKeys)
  const [preview, inspect] = useState<Result>()
  const [google, provider] = useState(false)
  const [query, type] = useState(''),
    [hits, set] = useState<Result[]>([]),
    [message, status] = useState(''),
    [busy, wait] = useState(false)
  const request = useRef(0)
  const [adding, addingNow] = useState(false)
  const language = prefs().language
  const unread = useMemo(() => {
    if (seed) return []
    const liked = books.filter(likedBook)
    const topics = new Map<string, number>()
    for (const book of liked)
      for (const name of new Set(subjects(book).map(norm)))
        topics.set(name, (topics.get(name) || 0) + 1)
    const shelves = new Map<string, number>(),
      authors = new Map<string, number>()
    for (const b of liked) {
      const author = norm(b.author)
      if (author && author !== 'unknown author') authors.set(author, (authors.get(author) || 0) + 1)
      for (const name of memberships(b)) {
        const shelf = norm(name)
        shelves.set(shelf, (shelves.get(shelf) || 0) + 1)
      }
    }
    return books
      .filter((b) => !b.cfi && stateOf(b) === 'Want to read')
      .map((b) => {
        const self = b.marked || (b.rating || 0) >= 4 ? 1 : 0
        const shared = subjects(b).find((name) => (topics.get(norm(name)) || 0) > self)
        const affinity = memberships(b).some((name) => (shelves.get(norm(name)) || 0) > self)
          ? 3
          : (authors.get(norm(b.author)) || 0) > self
            ? 2
            : 0
        return {
          b,
          score: (b.marked ? 5 : 0) + affinity + (shared ? 1 : 0),
          reason: b.marked
            ? t('Saved by you', 'حفظته سابقًا')
            : affinity === 3
              ? t('From a shelf you like', 'من رف مفضل')
              : affinity === 2
                ? t('Author you liked', 'مؤلف أعجبك')
                : shared || ''
        }
      })
      .sort((x, y) => y.score - x.score)
  }, [books, language, seed])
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

  const choices = useMemo(() => {
    if (seed) return topicsFor(seed)
    const options = new Map<string, Topic>()
    for (const book of books.filter(likedBook)) {
      if (options.size >= 3) break
      for (const item of topicsFor(book)) if (options.size < 3) options.set(norm(item.text), item)
    }
    for (const text of ['Science fiction', 'Mystery', 'History', 'Fantasy', 'Biography'])
      options.set(norm(text), { field: 'subject', text })
    return [...options.values()]
  }, [books, seed])
  const recommended = useMemo(() => {
    if (!topic) return hits
    const seen = new Set(dismissed)
    const works = new Set(books.map((b) => b.catalogWork))
    const titles = new Set(books.map((b) => norm(b.title) + '|' + norm(b.author)))
    const liked = books.filter(likedBook)
    const favorites = new Set(liked.map((b) => norm(b.author)))
    const interests = new Set(liked.flatMap((b) => subjects(b).map(norm)))
    return hits
      .flatMap((hit) => {
        const identity =
          norm(hit.title) + '|' + norm(hit.author_name?.join(', ') || 'Unknown author')
        if (
          works.has(hit.key) ||
          titles.has(identity) ||
          seen.has(hit.key) ||
          seen.has(identity) ||
          existing(hit)
        )
          return []
        seen.add(hit.key)
        seen.add(identity)
        const score =
          (hit.author_name?.some((a) => favorites.has(norm(a))) ? 3 : 0) +
          subjects(hit).filter((name) => interests.has(norm(name))).length +
          (seed && sharedSubject(seed, hit) ? 2 : 0)
        return [{ hit, score }]
      })
      .sort((a, b) => b.score - a.score)
      .map((x) => x.hit)
  }, [topic, hits, dismissed, books, seed])
  async function search(selected?: Topic, useGoogle = false) {
    if (busy || !prefs().online || (!selected && !query.trim())) return
    const id = ++request.current
    provider(useGoogle)
    pick(selected)
    if (selected) type('')
    wait(true)
    status('Searching…')
    set([])
    try {
      const docs = useGoogle
        ? await googleSearch(query)
        : await searchCatalog(selected?.text || query, selected?.field)
      if (id !== request.current) return
      set(docs)
      status(docs.length ? '' : 'No books found.')
    } catch (e) {
      if (id === request.current)
        status(
          e instanceof Error && e.message === 'limit'
            ? t('Search limit reached. Try again in a minute.', 'بلغت حد البحث. حاول بعد دقيقة.')
            : 'Catalogue unavailable. You can still read offline.'
        )
    } finally {
      if (id === request.current) wait(false)
    }
  }
  if (seed && !choices.length) return null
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
        subjects:
          topic?.field === 'subject'
            ? [topic.text, ...h.subjects.filter((s) => norm(s) !== norm(topic.text))].slice(0, 12)
            : h.subjects,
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
  const localPicks = !seed && unread.length > 0 && (
    <>
      <h3>{unread[0].score ? t('Picked for you', 'مختارات لك') : t('Unread on your shelf')}</h3>
      {unread.slice(0, 4).map(({ b, reason }) => (
        <button key={b.id} className="entry" onClick={() => show(b.id)}>
          <Compass />
          <div>
            <strong>{b.title}</strong>
            <span>
              {b.author === 'Unknown author' ? t(b.author) : b.author}
              {reason ? ' · ' + reason : ''}
            </span>
          </div>
          <ChevronRight />
        </button>
      ))}
    </>
  )
  return (
    <>
      {!seed && !prefs().online && <h2>{t('Discover')}</h2>}
      {prefs().online ? (
        <>
          {!seed && (
            <>
              <h2>{t('Explore Open Library')}</h2>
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
                    provider(false)
                    pick(undefined)
                    type(text)
                    set([])
                    status('')
                    wait(false)
                  }}
                />
              </form>
              {query.trim().length >= 2 && query.trim().length <= 150 && (
                <div className="books-fallback">
                  <button disabled={busy} onClick={() => search(undefined, true)}>
                    {t('Search Google Books', 'البحث في Google Books')}
                  </button>
                  <img src="/poweredby.png" alt="Powered by Google" />
                  <small>
                    {t(
                      'Sends this search to Google Books via Vercel.',
                      'يرسل البحث إلى Google Books عبر Vercel.'
                    )}
                  </small>
                </div>
              )}
              {!google && (
                <span className="catalogue-hint">
                  {t(
                    'Searches go to Open Library. Covers load from its image servers.',
                    'يُرسل البحث إلى المكتبة المفتوحة وتُحمّل الأغلفة من خوادمها.'
                  )}
                </span>
              )}
              {google && <h3>{t('Google Books search results', 'نتائج بحث كتب Google')}</h3>}
            </>
          )}
          {(seed || !query) && (
            <details className="suggest-topics" open={!!seed}>
              <summary>
                {t('Explore by interest', 'استكشف حسب الاهتمام')}
                <ChevronRight aria-hidden="true" size={19} className="group-arrow" />
              </summary>
              <div>
                {choices.map((choice) => (
                  <button
                    type="button"
                    dir="auto"
                    key={choice.field + choice.text}
                    disabled={busy}
                    aria-pressed={topic?.text === choice.text && topic.field === choice.field}
                    onClick={() => search(choice)}
                  >
                    {choice.text}
                  </button>
                ))}
              </div>
              {dismissed.length > 0 && (
                <button
                  className="reset-suggestions"
                  onClick={() => {
                    dismiss([])
                    deviceData.removeItem('dismissed-works')
                  }}
                >
                  {t('Show hidden suggestions', 'إظهار الاقتراحات المخفية')}
                </button>
              )}
            </details>
          )}
          {!query && !topic && (
            <>
              {children}
              {localPicks}
            </>
          )}
          <p role="status">
            {topic && hits.length > 0 && !recommended.length
              ? t(
                  'No more suggestions. Try another topic.',
                  'لا مزيد من الاقتراحات. جرّب موضوعًا آخر.'
                )
              : t(message)}
          </p>
          {recommended.length > 0 && (
            <p className="record-hint">
              {t(
                'Adds book details only. Import an EPUB to read.',
                'تُضاف بيانات الكتاب فقط. استورد ملف EPUB للقراءة.'
              )}
            </p>
          )}
          {recommended.length > 0 && (
            <div className="catalog-grid">
              {recommended.map((h) => (
                <div className="catalogue-result" key={h.key}>
                  <button className="inspect" onClick={() => inspect(h)} aria-haspopup="dialog">
                    <Thumbnail hit={h} />
                    <strong dir="auto">{h.title}</strong>
                    <span dir="auto">{h.author_name?.join(', ') || t('Unknown author')}</span>
                  </button>
                  {topic && (
                    <small className="match-reason">
                      {topic.field === 'author' ? t('By', 'بقلم') : t('Topic', 'موضوع')} ·{' '}
                      {topic.text}
                    </small>
                  )}
                  {h.googleId && <GoogleLink hit={h} />}
                  {actions(h)}
                  {topic && (
                    <button
                      className="hide-suggestion"
                      onClick={() => {
                        const next = [...dismissed, h.key].slice(-300)
                        dismiss(next)
                        deviceData.setItem('dismissed-works', JSON.stringify(next))
                      }}
                    >
                      {t('Not interested', 'غير مهتم')}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {preview && (
            <Preview hit={preview} close={() => inspect(undefined)}>
              {actions(preview, true)}
              {!existing(preview) && (
                <small>{t('Saves book details only.', 'يتم حفظ بيانات الكتاب فقط.')}</small>
              )}
              {message && <p role="alert">{t(message)}</p>}
            </Preview>
          )}
        </>
      ) : (
        <>
          {localPicks}
          <p>{t('Online lookups are off in Settings.', 'البحث عبر الإنترنت معطّل في الإعدادات.')}</p>
        </>
      )}
    </>
  )
}
