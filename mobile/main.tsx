import { Classics } from './Classics'
import { googleImage, useCatalogCover } from './catalog'
import { useReadingTime } from './readingTime'
import { useUpdates } from './updates'
import {
  Settings2,
  Trash2,
  Pencil,
  Info,
  CheckCircle2,
  SlidersHorizontal,
  MoreHorizontal
} from 'lucide-react'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Settings, Guide } from './Settings'
import { prefs, usePreferences, getFont, change, t } from './preferences'
import '@fontsource/noto-sans-arabic/arabic-400.css'
import { SearchField } from './SearchField'
import { BookEditor, Notes, stateOf, bookProgress, Sheet } from './organize'
import {
  readNative,
  readerSource,
  readEpubFile,
  storeNative,
  eraseNative,
  fingerprint,
  maxSize,
  backup,
  deliver,
  unpack
} from './transfer'
import { ReaderTools, type Navigation } from './reader-tools'
import literata from '@fontsource/literata/files/literata-latin-400-normal.woff2?url'
import atkinson from '@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-400-normal.woff2?url'
import { useState, useLayoutEffect, useEffect, useRef } from 'react'
import { App as Android } from '@capacitor/app'
import { Activity, Discover, Similar } from './features'
import { Overlayer } from 'foliate-js/overlayer.js'
import { Compass, Star } from 'lucide-react'
import { Capacitor, registerPlugin, SystemBars } from '@capacitor/core'
import { House, NotebookPen, Moon, Sun } from 'lucide-react'
import { createRoot } from 'react-dom/client'
import { openDB } from 'idb'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Leaf,
  Plus,
  X,
  LibraryBig
} from 'lucide-react'
import { makeBook } from 'foliate-js/view.js'
import { inertPage, isPage } from './shared/epubContent'
import { closeFoliateView } from './shared/foliate'
import '@fontsource/lora/latin-500.css'
import '@fontsource/dm-sans/latin-400.css'
import '@fontsource/dm-sans/latin-600.css'
import { connectTurns, preferredSpeed, speeds, type Speed } from './turn'
import './style.css'
import './personal.css'

export type Place = {
  color?: string
  cfi: string
  fraction: number
  text: string
  date: number
  tags?: string
}
export type Book = {
  onDisk?: boolean
  manual?: boolean
  status?: string
  shelf?: string
  isbn?: string
  wikisource?: string
  catalogWork?: string
  catalogEdition?: string
  coverId?: number
  subjects?: string[]
  bookLanguage?: string
  firstPublished?: number
  review?: string
  id: string
  title: string
  author: string
  cover?: string
  cfi?: string
  fraction?: number
  time: number
  marked?: boolean
  rating?: number
  places?: Place[]
}
const fixtures = import.meta.env.MODE === 'test'
const samples: Book[] = fixtures
  ? ['North of June', 'The Last Orchard', 'Low Tide'].map((title, i) => ({
      id: String(i),
      title,
      author: 'Interleaf',
      time: 0
    }))
  : []
const db = openDB('interleaf', 1, {
  upgrade(d) {
    d.createObjectStore('books')
    d.createObjectStore('files')
  }
})
const native = Capacitor.isNativePlatform()
const surface = registerPlugin<{
  longPress(): Promise<void>
  update(options: {
    active: boolean
    pageColor?: string
    awake?: boolean
    locked?: boolean
  }): Promise<void>
}>('ReaderSurface')
const storage = registerPlugin<{
  remove(arg: { id: string }): Promise<void>
  addListener(event: 'epub', fn: () => void): Promise<{ remove(): Promise<void> }>
  verifyImport(options: { id: string; staged?: string }): Promise<void>
  incoming(): Promise<{ path?: string }>
  list(): Promise<{ records: Book[] }>
  put(arg: { record: Book }): Promise<void>
}>('ReadingStore')
async function persist(book: Book) {
  if (!native) {
    await (await db).put('books', book, book.id)
    return
  }
  const { cover, ...record } = book
  if (cover) {
    const d = await db
    const base: Book | undefined = await d.get('books', book.id)
    if (base?.cover !== cover) await d.put('books', book, book.id)
  }
  await storage.put({ record })
}
// The IndexedDB transaction is the commit point. Replay the native mirror
// before reading SQLite, so a killed process cannot resurrect a manual record.
type PendingAttachment = { from: string; to: string; staging?: boolean }
async function finishAttachment() {
  const d = await db
  const pending: PendingAttachment | undefined = await d.get('files', 'pending-attachment')
  if (!pending) return
  if (pending.staging) {
    await eraseNative(pending.to).catch(() => {})
  } else {
    const attached: Book = await d.get('books', pending.to)
    if (!attached) throw Error('Missing attachment record')
    const { cover, ...record } = attached
    await storage.put({ record })
    await storage.remove({ id: pending.from })
  }
  await d.delete('files', 'pending-attachment')
}
async function library(): Promise<Book[]> {
  if (native) await finishAttachment()
  const base: Book[] = await (await db).getAll('books')
  if (!native) return base
  const { records } = await storage.list()
  const map = new Map(records.map((b) => [b.id, b]))
  for (const b of base) {
    const saved = map.get(b.id)
    if (!saved) await persist(b)
    map.set(b.id, { ...b, ...saved })
  }
  return [...map.values()]
}
const viewElement = () =>
  document.createElement('foliate-view') as HTMLElement &
    Navigation & {
      open(file: File | Awaited<ReturnType<typeof readerSource>>): Promise<void>
      init(options: object): Promise<void>
      getCFI(index: number, range: Range): string
      addAnnotation(a: { value: string; color: string }): Promise<unknown>
      next(): Promise<void>
      prev(): Promise<void>
      book: { transformTarget: EventTarget; metadata: Record<string, unknown>; destroy?(): void }
      renderer: HTMLElement & { render?(): void; setStyles?(css: string): void }
    }
