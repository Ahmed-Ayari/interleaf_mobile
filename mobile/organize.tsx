import { memberships, ShelfPicker } from './shelves'
import { searchCatalog, isbnKey, metadata, type Result } from './catalog'
import { t, prefs } from './preferences'
import { IsbnScanner } from './IsbnScanner'
import { SearchField } from './SearchField'
import { useState, useRef, useLayoutEffect, type ReactNode } from 'react'
import { Check, X, PenLine, NotebookPen, Pencil, BookOpen, ChevronRight } from 'lucide-react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { quoteCard, markdown, deliver } from './transfer'
import type { Book, Place } from './main'
export const statuses = ['Want to read', 'Reading', 'Finished', 'Dropped']
export function stateOf(b: Book) {
  return b.status || (b.cfi ? 'Reading' : statuses[0])
}
export function bookFormat(b: Book) {
  return b.manual
    ? t('Record', 'سجل')
    : b.id.length === 1
      ? t('SHORT READ')
      : b.format === 'pdf'
        ? 'PDF'
        : 'EPUB'
}
export function bookProgress(b: Book) {
  if (stateOf(b) === 'Want to read') return 0
  return stateOf(b) === 'Finished' ? 1 : Math.min(1, Math.max(0, b.fraction || 0))
}
export function ChoiceRow({
  label,
  value,
  options,
  choose
}: {
  label: string
  value: string
  options: [string, string][]
  choose: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        className="choice-row"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        {label}
        <bdi>{options.find(([key]) => key === value)?.[1]}</bdi>
        <ChevronRight size={18} />
      </button>
      {open && (
        <Sheet title={label} close={() => setOpen(false)}>
          <div className="menu-list">
            {options.map(([key, text]) => (
              <button
                key={key}
                type="button"
                aria-pressed={value === key}
                onClick={() => {
                  setOpen(false)
                  choose(key)
                }}
              >
                <bdi>{text}</bdi>
                {value === key && <Check size={18} />}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  )
}

export function Sheet({
  title,
  close,
  children,
  dirty = false
}: {
  dirty?: boolean
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.stopPropagation()
        if (dirty && !confirm(t('Discard changes?'))) e.preventDefault()
      }}
      className="sheet tools"
      aria-label={t(title)}
      onClose={(event) => {
        event.stopPropagation()
        close()
      }}
    >
      <button
        type="button"
        aria-label={t('Close')}
        className="close"
        onClick={() => {
          if (!dirty || confirm(t('Discard changes?'))) ref.current?.close()
        }}
      >
        <X />
      </button>
      <h2>{t(title)}</h2>
      {children}
    </dialog>
  )
}
export function Format({ text }: { text: string }) {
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
            {t(
              label,
              ({ Bold: 'عريض', Italic: 'مائل', Strike: 'يتوسطه خط' } as Record<string, string>)[
                label
              ]
            )}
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
      {value && (
        <details>
          <summary>{t('Preview', 'معاينة')}</summary>
          <Format text={value} />
        </details>
      )}
    </>
  )
}
export function BookEditor({
  book,
  save,
  close,
  shelves,
  initialShelf,
  startScanner = false,
  preview
}: {
  book?: Book
  save: (b: Book) => void
  close: () => void
  shelves: string[]
  initialShelf?: string
  startScanner?: boolean
  preview?: ReactNode
}) {
  const [b, edit] = useState<Book>(
    () =>
      book || {
        id: 'manual-' + crypto.randomUUID(),
        title: '',
        author: '',
        shelf: initialShelf || undefined,
        manual: true,
        time: Date.now()
      }
  )
  const original = useRef(b)
  const [picking, pick] = useState(false)
  const [busy, wait] = useState(false),
    [error, warn] = useState('')
  const [scanning, scan] = useState(startScanner)
  const [extraOpen, setExtraOpen] = useState(!book)
  const coverPicker = useRef<HTMLInputElement>(null)
  const [found, detected] = useState(false)
  const [match, suggest] = useState<Result>()
  const lookupId = useRef(0)
  function changeIsbn(isbn: string) {
    lookupId.current++
    suggest(undefined)
    warn('')
    edit((old) => ({ ...old, isbn }))
  }
  async function lookup() {
    const isbn = isbnKey(b.isbn || '')
    if (!isbn || busy) return
    const id = ++lookupId.current
    wait(true)
    warn('')
    suggest(undefined)
    try {
      const [hit] = await searchCatalog(isbn)
      if (id !== lookupId.current) return
      if (hit) suggest(hit)
      else warn(t('No ISBN match found.', 'لم يُعثر على كتاب بهذا الرقم.'))
    } catch {
      if (id === lookupId.current) warn(t('Catalogue unavailable. You can still read offline.'))
    } finally {
      wait(false)
    }
  }
  async function photo(file: File) {
    wait(true)
    warn('')
    try {
      const bitmap = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      canvas.width = 320
      canvas.height = 470
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      bitmap.close()
      edit((old) => ({ ...old, cover: canvas.toDataURL('image/jpeg', 0.84) }))
    } catch {
      warn('Cannot open this image.')
    } finally {
      wait(false)
    }
  }
  if (scanning)
    return (
      <IsbnScanner
        finish={(isbn) => {
          if (isbn) changeIsbn(isbn)
          detected(!!isbn)
          scan(false)
        }}
      />
    )
  return (
    <Sheet
      title={book ? 'Edit book' : 'Add book'}
      close={close}
      dirty={Object.keys(b).some(
        (key) => b[key as keyof Book] !== original.current[key as keyof Book]
      )}
    >
      {picking && (
        <ShelfPicker
          names={[...shelves, ...memberships(b)]}
          books={[b]}
          close={() => pick(false)}
          apply={([next]) => {
            edit(next)
            pick(false)
          }}
        />
      )}
      <form
        className="fields book-editor"
        onSubmit={(e) => {
          e.preventDefault()
          if (b.title.trim())
            save({ ...b, title: b.title.trim(), author: b.author.trim() || 'Unknown author' })
        }}
      >
        {(preview || b.cover) && (
          <button
            className="cover-preview"
            type="button"
            aria-label={
              book
                ? t('Change cover') + ' · ' + book.title + ' ' + bookFormat(book)
                : t('Change cover')
            }
            onClick={() => coverPicker.current?.click()}
          >
            {b.cover ? <img src={b.cover} alt="" /> : preview}
          </button>
        )}
        <div className="editor-section">
          <label>
            {t('Title')}
            <input
              required
              value={b.title}
              onChange={(e) => edit({ ...b, title: e.target.value })}
            />
          </label>
          <label>
            {t('Author')}
            <input value={b.author} onChange={(e) => edit({ ...b, author: e.target.value })} />
          </label>
        </div>
        <div className="editor-section">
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
          <div className="shelf-field">
            <span>{t('Shelf')}</span>
            <button
              aria-label={t('Shelf') + ' · ' + (memberships(b).join(' · ') || t('No shelf'))}
              type="button"
              onClick={() => pick(true)}
            >
              <bdi>{memberships(b).join(' · ') || t('No shelf')}</bdi>
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
        <details
          className="editor-extra"
          open={extraOpen}
          onToggle={(e) => setExtraOpen(e.currentTarget.open)}
        >
          <summary>{t('ISBN and cover', 'الرقم الدولي والغلاف')}</summary>
          <label>
            {t('ISBN')}
            <input
              dir="ltr"
              inputMode="numeric"
              value={b.isbn || ''}
              onChange={(e) => {
                detected(false)
                changeIsbn(e.target.value)
              }}
            />
          </label>

          {prefs().online && isbnKey(b.isbn || '') && (
            <div className="isbn-lookup">
              <button disabled={busy} type="button" onClick={lookup}>
                {t('Look up ISBN', 'البحث بالرقم الدولي')}
              </button>
              {match && (
                <div>
                  <strong dir="auto">{match.title}</strong>
                  <p dir="auto">{match.author_name?.join(', ')}</p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      edit((old) => ({
                        ...old,
                        ...metadata(match),
                        title: old.title.trim() || match.title,
                        author:
                          old.author.trim() && old.author !== 'Unknown author'
                            ? old.author
                            : match.author_name?.join(', ') || old.author,
                        coverId: old.coverId || match.cover_i
                      }))
                      suggest(undefined)
                    }}
                  >
                    {t('Fill missing details', 'إكمال البيانات الناقصة')}
                  </button>
                </div>
              )}
            </div>
          )}
          <div className="actions">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                warn('')
                scan(true)
              }}
            >
              {t('Scan ISBN')}
            </button>
            <button type="button" disabled={busy} onClick={() => coverPicker.current?.click()}>
              {t('Change cover')}
            </button>
            <input
              ref={coverPicker}
              hidden
              type="file"
              accept="image/*"
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void photo(f)
              }}
            />
          </div>
          {found && (
            <p role="status">
              {t('ISBN detected', 'تم اكتشاف رقم الكتاب')} · <bdi>{b.isbn}</bdi>
            </p>
          )}
          {error && <p role="alert">{t(error)}</p>}
        </details>
        <div className="actions editor-footer">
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
  const [choosing, choose] = useState(false)
  const [bookQuery, findBook] = useState('')
  const first = books[0]
  function newNote(b: Book) {
    choose(false)
    findBook('')
    show({ b, place: { text: '', date: Date.now(), cfi: '', fraction: 0 } })
  }
  const matches = (b: Book, t: string) =>
    [b.title, b.author, t].join(' ').toLowerCase().includes(q.trim().toLowerCase())
  const hasEntries = books.some((b) => b.review?.trim() || b.places?.length)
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
    if (!remove)
      records.unshift({
        ...place,
        id: place.id || crypto.randomUUID(),
        text: draft,
        tags: tagList.join(', '),
        color: color || undefined
      })
    save({ ...b, places: records })
    edit(undefined)
  }
  const tagList = [
    ...new Set(
      tags
        .split(/[,،]/)
        .map((name) => name.trim())
        .filter(Boolean)
    )
  ]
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
              <PenLine size={18} />
              {t(first.review ? 'Edit review' : 'Write review')}
            </button>
            <button onClick={() => newNote(first)}>
              <NotebookPen size={18} />
              {t('New note')}
            </button>
          </div>
          {first.review && <Format text={first.review} />}
        </>
      ) : (
        <>
          <div className="heading">
            <h2>{t('Reading journal')}</h2>
            {hasEntries && <button onClick={exportText}>{t('Export .md')}</button>}
          </div>
          {!!books.length && (
            <button className="shelf-link" onClick={() => choose(true)}>
              <NotebookPen size={18} />
              {t('New note')}
            </button>
          )}
          {choosing && (
            <Sheet title="Choose book" close={() => choose(false)}>
              <label className="note-field">
                {t('Search library')}
                <input type="search" value={bookQuery} onChange={(e) => findBook(e.target.value)} />
              </label>
              <div className="menu-list">
                {books
                  .filter((b) =>
                    (b.title + ' ' + b.author)
                      .toLowerCase()
                      .includes(bookQuery.trim().toLowerCase())
                  )
                  .map((b) => (
                    <button key={b.id} onClick={() => newNote(b)}>
                      {b.title} · {b.author}
                    </button>
                  ))}
              </div>
            </Sheet>
          )}
          {(hasEntries || q) && (
            <SearchField
              label="Search journal"
              placeholder={t('Search notes, reviews or tags')}
              value={q}
              onChange={search}
            />
          )}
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
      {!entries.length && !reviews.length && !(detail && first.review) && (
        <p>
          {detail
            ? t(
                'What stood out to you? Add a note or write your review.',
                'ما الذي لفت انتباهك؟ أضف ملاحظة أو اكتب مراجعتك.'
              )
            : t(
                q
                  ? 'No matching journal entries.'
                  : 'Notes, highlights and reviews will appear here.'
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
                {b.title}
                {place.cfi && ' · ' + Math.round(place.fraction * 100) + '%'}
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
        <Sheet
          dirty={draft !== (first.review || '')}
          title="My review"
          close={() => reviewing(false)}
        >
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
        <Sheet
          dirty={
            draft !== target.place.text ||
            tags !== (target.place.tags || '') ||
            color !== (target.place.color || '')
          }
          title={target.place.color ? 'Edit highlight' : 'Note'}
          close={() => edit(undefined)}
        >
          <Editor value={draft} change={write} />
          <label className="note-field">
            {t('Tags')}
            <input
              placeholder={t('e.g. nature, ideas')}
              value={tags}
              onChange={(e) => tag(e.target.value)}
            />
          </label>
          {tagList.length > 0 && (
            <div className="tag-list">
              {tagList.map((name) => (
                <button
                  type="button"
                  key={name}
                  aria-label={t('Remove tag ', 'إزالة الوسم ') + name}
                  onClick={() => tag(tagList.filter((item) => item !== name).join(', '))}
                >
                  <bdi>{name}</bdi>
                  <X size={16} />
                </button>
              ))}
            </div>
          )}
          {color && (
            <label className="note-field">
              {t('Highlight')}
              <select value={color} onChange={(e) => paint(e.target.value)}>
                <option value="#ffc229">{t('Yellow')}</option>
                <option value="#39bf91">{t('Green')}</option>
                <option value="#fa7298">{t('Pink')}</option>
              </select>
            </label>
          )}
          <div className="actions note-actions">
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
            <button
              className="add"
              disabled={!target.place.cfi && !draft.trim()}
              onClick={() => update()}
            >
              {t('Save entry')}
            </button>
          </div>
          {error && <p role="alert">{t(error)}</p>}
        </Sheet>
      )}
    </>
  )
}
