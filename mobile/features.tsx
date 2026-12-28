import { stateOf } from './organize'
import { Report } from './Report'
import { t, prefs } from './preferences'
import { SearchField } from './SearchField'
import { useRef, useMemo } from 'react'
import { useState } from 'react'
import { Compass, ChevronRight, Clock3 } from 'lucide-react'
import type { Book } from './main'

import { day, seconds } from './readingTime'
export function Activity() {
  const [goal, set] = useState(Number(localStorage.getItem('goal') || 15))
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
          <div className="week">
            {week.map((d) => (
              <i
                key={day(d)}
                style={{ height: Math.min(34, 4 + (30 * seconds(d)) / (goal * 60)) }}
              />
            ))}
          </div>
          <ChevronRight size={18} />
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
                  localStorage.setItem('goal', e.target.value)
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
      {report && <Report close={() => openReport(false)} goal={goal} />}
    </>
  )
}

type Result = { key: string; title: string; author_name?: string[]; first_publish_year?: number }
const norm = (v: string) => v.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ')
function match(a: Book, b: Book) {
  if (a.shelf && b.shelf && norm(a.shelf) === norm(b.shelf)) return 3
  if (norm(a.author) === norm(b.author) && !['', 'unknown author'].includes(norm(a.author)))
    return 2
  return 0
}
export function Similar({
  book,
  books,
  show
}: {
  book: Book
  books: Book[]
  show: (id: string) => void
}) {
  const related = books
    .filter((b) => b.id !== book.id && match(book, b) && stateOf(b) !== 'Dropped')
    .sort((a, b) => match(book, b) - match(book, a))
    .slice(0, 3)
  if (!related.length) return null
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
              {match(book, b) === 3 ? t('Same shelf', 'نفس الرف') : t('Same author', 'نفس المؤلف')}{' '}
              · {b.author === 'Unknown author' ? t(b.author) : b.author}
            </span>
          </div>
        </button>
      ))}
    </>
  )
}
export function Discover({
  books,
  show,
  add
}: {
  books: Book[]
  show: (id: string) => void
  add: (book: Book) => Promise<void>
}) {
  const [query, type] = useState(''),
    [hits, set] = useState<Result[]>([]),
    [message, status] = useState(''),
    [busy, wait] = useState(false)
  const request = useRef(0)
  const [adding, addingNow] = useState(false)
  const language = prefs().language
  const unread = useMemo(() => {
    const liked = books.filter((b) => (b.rating || 0) >= 4 || b.marked || stateOf(b) === 'Finished')
    const shelves = new Map<string, number>(),
      authors = new Map<string, number>()
    for (const b of liked) {
      const author = norm(b.author)
      if (author && author !== 'unknown author') authors.set(author, (authors.get(author) || 0) + 1)
      if (b.shelf) {
        const shelf = norm(b.shelf)
        shelves.set(shelf, (shelves.get(shelf) || 0) + 1)
      }
    }
    return books
      .filter((b) => !b.cfi && stateOf(b) === 'Want to read')
      .map((b) => {
        const self = b.marked || (b.rating || 0) >= 4 ? 1 : 0
        const affinity =
          b.shelf && (shelves.get(norm(b.shelf)) || 0) > self
            ? 3
            : (authors.get(norm(b.author)) || 0) > self
              ? 2
              : 0
        return {
          b,
          score: (b.marked ? 5 : 0) + affinity,
          reason: b.marked
            ? t('Saved by you', 'حفظته سابقًا')
            : affinity === 3
              ? t('From a shelf you like', 'من رف مفضل')
              : affinity === 2
                ? t('Author you liked', 'مؤلف أعجبك')
                : ''
        }
      })
      .sort((x, y) => y.score - x.score)
  }, [books, language])
  function existing(h: Result) {
    return books.find(
      (b) =>
        norm(b.title) === norm(h.title) &&
        (!h.author_name?.length || norm(b.author) === norm(h.author_name.join(', ')))
    )
  }
  async function collect(h: Result) {
    if (adding || existing(h)) return
    addingNow(true)
    try {
      await add({
        id: 'manual-' + crypto.randomUUID(),
        manual: true,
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
      <h2>{t('Discover')}</h2>
      {unread.length > 0 && (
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
      )}
      {prefs().online ? (
        <>
          <h3>{t('Explore Open Library')}</h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (!query.trim() || busy) return
              const id = ++request.current
              wait(true)
              status('Searching…')
              set([])
              try {
                const r = await fetch(
                  'https://openlibrary.org/search.json?limit=10&fields=key,title,author_name,first_publish_year&q=' +
                    encodeURIComponent(query.trim()),
                  { signal: AbortSignal.timeout(12000) }
                )
                if (!r.ok) throw Error()
                const { docs } = await r.json()
                if (id !== request.current) return
                set(
                  docs.filter(
                    (h: Result) =>
                      h &&
                      typeof h.key === 'string' &&
                      typeof h.title === 'string' &&
                      h.title.trim() &&
                      (!h.author_name ||
                        (Array.isArray(h.author_name) &&
                          h.author_name.every((a) => typeof a === 'string')))
                  )
                )
                status(docs.length ? '' : 'No books found.')
              } catch {
                if (id === request.current)
                  status('Catalogue unavailable. You can still read offline.')
              } finally {
                if (id === request.current) wait(false)
              }
            }}
          >
            <SearchField
              label="Catalogue search"
              placeholder={t('Title or author')}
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
          <span className="catalogue-hint">{t('Only your search goes to Open Library.')}</span>
          <p role="status">{t(message)}</p>
          {hits.length > 0 && (
            <p className="record-hint">
              {t(
                'Adds book details only. Import an EPUB to read.',
                'تُضاف بيانات الكتاب فقط. استورد ملف EPUB للقراءة.'
              )}
            </p>
          )}
          {hits.map((h) => (
            <div className="catalogue-result" key={h.key}>
              <strong>{h.title}</strong>
              <div>
                {[h.author_name?.join(', '), h.first_publish_year].filter(Boolean).join(' · ')}
              </div>
              {existing(h) ? (
                <button className="collect" onClick={() => show(existing(h)!.id)}>
                  {t('View in library', 'عرض في المكتبة')}
                </button>
              ) : (
                <button className="collect" disabled={adding} onClick={() => collect(h)}>
                  {t('Add to Want to read', 'أضف إلى أريد قراءته')}
                </button>
              )}
            </div>
          ))}
        </>
      ) : (
        <p>{t('Online lookups are off in Settings.', 'البحث عبر الإنترنت معطّل في الإعدادات.')}</p>
      )}
    </>
  )
}