function label(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(label).join(', ')
  if (value && typeof value === 'object')
    return label('name' in value ? value.name : Object.values(value)[0])
  return ''
}
function Cover({ book: b }: { book: Book }) {
  const thumbnail = useCatalogCover(b.cover ? undefined : b.coverId, true)
  const [broken, markBroken] = useState(false)
  const google =
    !broken && b.catalogWork?.startsWith('google:')
      ? googleImage(b.catalogWork.slice(7))
      : undefined
  if (b.cover || thumbnail || google)
    return (
      <div className="cover">
        <img
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => markBroken(true)}
          src={b.cover || thumbnail || google}
          alt=""
        />
      </div>
    )
  return (
    <div aria-hidden="true" className={'cover tone' + (Number(b.id) % 3 || 0)}>
      <strong>{b.title}</strong>
      <svg viewBox="0 0 120 110" aria-hidden="true">
        {b.id === '1' ? (
          <g fill="currentColor">
            <path d="M50 110Q72 70 45 20Q78 70 65 110" />
            {[22, 49, 76, 99].map((x, i) => (
              <g
                key={x}
                transform={
                  'translate(' + x + ' ' + (75 - (i % 2) * 34) + ') rotate(' + (-40 + i * 32) + ')'
                }
              >
                <ellipse rx="13" ry="22" />
                <ellipse cy="-27" cx="10" rx="12" ry="5" transform="rotate(-15)" />
              </g>
            ))}
          </g>
        ) : b.id === '2' ? (
          <>
            <circle cx="42" cy="47" r="21" fill="#ffe6b3" />
            {[0, 1, 2, 3, 4].map((i) => (
              <path
                key={i}
                transform={'translate(0 ' + i * 11 + ')'}
                fill="currentColor"
                opacity={0.3 + i * 0.15}
                d="M0 55Q30 40 60 55T120 55V105H0Z"
              />
            ))}
          </>
        ) : (
          <>
            <circle cx="78" cy="36" r="24" fill="#ffdf9b" />
            <path d="M0 60L30 27 70 61 97 45 120 68V110H0Z" fill="currentColor" opacity=".45" />
            <path d="M0 80L55 48 89 72 120 54V110H0Z" fill="currentColor" opacity=".7" />
            <path d="M0 71Q65 101 120 68V110H0Z" fill="currentColor" />
          </>
        )}
      </svg>
      <small>{b.manual ? t('Record', 'سجل') : b.id.length === 1 ? t('SHORT READ') : 'EPUB'}</small>
    </div>
  )
}
// Only the active book copy retains the import. Never persist the File in metadata.
const importedFiles = new WeakMap<Book, File>()
function Reader({ book, exit, save }: { book: Book; exit: () => void; save: (b: Book) => void }) {
  const current = useRef(book)
  const [position, locate] = useState({ chapter: '', minutes: 0, index: 0 })
  const [awake, stay] = useState(localStorage.getItem('awake') === 'true')
  const [locked, lock] = useState(localStorage.getItem('locked') === 'true')
  const [paper, tint] = useState(localStorage.getItem('paper') || 'Ivory')
  const [seek, slide] = useState<number>()
  const [night, toggle] = useState(localStorage.getItem('night') === 'true')
  // Android resizes the WebView when the keyboard opens. Anchor notes before reflow.
  const [editing, edit] = useState<Book | null>(null)
  const [draft, write] = useState('')
  const [hidden, hide] = useState(native)
  const pageColor = night
    ? '#000000'
    : paper === 'Sepia'
      ? '#f3e2c1'
      : paper === 'White'
        ? '#ffffff'
        : '#fff3d7'
  useLayoutEffect(() => {
    if (native) void surface.update({ active: true, pageColor, awake, locked }).catch(() => {})
  }, [pageColor, awake, locked])
  useLayoutEffect(() => {
    if (!native) return
    function immerse() {
      if (!document.hidden) void SystemBars.hide().catch(() => hide(false))
    }
    immerse()
    document.addEventListener('visibilitychange', immerse)
    return () => {
      document.removeEventListener('visibilitychange', immerse)
      void surface.update({ active: false }).catch(() => {})
      void SystemBars.show().catch(() => console.warn('Could not restore Android system bars'))
    }
  }, [])
  const [count, refresh] = useState(book.places?.length || 0)
  const host = useRef<HTMLDivElement>(null),
    view = useRef<ReturnType<typeof viewElement> | null>(null)
  const [error, setError] = useState(false),
    [size, font] = useState(Number(localStorage.getItem('size')) || 19),
    [progress, setProgress] = useState<number>()
  const fontURL = useRef('')
  useReadingTime(prefs().tracking && progress !== undefined && !editing && !error)
  const [selection, pick] = useState<{ text: string; cfi: string; doc: Document }>()
  const [speed, setSpeed] = useState(preferredSpeed)
  const styleDialog = useRef<HTMLDialogElement>(null)
  const [panel, settings] = useState(false)
  useLayoutEffect(() => {
    if (panel) styleDialog.current?.showModal()
  }, [panel])
  const [family, face] = useState(localStorage.getItem('family') || 'serif')
  const [spacing, leading] = useState(Number(localStorage.getItem('leading')) || 1.65)
  const [margin, inset] = useState(Number(localStorage.getItem('margin')) || 6)
  const [layout, setLayout] = useState(() => localStorage.getItem('pageLayout') || 'auto')
  const [area, setArea] = useState({ width: 0, height: 0 })
  const [reflowable, setReflowable] = useState(false)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(
      ([
        {
          contentRect: { width, height }
        }
      ]) => setArea({ width, height })
    )
    observer.observe(host.current!)
    return () => observer.disconnect()
  }, [])
  const supportsSpread =
    reflowable &&
    area.width > area.height &&
    area.height >= 360 &&
    area.width >= Math.max(760, size * 36)
  const spread = supportsSpread && layout !== 'single' && (layout === 'double' || area.width >= 900)
  useLayoutEffect(() => {
    const renderer = view.current?.renderer
    if (!renderer || !reflowable || !area.width) return
    renderer.setAttribute('max-column-count', spread ? '2' : '1')
    renderer.setAttribute('gap', (spread ? margin : margin * 2) + '%')
    // Foliate divides the available width by the maximum line width.
    renderer.setAttribute('max-inline-size', Math.ceil(area.width / (spread ? 2 : 1)) + 'px')
    renderer.render?.()
  }, [area, spread, margin, reflowable])
  function style(v: ReturnType<typeof viewElement>, s: number) {
    v.renderer.setStyles?.(
      (fontURL.current ? `@font-face{font-family:UserFont;src:url("${fontURL.current}")}` : '') +
        `@font-face{font-family:Literata;src:url('${new URL(literata, location.href)}')}@font-face{font-family:Atkinson;src:url('${new URL(atkinson, location.href)}')}body{font-size:` +
        s +
        `px!important;line-height:${spacing}!important;font-family:${family}!important;color:${night ? '#ededed' : '#141414'}!important}
        html:root,html:root body{background:${pageColor}!important;color-scheme:${night ? 'dark' : 'light'}!important}`
    )
  }
  useLayoutEffect(() => {
    if (view.current?.renderer) style(view.current, size)
  }, [family, size, spacing, night, paper])
  useLayoutEffect(() => {
    let stopped = false
    let disconnect: (() => void) | undefined
    const v = viewElement()
    view.current = v
    host.current!.append(v)
    async function start() {
      const file =
        fixtures && book.id.length === 1
          ? new File([await (await fetch('/samples/' + book.id + '.epub')).blob()], 'sample.epub', {
              type: 'application/epub+zip'
            })
          : book.onDisk
            ? (importedFiles.get(book) ?? (await readerSource(book.id)))
            : await (await db).get('files', book.id)
      if (stopped) return
      if (prefs().font) {
        const font = await getFont().catch(() => null)
        if (stopped) return
        if (font) fontURL.current = URL.createObjectURL(font)
      }
      await v.open(file)
      if (stopped) {
        closeFoliateView(v)
        return
      }
      const target = v.book.transformTarget
      target?.addEventListener('load', (e) => {
        const d = (e as CustomEvent).detail
        if (d.isScript) d.allow = false
      })
      target?.addEventListener('data', (e) => {
        const d = (e as CustomEvent).detail
        d.data = Promise.resolve(d.data)
          .then((data) =>
            typeof data === 'string' && isPage(d.type) ? inertPage(data, d.type) : data
          )
          .catch(() => '')
      })
      v.addEventListener('external-link', (e) => e.preventDefault())
      v.addEventListener('draw-annotation', (e) => {
        const { draw, annotation } = (e as CustomEvent).detail
        draw(Overlayer.highlight, { color: annotation.color })
      })
      v.addEventListener('create-overlay', () => {
        for (const p of current.current.places || [])
          if (p.color) void v.addAnnotation({ value: p.cfi, color: p.color }).catch(() => {})
      })
      v.addEventListener('load', (e) => {
        const doc: Document = (e as CustomEvent).detail.doc
        // Keep horizontal drags in the paginator rather than browser history.
        doc.documentElement.style.overscrollBehaviorX = 'none'
        doc.documentElement.style.touchAction = 'pan-y pinch-zoom'
        doc.addEventListener('selectionchange', () => {
          const sel = doc.getSelection()
          if (!sel?.rangeCount || !sel.toString().trim()) {
            pick(undefined)
            return
          }
          const cfi = v.getCFI((e as CustomEvent).detail.index, sel.getRangeAt(0))
          pick({ cfi, text: sel.toString(), doc })
        })
        doc.addEventListener('click', (ev) => {
          if (
            ev.defaultPrevented ||
            !doc.getSelection()?.isCollapsed ||
            (ev.target as Element)?.closest?.('a')
          )
            return
          hide((old) => !old)
        })
      })
      disconnect = connectTurns(v.renderer, host.current!)
      setReflowable(v.renderer.localName === 'foliate-paginator')
      v.renderer.setAttribute('margin', '8px')
      style(v, size)
      v.addEventListener('relocate', (e) => {
        const { cfi, fraction } = (e as CustomEvent).detail
        if (stopped || !cfi) return
        window.dispatchEvent(new Event('interleaf-turn'))
        const info = (e as CustomEvent).detail
        locate({
          chapter: info.tocItem?.label || 'Section ' + ((info.section?.current || 0) + 1),
          minutes: Math.ceil(info.time?.total || 0),
          index: info.section?.current || 0
        })
        setProgress(fraction)
        current.current = { ...current.current, cfi, fraction, time: Date.now() }
        save(current.current)
      })
      await v.init({ lastLocation: book.cfi, showTextStart: !book.cfi })
    }
    start().catch(() => {
      if (!stopped) {
        hide(false)
        setError(true)
      }
    })
    return () => {
      stopped = true
      if (fontURL.current) URL.revokeObjectURL(fontURL.current)
      disconnect?.()
      if (v.book) closeFoliateView(v)
      else v.remove()
    }
  }, [])
  return (
    <article
      data-paper={paper}
      style={{ backgroundColor: pageColor }}
      data-immersive={native || undefined}
      data-spread={spread || undefined}
      className={(night ? 'night ' : '') + (hidden && !editing ? 'quiet' : '')}
    >
      {selection && !editing && !panel && (
        <div className="palette" onPointerDown={(e) => e.preventDefault()}>
          {['#ffc229', '#39bf91', '#fa7298'].map((color, i) => (
            <button
              key={color}
              aria-label={t(
                'Highlight ' + ['yellow', 'green', 'pink'][i],
                'تظليل ' + ['أصفر', 'أخضر', 'وردي'][i]
              )}
              style={{ background: color }}
              onClick={() => {
                const { text, cfi, doc } = selection
                const b = current.current
                const mark = { text, cfi, color, date: Date.now(), fraction: b.fraction || 0 }
                current.current = {
                  ...b,
                  places: [mark, ...(b.places || []).filter((p) => !p.color || p.cfi !== cfi)]
                }
                save(current.current)
                refresh(current.current.places!.length)
                void view.current?.addAnnotation({ value: cfi, color })
                doc.getSelection()?.removeAllRanges()
                pick(undefined)
              }}
            />
          ))}
          {prefs().online && (
            <a
              className="define"
              target="_blank"
              rel="noreferrer"
              href={
                'https://en.wiktionary.org/wiki/' +
                encodeURIComponent(selection.text.trim().slice(0, 90))
              }
              aria-label={t('Look up on Wiktionary')}
            >
              {t('Define')}
            </a>
          )}
          <button
            aria-label={t('Cancel highlight')}
            onClick={() => {
              selection.doc.getSelection()?.removeAllRanges()
              pick(undefined)
            }}
          >
            <X />
          </button>
        </div>
      )}
      {panel && (
        <dialog
          ref={styleDialog}
          className="sheet type"
          aria-labelledby="style-heading"
          onClose={() => settings(false)}
          onClick={(e) => {
            if (
              e.target === e.currentTarget &&
              e.clientY < e.currentTarget.getBoundingClientRect().top
            )
              e.currentTarget.close()
          }}
        >
          <button type="button" onClick={() => styleDialog.current?.close()}>
            {t('Done')}
          </button>
          <h2 id="style-heading">{t('Reading style')}</h2>
          {reflowable && (supportsSpread || layout === 'double') && (
            <fieldset>
              <legend>{t('Page layout', 'تخطيط الصفحات')}</legend>
              <div className="speed">
                {[
                  ['auto', t('Auto', 'تلقائي')],
                  ['single', t('One page', 'صفحة واحدة')],
                  ['double', t('Two pages', 'صفحتان')]
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={layout === key}
                    disabled={key === 'double' && !supportsSpread}
                    onClick={() => {
                      setLayout(key)
                      localStorage.setItem('pageLayout', key)
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {!supportsSpread && (
                <p>
                  {t(
                    'Using one page until the window is wide enough.',
                    'تُعرض صفحة واحدة حتى تتسع النافذة.'
                  )}
                </p>
              )}
            </fieldset>
          )}
          <fieldset>
            <legend>{t('Page turn')}</legend>
            <div className="speed">
              {(Object.keys(speeds) as Speed[]).map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={name === speed}
                  onClick={() => {
                    setSpeed(name)
                    localStorage.setItem('turnSpeed', name)
                    window.dispatchEvent(new Event('interleaf-speed'))
                  }}
                >
                  {t(name)}
                </button>
              ))}
            </div>
            <small className="motion-note">
              {t('Animations are off while reduced motion is enabled.')}
            </small>
          </fieldset>
          <label>
            {t('Paper')}
            <select
              value={paper}
              onChange={(e) => {
                tint(e.target.value)
                localStorage.setItem('paper', e.target.value)
                toggle(false)
                localStorage.setItem('night', 'false')
              }}
            >
              {['Ivory', 'Sepia', 'White'].map((p) => (
                <option key={p} value={p}>
                  {t(p)}
                </option>
              ))}
            </select>
          </label>
          {native && (
            <>
              <label>
                {t('Keep screen awake')}
                <input
                  type="checkbox"
                  checked={awake}
                  onChange={(e) => {
                    stay(e.target.checked)
                    localStorage.setItem('awake', String(e.target.checked))
                  }}
                />
              </label>
              <label>
                {t('Lock orientation')}
                <input
                  type="checkbox"
                  checked={locked}
                  onChange={(e) => {
                    lock(e.target.checked)
                    localStorage.setItem('locked', String(e.target.checked))
                  }}
                />
              </label>
            </>
          )}
          <label>
            {t('Typeface')}
            <select
              value={family}
              onChange={(e) => {
                face(e.target.value)
                localStorage.setItem('family', e.target.value)
              }}
            >
              {[
                'serif',
                'sans-serif',
                'monospace',
                'Literata',
                'Atkinson',
                ...(prefs().font ? ['UserFont'] : [])
              ].map((f) => (
                <option key={f} value={f}>
                  {f === 'UserFont' ? prefs().font : t(f)}
                </option>
              ))}
            </select>
          </label>
          {(
            [
              ['Text size', size, 14, 32, 1, font, 'size'],
              ['Line height', spacing, 1.2, 2.1, 0.05, leading, 'leading'],
              ['Margins', margin, 2, 14, 1, inset, 'margin']
            ] as const
          ).map(([title, value, min, max, step, update, key]) => (
            <label key={title}>
              {t(title)}
              <input
                type="range"
                value={value}
                min={min}
                max={max}
                step={step}
                onChange={(e) => {
                  update(Number(e.target.value))
                  localStorage.setItem(key, e.target.value)
                }}
              />
              {value}
            </label>
          ))}
        </dialog>
      )}
      {editing && (
        <form
          className="sheet"
          onSubmit={(e) => {
            e.preventDefault()
            const b = editing
            if (!b.cfi) return
            current.current = {
              ...b,
              places: [
                { cfi: b.cfi, fraction: b.fraction || 0, text: draft.trim(), date: Date.now() },
                ...(b.places || [])
              ]
            }
            save(current.current)
            write('')
            edit(null)
            refresh(count + 1)
          }}
        >
          <h2>{t('Save this page')}</h2>
          <textarea
            autoFocus
            placeholder={t('Add a thought (optional)')}
            value={draft}
            onChange={(e) => write(e.target.value)}
          />
          <div>
            <button type="button" onClick={() => edit(null)}>
              {t('Cancel')}
            </button>
            <button className="add">{t('Save to journal')}</button>
          </div>
        </form>
      )}
      {hidden && (
        <button className="show-controls" onClick={() => hide(false)}>
          {t('Show reading controls')}
        </button>
      )}
      <header inert={hidden}>
        <button aria-label={t('Back to library')} onClick={exit}>
          <ArrowLeft />
        </button>
        <span>{book.title}</span>
        <ReaderTools reader={view.current} location={position} />
        <button
          aria-label={t('Save page')}
          disabled={progress === undefined}
          onClick={() => edit(current.current)}
        >
          <NotebookPen size={20} />
          {count > 0 && <sup>{count}</sup>}
        </button>
        <button
          aria-label={t('Night mode')}
          aria-pressed={night}
          onClick={() => {
            toggle(!night)
            localStorage.setItem('night', String(!night))
          }}
        >
          {night ? <Sun size={19} /> : <Moon size={19} />}
        </button>
        <button aria-label={t('Reading style')} onClick={() => settings(true)}>
          {t('Aa')}
        </button>
      </header>
      {error && <p role="alert">{t('Couldn’t open this book. Try a DRM-free EPUB.')}</p>}
      <div ref={host} className="pages" onClick={() => hide((old) => !old)} />
      <footer inert={hidden}>
        <input
          className="seek"
          type="range"
          aria-label={t('Reading position')}
          min="0"
          max="1000"
          disabled={progress === undefined}
          value={seek ?? Math.round((progress || 0) * 1000)}
          onChange={(e) => slide(Number(e.target.value))}
          onPointerCancel={() => slide(undefined)}
          onPointerUp={(e) => {
            void view.current?.goToFraction(Number(e.currentTarget.value) / 1000)
            slide(undefined)
          }}
          onKeyUp={(e) => {
            if (seek != null) {
              void view.current?.goToFraction(Number(e.currentTarget.value) / 1000)
              slide(undefined)
            }
          }}
        />
        <button
          disabled={progress === undefined}
          aria-label={t('Previous page')}
          onClick={() => view.current?.prev()}
        >
          <ChevronLeft />
        </button>
        <output aria-label={t('Reading progress')}>
          {progress === undefined
            ? error
              ? t('Unavailable', 'غير متاح')
              : t('Opening…', 'جارٍ الفتح…')
            : Math.round(seek == null ? progress * 100 : seek / 10) + '%'}
        </output>
        <button
          disabled={progress === undefined}
          aria-label={t('Next page')}
          onClick={() => view.current?.next()}
        >
          <ChevronRight />
        </button>
      </footer>
    </article>
  )
}

function BookButton({
  hold,
  tap,
  children,
  className
}: {
  hold: (anchor: HTMLButtonElement) => void
  tap: () => void
  children: React.ReactNode
  className?: string
}) {
  const button = useRef<HTMLButtonElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const start = useRef({ x: 0, y: 0 })
  const blocked = useRef(false)
  function stop() {
    window.clearTimeout(timer.current)
  }
  useEffect(() => stop, [])
  function menu() {
    stop()
    blocked.current = true
    if (button.current) hold(button.current)
  }
  return (
    <button
      className={className}
      ref={button}
      data-book-button=""
      aria-haspopup="dialog"
      aria-description={t('Hold for quick actions', 'اضغط مطولًا للإجراءات السريعة')}
      onPointerDown={(e) => {
        stop()
        if (!e.isPrimary || e.button !== 0) return
        blocked.current = false
        start.current = { x: e.clientX, y: e.clientY }
        timer.current = window.setTimeout(() => {
          menu()
          if (native) void surface.longPress().catch(() => {})
        }, 450)
      }}
      onPointerMove={(e) => {
        if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) {
          stop()
          blocked.current = true
        }
      }}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onPointerUp={stop}
      onContextMenu={(e) => {
        e.preventDefault()
        menu()
      }}
      onKeyDown={(e) => {
        if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
          e.preventDefault()
          menu()
        }
      }}
      onClick={(e) => {
        if (!blocked.current || e.detail === 0) tap()
      }}
    >
      {children}
    </button>
  )
}
function App() {
  const [quick, setQuick] = useState<Book>()
  const anchor = useRef<HTMLButtonElement>(null)
  const menuPress = useRef(false)
  const popup = useRef<HTMLDialogElement>(null)
  function showQuick(book: Book, el: HTMLButtonElement) {
    anchor.current = el
    setQuick(book)
  }
  useLayoutEffect(() => {
    const dialog = popup.current,
      trigger = anchor.current
    if (!quick || !dialog || !trigger) return
    menuPress.current = false
    dialog.showModal()
    function position() {
      const rect = trigger!.getBoundingClientRect()
      const width = dialog!.offsetWidth,
        height = dialog!.offsetHeight
      const right = rect.right + 8,
        left = rect.left - width - 8
      const beside = right + width <= innerWidth - 12 || left >= 12
      const x = beside
        ? right + width <= innerWidth - 12
          ? right
          : left
        : rect.left + (rect.width - width) / 2
      const y = beside
        ? rect.top
        : rect.bottom + height + 20 <= innerHeight
          ? rect.bottom + 8
          : rect.top - height - 8
      dialog!.style.left = Math.max(12, Math.min(x, innerWidth - width - 12)) + 'px'
      dialog!.style.top = Math.max(12, Math.min(y, innerHeight - height - 12)) + 'px'
    }
    position()
    window.addEventListener('resize', position)
    return () => {
      window.removeEventListener('resize', position)
    }
  }, [quick])

  const p = usePreferences(),
    [preferences, configure] = useState<boolean | 'updates'>(false)
  const [books, set] = useState<Book[]>([]),
    [active, open] = useState<Book>(),
    [query, search] = useState(''),
    [filter, choose] = useState('All'),
    [error, warn] = useState(''),
    [busy, wait] = useState(false)
  const [editingBook, editor] = useState(false),
    [data, manage] = useState(false),
    [notice, report] = useState('')
  const [shelf, selectShelf] = useState(''),
    [order, sort] = useState('Recent'),
    [ready, loaded] = useState(false)
  const [createdShelves, setCreatedShelves] = useState<string[]>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('interleaf-shelves') || '[]')
      return Array.isArray(stored) ? stored.filter((x): x is string => typeof x === 'string') : []
    } catch {
      return []
    }
  })
  const [creatingShelf, createShelf] = useState(false)
  const [shelfName, renameShelf] = useState('')
  const [libraryTools, showLibraryTools] = useState(false)
  const [libraryActions, showLibraryActions] = useState(false)
  const shelves = [
    ...new Set([...createdShelves, ...books.map((b) => b.shelf).filter((x): x is string => !!x)])
  ].sort()
  const [recovery, checkpoint] = useState<number>()
  const [detail, show] = useState<string>()
  const selected = books.find((b) => b.id === detail)
  const [tab, go] = useState('Home')
  const updates = useUpdates(
    p.updates,
    ready &&
      !quick &&
      tab === 'Home' &&
      !active &&
      !detail &&
      !preferences &&
      !editingBook &&
      !data &&
      !busy
  )
  const [limit, showMore] = useState(48)
  useEffect(() => showMore(48), [query, filter, shelf, order])
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const listener = Android.addListener('backButton', () => {
      if (transferring.current) return
      const modal = document.querySelector<HTMLDialogElement>('dialog[open]')
      if (modal) {
        modal.close()
        return
      }
      const cancel = document.querySelector<HTMLButtonElement>('.sheet button[type="button"]')
      if (cancel) cancel.click()
      else if (preferences) configure(false)
      else if (active) open(undefined)
      else if (detail) show(undefined)
      else if (query) search('')
      else if (tab !== 'Home') go('Home')
      else Android.minimizeApp()
    })
    return () => {
      void listener.then((l) => l.remove())
    }
  }, [preferences, active, tab, query, detail])
  const [syncPending, retrySync] = useState(false)
  const transferring = useRef(false)
  const picker = useRef<HTMLInputElement>(null)
  const latestAdd = useRef(add)
  latestAdd.current = add
  useEffect(() => {
    if (!native || !ready) return
    const listener = storage.addListener('epub', async () => {
      try {
        const { path } = await storage.incoming()
        if (!path) return
        const opt = { directory: Directory.Cache, path }
        let moved = false
        try {
          moved = !!(await latestAdd.current(await readEpubFile(opt), path))
        } finally {
          if (!moved) await Filesystem.deleteFile(opt).catch(() => {})
        }
      } catch {
        warn('Could not open the shared EPUB. Try Import.')
      }
    })
    return () => {
      void listener.then((l) => l.remove())
    }
  }, [ready])
  async function snapshot(records: Book[]) {
    const stored = records.filter((b) => !samples.includes(b))
    if (!stored.length) return
    const d = await db
    const byId = new Map(stored.map((b) => [b.id, b]))
    const blob = await backup(stored, (id) =>
      byId.get(id)?.onDisk ? readNative(id) : d.get('files', id)
    )
    const stamp = Date.now()
    await d.put(
      'files',
      new File([blob], 'recovery.interleaf', { lastModified: stamp }),
      'recovery'
    )
    checkpoint(stamp)
  }
  useEffect(() => {
    if (!ready) return
    let stale = false
    void db
      .then((d) => d.get('files', 'recovery'))
      .then((f: File | undefined) => {
        if (stale) return
        if (f) checkpoint(f.lastModified)
        if (!busy && !active && (!f || Date.now() - f.lastModified > 86400000))
          return snapshot(books)
      })
      .catch(() => warn('Local recovery copy unavailable. Create a manual backup.'))
    return () => {
      stale = true
    }
  }, [ready, active, books, busy])
  async function remove(b: Book) {
    if (
      !confirm(
        t(
          'Delete “' +
            b.title +
            '” from your library? Its local copy, notes and review will be removed.',
          'هل تريد حذف «' + b.title + '» من مكتبتك مع نسخته المحلية وملاحظاته ومراجعته؟'
        )
      )
    )
      return
    try {
      const d = await db
      try {
        await snapshot(books)
      } catch {
        if (
          !confirm(
            t(
              'Could not create a recovery copy. Delete anyway?',
              'تعذّر إنشاء نسخة استعادة. هل تريد الحذف رغم ذلك؟'
            )
          )
        )
          return
      }
      if (native) await storage.remove({ id: b.id })
      const tx = d.transaction(['books', 'files'], 'readwrite')
      await Promise.all([
        tx.objectStore('books').delete(b.id),
        tx.objectStore('files').delete(b.id),
        tx.done
      ])
      if (b.onDisk) await eraseNative(b.id).catch(() => warn('File cleanup incomplete.'))
      if (b.id.length === 1) localStorage.setItem('hidden/' + b.id, '1')
      set((old) => old.filter((x) => x.id !== b.id))
      show(undefined)
      editor(false)
      selectShelf('')
    } catch {
      alert(t('Could not remove this book.', 'تعذّر حذف هذا الكتاب.'))
    }
  }
  async function transfer(file?: File) {
    wait(true)
    report('')
    try {
      const d = await db
      if (!file) {
        await deliver(
          'Interleaf-' + new Date().toISOString().slice(0, 10) + '.interleaf',
          await backup(
            books.filter((b) => !samples.includes(b)),
            (id) => (books.find((b) => b.id === id)?.onDisk ? readNative(id) : d.get('files', id))
          )
        )
        report('Backup prepared. Keep a copy outside the app.')
      } else {
        const rows = (await unpack(file)).filter(
          ({ book }) =>
            (fixtures || !/^[012]$/.test(book.id)) &&
            !books.some((b) => b.id === book.id && !samples.includes(b))
        )
        if (!rows.length) {
          report('All books already exist. Nothing changed.')
          return
        }
        if (
          !confirm(
            t(
              'Restore ' + rows.length + ' books? Existing records will be kept.',
              'هل تريد استعادة الكتب (' + rows.length + ')؟ ستبقى السجلات الحالية.'
            )
          )
        )
          return
        const tx = d.transaction(['books', 'files'], 'readwrite')
        const writes: Promise<unknown>[] = [tx.done]
        for (const row of rows) {
          writes.push(tx.objectStore('books').put(row.book, row.book.id))
          if (row.file) writes.push(tx.objectStore('files').put(row.file, row.book.id))
        }
        await Promise.all(writes)
        set((old) => [
          ...rows.map((r) => r.book),
          ...old.filter((b) => !rows.some((r) => r.book.id === b.id))
        ])
        report(
          t(
            'Restored ' + rows.length + (rows.length === 1 ? ' book.' : ' books.'),
            'تمت استعادة الكتب (' + rows.length + ').'
          )
        )
      }
    } catch {
      report(
        file
          ? 'Restore failed. Check the mobile backup and storage.'
          : 'Export canceled or unavailable.'
      )
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    library()
      .then((rows) =>
        set(
          [
            ...rows.filter((b) => fixtures || !/^[012]$/.test(b.id)),
            ...samples.filter(
              (b) => !localStorage.getItem('hidden/' + b.id) && !rows.some((r) => r.id === b.id)
            )
          ].sort((a, b) => b.time - a.time)
        )
      )
      .then(() => loaded(true))
      .catch(async () => {
        warn('Local storage unavailable.')
        if (
          native &&
          (await db.then((d) => d.get('files', 'pending-attachment')).catch(() => false))
        )
          retrySync(true)
      })
  }, [])
  useEffect(() => {
    if (shelf && !createdShelves.includes(shelf) && !books.some((b) => b.shelf === shelf))
      selectShelf('')
  }, [books, shelf, createdShelves])
  function save(b: Book) {
    set((old) => [b, ...old.filter((x) => x.id !== b.id)].sort((a, b) => b.time - a.time))
    persist(b).catch(() => warn('Could not save changes. Check device storage.'))
  }
  function toggleFinished(b: Book) {
    save({
      ...b,
      status: stateOf(b) === 'Finished' ? (b.cfi ? 'Reading' : 'Want to read') : 'Finished'
    })
  }
  async function add(file: File, staged?: string, target?: Book, wikisource?: string) {
    if (transferring.current || busy || syncPending) return
    transferring.current = true
    wait(true)
    warn('')
    let parsed: Awaited<ReturnType<typeof makeBook>> | undefined
    try {
      if (!/\.epub$/i.test(file.name) || file.size > maxSize) {
        warn('Choose an EPUB up to 300 MB.')
        return
      }
      const id = await fingerprint(file)
      const known = books.find((b) => b.id === id)
      if (known && !target) {
        if (wikisource && !known.wikisource) {
          const updated = { ...known, wikisource }
          save(updated)
          open(updated)
          return
        }
        open(known)
        return
      }
      parsed = await makeBook(file)
      const m = parsed.metadata
      const cover = await thumbnail(parsed).catch(() => undefined)
      const b: Book = {
        id,
        onDisk: native,
        wikisource,
        cover,
        title: label(m.title) || file.name.slice(0, -5),
        author: label(m.author) || 'Unknown author',
        subjects: Array.isArray(m.subject)
          ? m.subject
              .slice(0, 32)
              .map(label)
              .map((v: string) => v.trim())
              .filter((v: string) => v.length > 0 && v.length <= 100)
          : [],
        time: Date.now()
      }
      if (target) {
        const question = known
          ? t(
              'Merge “' +
                known.title +
                '” into “' +
                target.title +
                '”? This keeps the EPUB position, both journals and favorites. This record takes priority for conflicting details, rating and cover.',
              'دمج «' +
                known.title +
                '» مع «' +
                target.title +
                '»؟ سيُحفظ موضع القراءة والملاحظات والمفضلة وتُعطى الأولوية لبيانات هذا السجل وتقييمه وغلافه.'
            )
          : t(
              'Attach “' +
                b.title +
                '” by ' +
                b.author +
                ' to “' +
                target.title +
                '”? Your notes and edits will stay with this book.',
              'إرفاق «' +
                b.title +
                '» بالكتاب «' +
                target.title +
                '» مع الاحتفاظ بملاحظاتك وتعديلاتك؟'
            )
        if (!confirm(question)) return
        if (known) await snapshot(books)
        const d = await db
        const dates = new Set<number>()
        const places = [...(target.places || []), ...(known?.places || [])].map((place) => {
          let date = place.date
          if (!Number.isSafeInteger(date)) date = Date.now()
          while (dates.has(date)) date = Number.isSafeInteger(date + 1) ? date + 1 : Date.now()
          dates.add(date)
          return date === place.date ? place : { ...place, date }
        })
        const attached: Book = {
          ...known,
          ...target,
          subjects: [
            ...new Set([
              ...(target.subjects || []),
              ...(known?.subjects || []),
              ...(b.subjects || [])
            ])
          ].slice(0, 32),
          id,
          manual: false,
          onDisk: known ? known.onDisk : native,
          author: target.author === 'Unknown author' ? known?.author || b.author : target.author,
          cover: target.cover || known?.cover || cover,
          marked: target.marked || known?.marked,
          rating: target.rating ?? known?.rating,
          shelf: target.shelf || known?.shelf,
          status:
            known?.cfi && target.status === 'Want to read'
              ? known.status || 'Reading'
              : target.status || known?.status,
          cfi: known?.cfi,
          fraction: known?.fraction,
          time: Date.now(),
          review: [...new Set([target.review, known?.review].filter(Boolean))].join('\n\n'),
          places
        }
        const pending = { from: target.id, to: id }
        if (native && !known) {
          await d.put('files', { ...pending, staging: true }, 'pending-attachment')
        }
        try {
          if (native && !known) {
            await storeNative(id, file)
            await storage.verifyImport({ id })
          }
          const tx = d.transaction(['books', 'files'], 'readwrite')
          const files = tx.objectStore('files'),
            records = tx.objectStore('books')
          try {
            await Promise.all([
              native
                ? files.put(pending, 'pending-attachment')
                : known
                  ? undefined
                  : files.put(file, id),
              records.put(attached, id),
              records.delete(target.id),
              tx.done
            ])
          } catch (error) {
            try {
              tx.abort()
            } catch {
              /* Already aborted by IndexedDB. */
            }
            await tx.done.catch(() => {})
            throw error
          }
        } catch (e) {
          if (native && !known) await finishAttachment()
          throw e
        }
        if (native)
          try {
            await finishAttachment()
          } catch {
            retrySync(true)
            return
          }
        set((old) => [attached, ...old.filter((x) => x.id !== target.id && x.id !== id)])
        show(id)
        return true
      }
      if (native) {
        try {
          if (!staged) await storeNative(id, file)
          await storage.verifyImport({ id, staged })
        } catch (e) {
          if (!staged) await eraseNative(id).catch(() => {})
          throw e
        }
      }
      const tx = (await db).transaction(['files', 'books'], 'readwrite')
      await Promise.all([
        native ? undefined : tx.objectStore('files').put(file, id),
        tx.objectStore('books').put(b, id),
        tx.done
      ])
      set((old) => [b, ...old])
      choose('All')
      selectShelf('')
      search('')
      const current = { ...b }
      if (native) importedFiles.set(current, file)
      open(current)
      return true
    } catch {
      warn('Couldn’t import this EPUB. Check the file and available storage.')
    } finally {
      transferring.current = false
      parsed?.destroy()
      wait(false)
    }
  }
  if (syncPending)
    return (
      <main>
        <p role="alert">
          {t(
            'Attachment saved. Restart to finish updating the library.',
            'تم حفظ المرفق. أعد التشغيل لإكمال تحديث المكتبة.'
          )}
        </p>
        <button className="add" onClick={() => location.reload()}>
          {t('Restart', 'إعادة التشغيل')}
        </button>
      </main>
    )
  if (active)
    return <Reader key={active.id} book={active} save={save} exit={() => open(undefined)} />
  if (preferences)
    return (
      <Settings
        focusUpdates={preferences === 'updates'}
        updates={updates}
        p={p}
        close={() => configure(false)}
        inspect={async () => {
          const d = await db
          const imported = books.filter((b) => !b.manual && b.id.length > 1)
          let total = 0
          for (const b of imported)
            total += b.onDisk
              ? (
                  await Filesystem.stat({
                    path: 'epubs/' + b.id + '.epub',
                    directory: Directory.Data
                  })
                ).size
              : (await d.get('files', b.id))?.size || 0
          return {
            books: total,
            count: imported.length,
            recovery: (await d.get('files', 'recovery'))?.size || 0
          }
        }}
        backup={() => {
          configure(false)
          go('Library')
          report('')
          manage(true)
        }}
        guide={() => {
          change({ guide: true })
          search('')
          go('Home')
          configure(false)
        }}
      />
    )
  async function saveCatalogBook(b: Book) {
    await persist(b)
    set((old) => [b, ...old])
  }
  if (selected)
    return (
      <main className="detail" inert={busy} aria-busy={busy}>
        {editingBook && (
          <BookEditor
            book={selected}
            shelves={shelves}
            close={() => editor(false)}
            save={(b) => {
              save(b)
              editor(false)
            }}
            remove={remove}
          />
        )}
        {error && <p role="alert">{t(error)}</p>}
        <header>
          <button aria-label={t('Back')} onClick={() => show(undefined)}>
            <ArrowLeft />
          </button>
          {t('Book details')}
          <button
            aria-label={t('Favorite')}
            onClick={() => save({ ...selected, marked: !selected.marked })}
          >
            <Bookmark fill={selected.marked ? 'currentColor' : 'none'} />
          </button>
        </header>
        <div className="book-layout">
          <div className="book-overview">
            <Cover book={selected} />
            <div>
              <div className="book-state">
                {t(stateOf(selected))}
                {selected.shelf && ' · ' + selected.shelf}
                {stateOf(selected) === 'Finished' && ' · 100%'}
              </div>
              <h2 dir="auto">{selected.title}</h2>
              <span dir="auto">
                {selected.author === 'Unknown author' ? t(selected.author) : selected.author}
              </span>

              <div className="stars">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    aria-pressed={selected.rating === n}
                    aria-label={n + t(n === 1 ? ' star' : ' stars', ' نجوم')}
                    onClick={() => save({ ...selected, rating: selected.rating === n ? 0 : n })}
                  >
                    <Star fill={(selected.rating || 0) >= n ? '#bf8526' : 'none'} />
                  </button>
                ))}
              </div>
              {selected.manual ? (
                <>
                  <button className="add" disabled={busy} onClick={() => picker.current?.click()}>
                    <BookOpen size={19} />
                    {busy ? t('Working…') : t('Attach EPUB', 'إرفاق EPUB')}
                  </button>
                  <input
                    hidden
                    ref={picker}
                    type="file"
                    accept=".epub,application/epub+zip"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      if (file) void add(file, undefined, selected)
                    }}
                  />
                </>
              ) : (
                <button className="add" onClick={() => open(selected)}>
                  <BookOpen size={19} />
                  {selected.cfi
                    ? t('Resume') + ' · ' + Math.round(bookProgress(selected) * 100) + '%'
                    : t('Start reading')}
                </button>
              )}
            </div>
            <div className="book-tools">
              <button onClick={() => toggleFinished(selected)}>
                <CheckCircle2 size={17} />
                {stateOf(selected) === 'Finished'
                  ? t('Mark unread', 'وضع علامة غير مقروء')
                  : t('Mark as read', 'وضع علامة مقروء')}
              </button>
              <button className="edit-book" onClick={() => editor(true)}>
                <Pencil size={17} />
                {t('Edit book')}
              </button>
              {!editingBook && (
                <button className="delete-book" onClick={() => remove(selected)}>
                  <Trash2 size={17} />
                  {t('Delete book')}
                </button>
              )}
            </div>
          </div>
          <div className="book-journal">
            <h3>
              <NotebookPen size={20} />
              {t('From your journal')}
            </h3>
            <Notes books={[selected]} save={save} open={open} detail />
          </div>
        </div>
        <Similar books={books} book={selected} show={show} />
        {prefs().online && (
          <Discover
            key={selected.id}
            seed={selected}
            books={books}
            show={(id) => {
              show(id)
              window.scrollTo(0, 0)
            }}
            read={open}
            add={saveCatalogBook}
          />
        )}
      </main>
    )
  const latest = books.find((b) => b.cfi && !b.manual) || books.find((b) => !b.manual)
  const shown =
    tab === 'Home'
      ? books
      : books
          .filter(
            (b) =>
              (filter === 'All' ||
                (filter === 'Saved'
                  ? b.marked
                  : filter === 'Imported'
                    ? !b.manual && b.id.length > 1
                    : stateOf(b) === filter)) &&
              (!shelf || b.shelf === shelf) &&
              [b.title, b.author, b.isbn, b.shelf]
                .join(' ')
                .toLowerCase()
                .includes(query.trim().toLowerCase())
          )
          .sort((a, b) =>
            order === 'Title'
              ? a.title.localeCompare(b.title)
              : order === 'Author'
                ? a.author.localeCompare(b.author)
                : order === 'Rating'
                  ? (b.rating || 0) - (a.rating || 0)
                  : b.time - a.time
          )
  return (
    <main data-tab={tab}>
      {quick && (
        <dialog
          ref={popup}
          className="quick-actions"
          aria-label={t('Quick actions', 'إجراءات سريعة')}
          onClose={() => setQuick(undefined)}
          onClickCapture={(e) => {
            if (e.detail > 0 && !menuPress.current) e.stopPropagation()
          }}
          onPointerDown={(e) => {
            menuPress.current = true
          }}
          onClick={(e) => {
            if (menuPress.current && e.target === e.currentTarget) e.currentTarget.close()
          }}
        >
          <button
            onClick={() => {
              toggleFinished(quick)
              setQuick(undefined)
            }}
          >
            <CheckCircle2 />
            {stateOf(quick) === 'Finished'
              ? t('Mark unread', 'وضع علامة غير مقروء')
              : t('Mark as read', 'وضع علامة مقروء')}
          </button>
          <button
            onClick={() => {
              setQuick(undefined)
              save({ ...quick, marked: !quick.marked })
            }}
          >
            <Bookmark fill={quick.marked ? 'currentColor' : 'none'} />
            {quick.marked
              ? t('Remove from favorites', 'إزالة من المفضلة')
              : t('Add to favorites', 'إضافة إلى المفضلة')}
          </button>
          <button
            onClick={() => {
              setQuick(undefined)
              show(quick.id)
            }}
          >
            <Info />
            {t('Book details')}
          </button>
          <button
            onClick={() => {
              setQuick(undefined)
              show(quick.id)
              editor(true)
            }}
          >
            <Pencil />
            {t('Edit book')}
          </button>
          <button
            className="delete-book"
            onClick={() => {
              setQuick(undefined)
              void remove(quick)
            }}
          >
            <Trash2 />
            {t('Delete')}
          </button>
        </dialog>
      )}
      {editingBook && (
        <BookEditor
          shelves={shelves}
          initialShelf={shelf}
          close={() => editor(false)}
          save={(b) => {
            save(b)
            editor(false)
            show(b.id)
          }}
        />
      )}
      {creatingShelf && (
        <Sheet title="Create shelf" close={() => createShelf(false)}>
          <form
            className="book-editor fields"
            onSubmit={(e) => {
              e.preventDefault()
              const name = shelfName.trim()
              if (!name) return
              const next = [...new Set([...createdShelves, name])]
              try {
                localStorage.setItem('interleaf-shelves', JSON.stringify(next))
                setCreatedShelves(next)
                selectShelf(name)
                choose('All')
                search('')
                createShelf(false)
              } catch {
                warn('Could not save changes. Check device storage.')
              }
            }}
          >
            <label>
              {t('Shelf name', 'اسم الرف')}
              <input
                required
                maxLength={80}
                value={shelfName}
                onChange={(e) => renameShelf(e.target.value)}
              />
            </label>
            <button className="add" disabled={!shelfName.trim()}>
              {t('Create shelf', 'إنشاء رف')}
            </button>
          </form>
        </Sheet>
      )}
      {data && (
        <Sheet title="Library backup" close={() => manage(false)}>
          <p>
            {t(
              'Includes books, EPUB files, covers and journal entries. Store the unencrypted file privately. Restore adds missing books only.',
              'تشمل النسخة الكتب وملفات EPUB والأغلفة واليوميات. احفظ الملف غير المشفّر في مكان خاص. تُضاف الكتب المفقودة فقط.'
            )}
          </p>
          <div className="actions">
            <button disabled={busy} className="add" onClick={() => transfer()}>
              {t('Create backup')}
            </button>
            <label>
              {t('Restore')}
              <input
                hidden
                aria-label={t('Restore file')}
                disabled={busy}
                type="file"
                accept=".interleaf"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void transfer(f)
                  e.target.value = ''
                }}
              />
            </label>
          </div>
          {recovery && (
            <button
              disabled={busy}
              onClick={async () => {
                const file = await (await db).get('files', 'recovery')
                if (file) void transfer(file)
              }}
            >
              {t('Recover missing books', 'استعادة الكتب المفقودة')} ·{' '}
              {new Date(recovery).toLocaleDateString(p.language)}
            </button>
          )}
          <p>
            {t(
              'One local recovery copy is kept for up to the next snapshot. It includes deleted books until replaced.',
              'يحتفظ التطبيق بنسخة استعادة محلية واحدة تشمل الكتب المحذوفة حتى تُستبدل.'
            )}
          </p>
          <p role="status">{t(busy ? 'Working…' : notice)}</p>
        </Sheet>
      )}
      <header>
        <h1>
          <Leaf className="brand-leaf" aria-hidden="true" />
          {t('Interleaf')}
        </h1>
        <button
          className="preferences-trigger"
          aria-label={t('Settings')}
          onClick={() => configure(true)}
        >
          <Settings2 size={21} />
        </button>
        <button className="add" disabled={busy} onClick={() => picker.current?.click()}>
          <Plus size={18} />
          {t(busy ? 'Adding…' : 'Import')}
        </button>
        <input
          hidden
          type="file"
          ref={picker}
          accept=".epub,application/epub+zip"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) add(f)
            e.target.value = ''
          }}
        />
      </header>
      {error && <p role="alert">{t(error)}</p>}
      {tab === 'Home' && updates.status.version && (
        <button className="pref-line" onClick={() => configure('updates')}>
          {t('Update ready · Open Settings', 'التحديث جاهز · افتح الإعدادات')}{' '}
          {updates.status.version}
        </button>
      )}
      {tab === 'Discover' ? (
        <Discover read={open} books={books} show={show} add={saveCatalogBook}>
          <Classics
            books={books}
            read={open}
            importBook={(file, path, page) => add(file, path, undefined, page)}
          />
        </Discover>
      ) : tab === 'Journal' ? (
        <>
          <Notes books={books} save={save} open={open} />
        </>
      ) : (
        <>
          {tab === 'Home' && (
            <div className="home-overview">
              {p.featured && latest && !query && (
                <BookButton
                  className="hero"
                  hold={(el) => showQuick(latest, el)}
                  tap={() => open(latest)}
                >
                  <Cover book={latest} />
                  <div>
                    <small>{t(latest.cfi ? 'CONTINUE READING' : 'FEATURED READ')}</small>
                    <h2>{latest.title}</h2>
                    <span>
                      {latest.author === 'Unknown author' ? t(latest.author) : latest.author}
                      {latest.cfi || stateOf(latest) === 'Finished'
                        ? ' · ' + Math.round(bookProgress(latest) * 100) + '%'
                        : ''}
                    </span>
                    {(latest.cfi || stateOf(latest) === 'Finished') && (
                      <progress max={1} value={bookProgress(latest)} />
                    )}
                    <b>
                      {t(latest.cfi ? 'Resume' : 'Start reading')} <ArrowRight size={17} />
                    </b>
                  </div>
                </BookButton>
              )}
              {(p.activity || p.guide) && (
                <div className="home-side">
                  {p.activity && <Activity />}
                  {p.guide && (
                    <Guide
                      close={() => change({ guide: false })}
                      importBook={() => picker.current?.click()}
                    />
                  )}
                </div>
              )}
            </div>
          )}
          {tab === 'Home' && !p.guide && !p.featured && !p.activity && !p.shelf && (
            <button onClick={() => configure(true)}>{t('Customize home', 'تخصيص الرئيسية')}</button>
          )}
          {(tab !== 'Home' || p.shelf) && (
            <>
              <div className="heading">
                <h2>{t(tab === 'Home' ? 'On your shelf' : 'My library')}</h2>
                {tab === 'Home' && (
                  <button onClick={() => go('Library')}>
                    {t('View all')} <ChevronRight size={16} />
                  </button>
                )}
              </div>
              {tab === 'Library' && (
                <>
                  <SearchField
                    label="Search library"
                    placeholder={t('Search by title or author')}
                    value={query}
                    onChange={search}
                  />
                  <div className="library-toolbar">
                    <button
                      onClick={() => {
                        showLibraryTools(!libraryTools)
                        showLibraryActions(false)
                      }}
                      aria-expanded={libraryTools}
                    >
                      <SlidersHorizontal size={17} /> {t('Filters', 'التصفية')}
                      {filter !== 'All' || shelf || order !== 'Recent' ? ' •' : ''}
                    </button>
                    <button
                      onClick={() => {
                        renameShelf('')
                        createShelf(true)
                      }}
                    >
                      <Plus size={17} /> {t('Create shelf', 'إنشاء رف')}
                    </button>
                    <button
                      aria-label={t('Library actions', 'إجراءات المكتبة')}
                      aria-expanded={libraryActions}
                      onClick={() => {
                        showLibraryActions(!libraryActions)
                        showLibraryTools(false)
                      }}
                    >
                      <MoreHorizontal size={20} />
                    </button>
                  </div>
                  {libraryActions && (
                    <div className="actions library-actions library-panel">
                      <button onClick={() => editor(true)}>{t('Add manually')}</button>
                      <button
                        onClick={() => {
                          report('')
                          manage(true)
                        }}
                      >
                        {t('Backup')}
                      </button>
                    </div>
                  )}
                  {(filter !== 'All' || shelf || order !== 'Recent') && (
                    <div className="library-selection">
                      <span>
                        {[
                          filter !== 'All' ? t(filter) : '',
                          shelf,
                          order !== 'Recent' ? t(order) : ''
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      <button
                        onClick={() => {
                          choose('All')
                          selectShelf('')
                          sort('Recent')
                        }}
                      >
                        {t('Show all', 'عرض الكل')}
                      </button>
                    </div>
                  )}
                  {libraryTools && (
                    <div className="library-panel">
                      <nav className="book-filters" aria-label={t('Filter books')}>
                        {[
                          'All',
                          'Reading',
                          'Saved',
                          'Imported',
                          'Want to read',
                          'Finished',
                          'Dropped'
                        ].map((f) => (
                          <button key={f} aria-pressed={f === filter} onClick={() => choose(f)}>
                            {t(f)}
                          </button>
                        ))}
                      </nav>
                      <div className="actions filters">
                        <select
                          aria-label={t('Shelf')}
                          value={shelf}
                          onChange={(e) => selectShelf(e.target.value)}
                        >
                          <option value="">{t('All shelves')}</option>
                          {shelves.map((x) => (
                            <option key={x} value={x}>
                              {x}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label={t('Sort')}
                          value={order}
                          onChange={(e) => sort(e.target.value)}
                        >
                          {['Recent', 'Title', 'Author', 'Rating'].map((x) => (
                            <option key={x} value={x}>
                              {t(x)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                </>
              )}
              <section>
                {shown.slice(0, tab === 'Home' ? 6 : limit).map((b) => (
                  <div key={b.id} className="item">
                    <BookButton hold={(el) => showQuick(b, el)} tap={() => show(b.id)}>
                      <Cover book={b} />
                      <strong>{b.title}</strong>
                      <span dir="auto">
                        {b.author === 'Unknown author' ? t(b.author) : b.author}
                      </span>
                      {(stateOf(b) === 'Finished' || bookProgress(b) > 0) && (
                        <small className="tile-progress">
                          {Math.round(bookProgress(b) * 100)}% · {t(stateOf(b))}
                        </small>
                      )}
                    </BookButton>
                    <button
                      className="mark"
                      aria-label={t('Save', 'حفظ') + ' ' + b.title}
                      aria-pressed={!!b.marked}
                      onClick={() => save({ ...b, marked: !b.marked })}
                    >
                      <Bookmark size={17} fill={b.marked ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      className="tile-menu"
                      aria-label={t('Quick actions', 'إجراءات سريعة') + ' · ' + b.title}
                      onClick={(e) => showQuick(b, e.currentTarget)}
                    >
                      <MoreHorizontal size={20} />
                    </button>
                  </div>
                ))}
              </section>
              {tab === 'Library' && shown.length > limit && (
                <button className="collect" onClick={() => showMore((n) => n + 48)}>
                  {t('Show more books', 'عرض المزيد من الكتب')} · {limit} / {shown.length}
                </button>
              )}
              {ready && !shown.length && (
                <div className="empty-library">
                  <LibraryBig aria-hidden />
                  <p role="status">
                    {t(
                      query.trim()
                        ? 'No matching books.'
                        : shelf
                          ? 'No matching books on this shelf.'
                          : filter === 'Saved'
                            ? 'Tap a bookmark to save a book.'
                            : filter === 'Reading'
                              ? 'Open a book to start reading.'
                              : filter === 'Imported'
                                ? 'Import an EPUB to add it here.'
                                : filter !== 'All'
                                  ? t('No books marked “', 'لا توجد كتب بحالة «') +
                                    t(filter) +
                                    t('”.', '».')
                                  : 'Add a book to get started.'
                    )}
                  </p>
                  {tab === 'Library' && (filter !== 'All' || shelf || query) && (
                    <button
                      onClick={() => {
                        selectShelf('')
                        choose('All')
                        search('')
                      }}
                    >
                      {t('Reset filters')}
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}
      <nav className="dock" aria-label={t('Main')}>
        {(
          [
            ['Home', House],
            ['Library', LibraryBig],
            ['Discover', Compass],
            ['Journal', NotebookPen]
          ] as const
        ).map(([name, Icon]) => (
          <button
            key={name}
            aria-current={tab === name ? 'page' : undefined}
            onClick={() => {
              go(name)
              selectShelf('')
              search('')
              choose('All')
              window.scrollTo(0, 0)
            }}
          >
            <Icon size={21} />
            {t(name)}
          </button>
        ))}
      </nav>
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<App />)

async function thumbnail(book: Awaited<ReturnType<typeof makeBook>>) {
  const blob = await book.getCover()
  if (!blob || blob.size > 6000000 || !/^image\/(jpeg|png|webp)$/.test(blob.type)) return
  const image = await createImageBitmap(blob, { resizeWidth: 320, resizeHeight: 470 })
  const canvas = document.createElement('canvas')
  canvas.width = 320
  canvas.height = 470
  canvas.getContext('2d')!.drawImage(image, 0, 0)
  image.close()
  return canvas.toDataURL('image/jpeg', 0.84)
}
