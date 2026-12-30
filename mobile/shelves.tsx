import { useState } from 'react'
import { Check, ChevronRight, LibraryBig, MoreHorizontal, Plus } from 'lucide-react'
import { Sheet, stateOf } from './organize'
import { t } from './preferences'
import type { Book } from './main'

export function shelfKey(name = '') {
  return name.trim().normalize().toLowerCase()
}

export function shelfNames(names: string[]) {
  const unique = new Map<string, string>()
  for (const name of names) {
    const key = shelfKey(name)
    if (key && !unique.has(key)) unique.set(key, name.trim())
  }
  return [...unique.values()].sort((a, b) => a.localeCompare(b))
}

export const homeOptions = ['All', 'Reading', 'Saved', 'Want to read']
export function matchesBook(book: Book, filter: string, shelf: string) {
  if (shelf && shelfKey(book.shelf) !== shelfKey(shelf)) return false
  if (filter === 'All') return true
  if (filter === 'Saved') return !!book.marked
  if (filter === 'Imported') return !book.manual && book.id.length > 1
  return stateOf(book) === filter
}

export function ShelfName({
  names,
  initial = '',
  submit,
  close
}: {
  names: string[]
  initial?: string
  submit: (name: string) => void
  close: () => void
}) {
  const [name, setName] = useState(initial)
  const duplicate = names.some((n) => n !== initial && shelfKey(n) === shelfKey(name))
  const title = initial ? 'Rename shelf' : 'Create shelf'
  return (
    <Sheet title={title} close={close} dirty={name !== initial}>
      <form
        className="fields book-editor"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim() && !duplicate) submit(name.trim())
        }}
      >
        <label>
          {t('Shelf name', 'اسم الرف')}
          <input
            required
            maxLength={80}
            dir="auto"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={duplicate}
          />
        </label>
        {duplicate && (
          <p role="alert">{t('A shelf with this name already exists.', 'يوجد رف بهذا الاسم.')}</p>
        )}
        <button className="add" disabled={!name.trim() || duplicate || name.trim() === initial}>
          {t(title)}
        </button>
      </form>
    </Sheet>
  )
}

export function ShelfPicker({
  names,
  value,
  choose,
  close,
  merge = false
}: {
  names: string[]
  value?: string
  choose: (name: string) => void
  close: () => void
  merge?: boolean
}) {
  const [creating, create] = useState(false)
  const [query, search] = useState('')
  const matches = (merge ? names : ['', ...names]).filter((n) =>
    shelfKey(n).includes(shelfKey(query))
  )
  if (creating) return <ShelfName names={names} submit={choose} close={() => create(false)} />
  return (
    <Sheet title={merge ? 'Merge shelves' : 'Choose shelf'} close={close}>
      {names.length > 5 && (
        <label className="note-field">
          {t('Search shelves', 'البحث في الرفوف')}
          <input type="search" value={query} onChange={(e) => search(e.target.value)} />
        </label>
      )}
      <div className="menu-list">
        {!matches.length && (
          <p role="status">{t('No matching shelves.', 'لا توجد رفوف مطابقة.')}</p>
        )}
        {matches.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={value !== undefined && shelfKey(value) === shelfKey(name)}
            onClick={() => choose(name)}
          >
            <bdi>{name || t('No shelf')}</bdi>
            {value !== undefined && shelfKey(value) === shelfKey(name) && <Check size={18} />}
          </button>
        ))}
        {!merge && (
          <button type="button" onClick={() => create(true)}>
            <Plus size={18} />
            {t('Create shelf')}
          </button>
        )}
      </div>
    </Sheet>
  )
}

export function ShelfList({
  names,
  books,
  open,
  manage,
  create
}: {
  names: string[]
  books: Book[]
  open: (name: string) => void
  manage: (name: string) => void
  create: () => void
}) {
  const counts = new Map<string, number>()
  for (const book of books) {
    const key = shelfKey(book.shelf)
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  return (
    <div className="shelf-list">
      <button className="shelf-link" onClick={create}>
        <Plus size={20} />
        {t('Create shelf')}
      </button>
      {!names.length && (
        <p>{t('Create a shelf to group books together.', 'أنشئ رفًا لجمع الكتب معًا.')}</p>
      )}
      {names.map((name) => (
        <div key={name}>
          <button className="shelf-link" onClick={() => open(name)}>
            <LibraryBig size={20} />
            <bdi>{name}</bdi>
            <small>{counts.get(shelfKey(name)) || 0}</small>
            <ChevronRight size={16} />
          </button>
          <button aria-label={t('Manage shelf') + ' · ' + name} onClick={() => manage(name)}>
            <MoreHorizontal size={20} />
          </button>
        </div>
      ))}
    </div>
  )
}
