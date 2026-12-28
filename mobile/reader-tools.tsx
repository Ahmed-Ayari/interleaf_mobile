import { t } from './preferences'
import { SearchField } from './SearchField'
import { useState, useRef, useEffect } from 'react'
import { List, X } from 'lucide-react'

type Chapter = { label: string; href?: string; subitems?: Chapter[] }
type Hit = { cfi: string; excerpt: { pre: string; match: string; post: string } }
export interface Navigation {
  book: { toc?: Chapter[]; sections?: unknown[] }
  goTo(where: string | number): Promise<unknown>
  goToFraction(value: number): Promise<void>
  search(o: { query: string }): AsyncGenerator<{ subitems?: Hit[] } | 'done'>
  clearSearch(): void
}
function flatten(items: Chapter[]): Chapter[] {
  return items.flatMap((c) => [c, ...flatten(c.subitems || [])])
}

export function ReaderTools({
  reader,
  location
}: {
  reader?: Navigation | null
  location: { chapter: string; minutes?: number; index: number }
}) {
  const [visible, set] = useState(false),
    [q, query] = useState(''),
    [hits, results] = useState<Hit[]>([]),
    [message, status] = useState('')
  const dialog = useRef<HTMLDialogElement>(null),
    generation = useRef(0)
  useEffect(() => {
    if (visible) dialog.current?.showModal()
    return () => {
      generation.current++
    }
  }, [visible])
  const toc = flatten(reader?.book?.toc || [])
  async function find() {
    if (!reader || !q.trim()) return
    const turn = ++generation.current
    results([])
    status('Searching…')
    const found: Hit[] = []
    try {
      for await (const group of reader.search({ query: q.trim() })) {
        if (turn !== generation.current) return
        if (group !== 'done' && group.subitems) found.push(...group.subitems)
        if (found.length >= 100) break
      }
      if (turn !== generation.current) return
      results(found.slice(0, 100))
      status(
        found.length >= 100
          ? 'First 100 matches'
          : found.length
            ? ''
            : 'No matches. Try another phrase.'
      )
    } catch {
      if (turn === generation.current) status('Could not search this book.')
    }
  }
  function jump(dest: string | number) {
    dialog.current?.close()
    void reader?.goTo(dest)
  }
  return (
    <>
      <button aria-label={t('Contents and search')} disabled={!reader} onClick={() => set(true)}>
        <List size={21} />
      </button>
      {visible && (
        <dialog
          ref={dialog}
          className="sheet tools"
          aria-label={t('Contents and search')}
          onClose={() => {
            set(false)
            reader?.clearSearch()
            query('')
            results([])
            status('')
          }}
        >
          <button
            className="close"
            aria-label={t('Close contents')}
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
          <h2>{t('In this book')}</h2>
          <p>
            {location.chapter}
            {location.minutes != null
              ? ' · ' +
                t(
                  'About ' + location.minutes + ' min left in book',
                  'متبقٍ نحو ' + location.minutes + ' دقيقة'
                )
              : ''}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void find()
            }}
          >
            <SearchField
              label="Search in this book"
              placeholder={t('Search in this book')}
              submit="Find"
              value={q}
              onChange={(text) => {
                generation.current++
                query(text)
                results([])
                status('')
                reader?.clearSearch()
              }}
            />
          </form>
          <div role="status">{t(message)}</div>
          {hits.map((h) => (
            <button className="entry" key={h.cfi} onClick={() => jump(h.cfi)}>
              <div>
                {h.excerpt.pre}
                <mark>{h.excerpt.match}</mark>
                {h.excerpt.post}
              </div>
            </button>
          ))}
          {!hits.length &&
            !message &&
            (toc.length
              ? toc.map((c, i) => (
                  <button
                    key={i}
                    className="entry"
                    disabled={!c.href}
                    onClick={() => jump(c.href!)}
                  >
                    {c.label}
                  </button>
                ))
              : reader?.book.sections?.map((_, i) => (
                  <button className="entry" key={i} onClick={() => jump(i)}>
                    {t('Section', 'قسم')} {i + 1}
                  </button>
                )))}
        </dialog>
      )}
    </>
  )
}
