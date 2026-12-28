import { t, prefs } from './preferences'
import { SearchField } from './SearchField'
import { useState, useRef, useLayoutEffect, type ReactNode } from 'react'
import { X, Pencil, BookOpen, ChevronRight } from 'lucide-react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { quoteCard, markdown, deliver } from './transfer'
import type { Book, Place } from './main'
export const statuses = ['Want to read', 'Reading', 'Finished', 'Dropped']
export function stateOf(b: Book) {
  return b.status || (b.cfi ? 'Reading' : statuses[0])
}
export function Sheet({
  title,
  close,
  children
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} className="sheet tools" aria-label={t(title)} onClose={close}>
      <button
        type="button"
        aria-label={t('Close')}
        className="close"
        onClick={() => ref.current?.close()}
      >
        <X />
      </button>
      <h2>{t(title)}</h2>
      {children}
    </dialog>
  )
}
function Format({ text }: { text: string }) {
  const html = DOMPurify.sanitize(marked.parse(text, { async: false, breaks: true }), {
    ALLOWED_TAGS: [
      'p',
      'em',
      'strong',
      's',
      'ul',
      'ol',
      'li',
      'blockquote',
      'br',
      'code',
      'h2',
      'h3'
    ],
    ALLOWED_ATTR: []
  })
  return <div className="formatted" dangerouslySetInnerHTML={{ __html: html }} />
}
function Editor({ value, change }: { value: string; change: (s: string) => void }) {
  const field = useRef<HTMLTextAreaElement>(null)
  function wrap(token: string) {
    const el = field.current!
    const a = el.selectionStart,
      b = el.selectionEnd
    change(value.slice(0, a) + token + value.slice(a, b) + token + value.slice(b))
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(a + token.length, b + token.length)
    })
  }
  return (
    <>
      <div className="actions">
        {[
          ['Bold', '**'],
          ['Italic', '*'],
          ['Strike', '~~']
        ].map(([label, token]) => (
          <button type="button" key={t(label)} onClick={() => wrap(token)}>
            {label}
          </button>
        ))}
      </div>
      <textarea
        ref={field}
        aria-label={t('Writing')}
        placeholder={t('Write here…')}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
      {value && <Format text={value} />}
    </>
  )
}
export function BookEditor({
  book,
  save,
  close,
  shelves,
  remove
}: {
  book?: Book
  save: (b: Book) => void
  close: () => void
  shelves: string[]
  remove?: (b: Book) => void
}) {
  const [b, edit] = useState<Book>(
    () =>
      book || {
        id: 'manual-' + crypto.randomUUID(),
        title: '',
        author: '',
        manual: true,
        time: Date.now()
      }
  )
  const [busy, wait] = useState(false),
    [error, warn] = useState('')
  async function photo(file: File, scan: boolean) {
    wait(true)
    warn('')
    try {
      const bitmap = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      canvas.width = scan ? Math.min(bitmap.width, 1800) : 320
      canvas.height = scan
        ? Math.min(2200, Math.round((canvas.width * bitmap.height) / bitmap.width))
        : 470
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      bitmap.close()
      if (!scan) {
        edit((old) => ({ ...old, cover: canvas.toDataURL('image/jpeg', 0.84) }))
        return
      }
      const { BrowserMultiFormatReader } = await import('@zxing/library')
      const isbn = (
        await new BrowserMultiFormatReader().decodeFromImageUrl(canvas.toDataURL())
      ).getText()
      if (!/^97[89]\d{10}$/.test(isbn)) throw Error()
      edit((old) => ({ ...old, isbn }))
    } catch {
      warn(
        scan
          ? 'No ISBN found. Use a clear, horizontal barcode photo or enter it manually.'
          : 'Cannot open this image.'
      )
    } finally {
      wait(false)
    }
  }
  return (
    <Sheet title={book ? 'Edit book' : 'Add book'} close={close}>
      <form
        className="fields"
        onSubmit={(e) => {
          e.preventDefault()
          if (b.title.trim())
            save({ ...b, title: b.title.trim(), author: b.author.trim() || 'Unknown author' })
        }}
      >
        <label>
          {t('Title')}
          <input required value={b.title} onChange={(e) => edit({ ...b, title: e.target.value })} />
        </label>
        <label>
          {t('Author')}
          <input value={b.author} onChange={(e) => edit({ ...b, author: e.target.value })} />
        </label>
        <label>
          {t('Status')}
          <select value={stateOf(b)} onChange={(e) => edit({ ...b, status: e.target.value })}>
            {statuses.map((x) => (
              <option key={x} value={x}>
                {t(x)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Shelf')}
          <input
            list="shelf-options"
            placeholder={t('Choose or create')}
            value={b.shelf || ''}
            onChange={(e) => edit({ ...b, shelf: e.target.value })}
          />
        </label>
        <datalist id="shelf-options">
          {shelves.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </datalist>
        <label>
          {t('ISBN')}
          <input value={b.isbn || ''} onChange={(e) => edit({ ...b, isbn: e.target.value })} />
        </label>
        <div className="actions">
          <label>
            {t('Scan ISBN')}
            <input
              hidden
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void photo(f, true)
              }}
            />
          </label>
          <label>
            {t('Change cover')}
            <input
              hidden
              type="file"
              accept="image/*"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void photo(f, false)
              }}
            />
          </label>
        </div>
        {error && <p role="alert">{t(error)}</p>}
        <div className="actions">
          {book && remove && (
            <button
              type="button"
              className="danger"
              onClick={() => {
                if (
                  confirm(
                    t(
                      'Delete this book, its local EPUB and all its journal entries?',
                      'هل تريد حذف الكتاب وملفه المحلي وكل ملاحظاته؟'
                    )
                  )
                )
                  remove(book)
              }}
            >
              {t('Delete book')}
            </button>
          )}
          <button className="add" disabled={busy || !b.title.trim()}>
            {t('Save book')}
          </button>
        </div>
      </form>
    </Sheet>
  )
}
type Item = { b: Book; place: Place }
export function Notes({
  books,
  save,
  open,
  detail = false
}: {
  books: Book[]
  save: (b: Book) => void
  open: (b: Book) => void
  detail?: boolean
}) {
  const [q, search] = useState(''),
    [target, edit] = useState<Item>(),
    [review, reviewing] = useState(false)
  const [draft, write] = useState(''),
    [tags, tag] = useState(''),
    [color, paint] = useState(''),
    [error, warn] = useState('')
  const first = books[0]
  const matches = (b: Book, t: string) =>
    [b.title, b.author, t].join(' ').toLowerCase().includes(q.trim().toLowerCase())
  const entries = books
    .flatMap((b) => (b.places || []).map((place) => ({ b, place })))
    .filter(({ b, place }) => matches(b, place.text + ' ' + (place.tags || '')))
    .sort((a, b) => b.place.date - a.place.date)
  function show(item: Item) {
    edit(item)
    write(item.place.text)
    tag(item.place.tags || '')
    paint(item.place.color || '')
    warn('')
  }
  function update(remove = false) {
    if (!target) return
    const { b, place } = target
    const records = (b.places || []).filter((p) => p.date !== place.date)
    if (!remove) records.unshift({ ...place, text: draft, tags, color: color || undefined })
    save({ ...b, places: records })
    edit(undefined)
  }
  const reviews = books.filter((b) => b.review && matches(b, b.review))
  function exportText() {
    void deliver('Interleaf.md', new Blob([markdown(books)], { type: 'text/markdown' })).catch(() =>
      warn('Export canceled or unavailable.')
    )
  }
  return (
    <>
      {detail ? (
        <>
          <div className="actions">
            <button
              onClick={() => {
                write(first.review || '')
                reviewing(true)
              }}
            >
              {t(first.review ? 'Edit review' : 'Write review')}
            </button>
            <button
              onClick={() =>
                show({
                  b: first,
                  place: { text: '', date: Date.now(), cfi: '', fraction: first.fraction || 0 }
                })
              }
            >
              {t('New note')}
            </button>
          </div>
          {first.review && <Format text={first.review} />}
        </>
      ) : (
        <>
          <div className="heading">
            <h2>{t('Reading journal')}</h2>
            <button onClick={exportText}>{t('Export .md')}</button>
          </div>
          <SearchField
            label="Search journal"
            placeholder={t('Search notes, reviews or tags')}
            value={q}
            onChange={search}
          />
          {reviews.map((b) => (
            <div className="review" key={b.id}>
              <strong>
                {b.title} · {t('Review', 'مراجعة')}
              </strong>
              <Format text={b.review!} />
            </div>
          ))}
        </>
      )}
      {error && <p role="alert">{t(error)}</p>}
      {!entries.length && !reviews.length && (
        <p>
          {t(
            q
              ? 'No matching journal entries.'
              : 'Save passages in the reader or add a note from book details.'
          )}
        </p>
      )}
      {entries.map(({ b, place }) => (
        <div className="note-row" key={b.id + place.date}>
          <button
            className="entry"
            onClick={() =>
              place.cfi && !b.manual
                ? open({ ...b, cfi: place.cfi, fraction: place.fraction })
                : show({ b, place })
            }
          >
            <BookOpen color={place.color} />
            <div>
              <strong>
                {b.title} · {Math.round(place.fraction * 100)}%
              </strong>
              {place.color ? (
                <div>{place.text}</div>
              ) : (
                <Format text={place.text || t('Bookmarked page')} />
              )}
              <time>
                {new Date(place.date).toLocaleDateString(prefs().language)} {place.tags}
              </time>
            </div>
            {place.cfi && <ChevronRight />}
          </button>
          <button aria-label={t('Edit entry')} onClick={() => show({ b, place })}>
            <Pencil size={17} />
          </button>
        </div>
      ))}
      {review && (
        <Sheet title="My review" close={() => reviewing(false)}>
          <Editor value={draft} change={write} />
          <button
            className="add"
            onClick={() => {
              save({ ...first, review: draft })
              reviewing(false)
            }}
          >
            {t('Save review')}
          </button>
        </Sheet>
      )}
      {target && (
        <Sheet title={target.place.color ? 'Edit highlight' : 'Note'} close={() => edit(undefined)}>
          <Editor value={draft} change={write} />
          <label>
            {t('Tags')}
            <input
              placeholder={t('e.g. nature, ideas')}
              value={tags}
              onChange={(e) => tag(e.target.value)}
            />
          </label>
          {color && (
            <label>
              {t('Highlight')}
              <select value={color} onChange={(e) => paint(e.target.value)}>
                <option value="#ffc229">{t('Yellow')}</option>
                <option value="#39bf91">{t('Green')}</option>
                <option value="#fa7298">{t('Pink')}</option>
              </select>
            </label>
          )}
          <div className="actions">
            <button
              disabled={!draft.trim()}
              onClick={() =>
                void quoteCard(draft, target.b).catch(() =>
                  warn('Share canceled or quote too long.')
                )
              }
            >
              {t('Share image')}
            </button>
            {target.b.places?.some((p) => p.date === target.place.date) && (
              <button
                className="danger"
                onClick={() => {
                  if (confirm(t('Delete this entry?', 'هل تريد حذف هذه الملاحظة؟'))) update(true)
                }}
              >
                {t('Delete')}
              </button>
            )}
            <button className="add" onClick={() => update()}>
              {t('Save entry')}
            </button>
          </div>
          {error && <p role="alert">{t(error)}</p>}
        </Sheet>
      )}
    </>
  )
}
