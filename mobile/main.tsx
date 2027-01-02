import { useMemo } from 'react'
import { lazy, Suspense } from 'react'
const PdfReader = lazy(() => import('./Pdf').then((m) => ({ default: m.Pdf })))
import { Brand } from './Brand'
import { Definition } from './Dictionary'
import { deviceData, type Store } from './deviceData'
import {
  memberships,
  onShelf,
  withShelves,
  ShelfList,
  ShelfName,
  ShelfPicker,
  matchesBook,
  shelfNames,
  shelfKey
} from './shelves'
import { Classics } from './Classics'
import { useCatalogCover } from './catalog'
import { BookStats } from './Report'
import { useReadingTime } from './readingTime'
import { useUpdates } from './updates'
import {
  Settings2,
  Trash2,
  Pencil,
  ScanBarcode,
  Info,
  ChevronDown,
  ListChecks,
  Check,
  CheckCircle2,
  SlidersHorizontal,
  MoreHorizontal
} from 'lucide-react'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Settings, Guide, Toggle } from './Settings'
import { loadPreferences, prefs, usePreferences, getFont, change, t } from './preferences'
import '@fontsource/noto-sans-arabic/arabic-400.css'
import { SearchField } from './SearchField'
import {
  BookEditor,
  Notes,
  stateOf,
  bookFormat,
  bookProgress,
  statuses,
  Sheet,
  ChoiceRow
} from './organize'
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
import { Activity, Catalog } from './features'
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
  Plus,
  Upload,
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
  id?: string
  color?: string
  cfi: string
  fraction: number
  text: string
  date: number
  tags?: string
}
export type Book = {
  format?: 'pdf' | 'epub'
  trashedAt?: number
  onDisk?: boolean
  manual?: boolean
  status?: string
  shelf?: string
  otherShelves?: string[]
  finishedAt?: number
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
  positionAt?: number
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
function dismissDialog(dialog: HTMLDialogElement) {
  if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close()
}

// A dialog's backdrop targets the dialog itself, as does padding inside it.
function backdrop(event: MouseEvent) {
  const el = event.target
  if (!(el instanceof HTMLDialogElement) || !el.open) return
  const r = el.getBoundingClientRect()
  if (
    event.clientX < r.left ||
    event.clientX >= r.right ||
    event.clientY < r.top ||
    event.clientY >= r.bottom
  )
    return el
}
let pressedBackdrop: HTMLDialogElement | undefined
document.addEventListener(
  'pointerdown',
  (event) => {
    pressedBackdrop = backdrop(event)
  },
  true
)
document.addEventListener(
  'click',
  (event) => {
    const dialog = pressedBackdrop
    pressedBackdrop = undefined
    if (dialog && event.detail && backdrop(event) === dialog) {
      event.stopPropagation()
      dismissDialog(dialog)
    }
  },
  true
)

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
const storage = registerPlugin<
  Store & {
    remove(arg: { id: string }): Promise<void>
    addListener(event: 'epub', fn: () => void): Promise<{ remove(): Promise<void> }>
    verifyImport(options: { id: string; staged?: string }): Promise<void>
    incoming(): Promise<{ path?: string }>
    list(): Promise<{ records: Book[] }>
    put(arg: { record: Book }): Promise<void>
  }
>('ReadingStore')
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
// IndexedDB commits the entire selection and a replay marker together.
async function finishBatch() {
  const d = await db
  const pending: { updated: string[]; deleted: string[]; files: string[] } | undefined =
    await d.get('files', 'pending-batch')
  if (!pending) return
  for (const id of pending.updated) {
    const { cover, ...record } = await d.get('books', id)
    await storage.put({ record })
  }
  for (const id of pending.deleted) await storage.remove({ id })
  for (const id of pending.files) await eraseNative(id).catch(() => {})
  await d.delete('files', 'pending-batch')
}
async function library(): Promise<Book[]> {
  if (native) {
    await finishAttachment()
    await finishBatch()
  }
  const base: Book[] = await (await db).getAll('books')
  if (!native) return base
  const { records } = await storage.list()
  const map = new Map(records.map((b) => [b.id, b]))
  for (const b of base) {
    const saved = map.get(b.id)
    if (!saved) await persist(b)
    map.set(b.id, saved ? { ...saved, cover: b.cover } : b)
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
  if (!broken && (b.cover || thumbnail))
    return (
      <div className="cover">
        <img
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => markBroken(true)}
          src={b.cover || thumbnail}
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
      <small> {bookFormat(b)}</small>
    </div>
  )
}
// Only the active book copy retains the import. Never persist the File in metadata.
const importedFiles = new WeakMap<Book, File>()
function Reader({ book, exit, save }: { book: Book; exit: () => void; save: (b: Book) => void }) {
  const current = useRef(book)
  const [position, locate] = useState({ chapter: '', minutes: 0, index: 0 })
  const [awake, stay] = useState(deviceData.getItem('awake') === 'true')
  const [locked, lock] = useState(deviceData.getItem('locked') === 'true')
  const [paper, tint] = useState(deviceData.getItem('paper') || 'Ivory')
  const [seek, slide] = useState<number>()
  const [night, toggle] = useState(deviceData.getItem('night') === 'true')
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
    [size, font] = useState(Number(deviceData.getItem('size')) || 19),
    [progress, setProgress] = useState<number>()
  const fontURL = useRef('')
  useReadingTime(prefs().tracking && progress !== undefined && !error, book.id)
  useEffect(() => {
    const warn = () =>
      alert(
        t('Storage full. Reading time could not be saved.', 'التخزين ممتلئ. تعذر حفظ وقت القراءة.')
      )
    window.addEventListener('interleaf-history-full', warn, { once: true })
    return () => window.removeEventListener('interleaf-history-full', warn)
  }, [])
  const [definition, define] = useState('')
  const [selection, pick] = useState<{ text: string; cfi: string; doc: Document }>()
  const [speed, setSpeed] = useState(preferredSpeed)
  const styleDialog = useRef<HTMLDialogElement>(null)
  const [panel, settings] = useState(false)
  useLayoutEffect(() => {
    if (panel) styleDialog.current?.showModal()
  }, [panel])
  const [family, face] = useState(deviceData.getItem('family') || 'serif')
  const [spacing, leading] = useState(Number(deviceData.getItem('leading')) || 1.65)
  const [margin, inset] = useState(Number(deviceData.getItem('margin')) || 6)
  const [layout, setLayout] = useState(() => deviceData.getItem('pageLayout') || 'auto')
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
  const [scroll, setScroll] = useState(() => deviceData.getItem('readerFlow') === 'scrolled')
  const scrolling = reflowable && scroll
  const spread =
    !scrolling &&
    supportsSpread &&
    layout !== 'single' &&
    (layout === 'double' || area.width >= 900)
  useLayoutEffect(() => {
    const renderer = view.current?.renderer
    if (!renderer || !reflowable || !area.width) return
    const flow = scrolling ? 'scrolled' : 'paginated'
    if ((renderer.getAttribute('flow') === 'scrolled') !== scrolling) {
      renderer.setAttribute('flow', flow)
      window.dispatchEvent(new Event('interleaf-speed'))
    }
    renderer.setAttribute('max-column-count', spread ? '2' : '1')
    renderer.setAttribute('gap', (spread ? margin : margin * 2) + '%')
    // Foliate divides the available width by the maximum line width.
    renderer.setAttribute('max-inline-size', Math.ceil(area.width / (spread ? 2 : 1)) + 'px')
    renderer.render?.()
  }, [area, spread, margin, reflowable, scrolling])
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
      if (scroll && v.renderer.localName === 'foliate-paginator')
        v.renderer.setAttribute('flow', 'scrolled')
      disconnect = connectTurns(v.renderer, host.current!)
      setReflowable(v.renderer.localName === 'foliate-paginator')
      v.renderer.setAttribute('margin', '8px')
      style(v, size)
      let initialLocation = true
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
        const restoring = initialLocation && !!book.cfi
        initialLocation = false
        if (restoring || current.current.cfi === cfi) return
        current.current = {
          ...current.current,
          status: current.current.status === 'Want to read' ? 'Reading' : current.current.status,
          cfi,
          positionAt: Date.now(),
          fraction,
          time: Date.now()
        }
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
  function slider(
    title: string,
    value: number,
    min: number,
    max: number,
    step: number,
    update: (value: number) => void,
    key: string
  ) {
    return (
      <label>
        {t(title)}
        <input
          type="range"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            update(Number(e.target.value))
            deviceData.setItem(key, e.target.value)
          }}
        />
        {value}
      </label>
    )
  }

  return (
    <article
      data-paper={paper}
      style={{ backgroundColor: pageColor }}
      data-immersive={native || undefined}
      data-spread={spread || undefined}
      className={(night ? 'night ' : '') + (hidden && !editing ? 'quiet' : '')}
    >
      {definition && <Definition text={definition} close={() => define('')} />}
      {selection && !definition && !editing && !panel && (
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
                const mark = {
                  id: crypto.randomUUID(),
                  text,
                  cfi,
                  color,
                  date: Date.now(),
                  fraction: b.fraction || 0
                }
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
          <button
            className="define"
            onClick={() => {
              define(selection.text)
              selection.doc.getSelection()?.removeAllRanges()
              pick(undefined)
            }}
          >
            {t('Define')}
          </button>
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
        >
          <button type="button" onClick={() => styleDialog.current?.close()}>
            {t('Done')}
          </button>
          <h2 id="style-heading">{t('Reading style')}</h2>
          {slider('Text size', size, 14, 32, 1, font, 'size')}
          <h3>{t('Layout', 'التخطيط')}</h3>
          {reflowable && (
            <fieldset>
              <legend>{t('Reading mode', 'وضع القراءة')}</legend>
              <div className="speed">
                {[false, true].map((vertical) => (
                  <button
                    key={String(vertical)}
                    aria-pressed={scrolling === vertical}
                    onClick={() => {
                      setScroll(vertical)
                      deviceData.setItem('readerFlow', vertical ? 'scrolled' : 'paginated')
                    }}
                  >
                    {vertical ? t('Vertical scroll', 'تمرير عمودي') : t('Pages', 'صفحات')}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          {!scrolling && reflowable && (supportsSpread || layout === 'double') && (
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
                      deviceData.setItem('pageLayout', key)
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
          {!scrolling && (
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
                      deviceData.setItem('turnSpeed', name)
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
          )}
          <h3>{t('Appearance', 'المظهر')}</h3>
          <label>
            {t('Paper')}
            <select
              value={paper}
              onChange={(e) => {
                tint(e.target.value)
                deviceData.setItem('paper', e.target.value)
                toggle(false)
                deviceData.setItem('night', 'false')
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
                    deviceData.setItem('awake', String(e.target.checked))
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
                    deviceData.setItem('locked', String(e.target.checked))
                  }}
                />
              </label>
            </>
          )}
          <details>
            <summary>
              {t('Typography', 'الخط والنص')}
              <ChevronRight aria-hidden="true" size={19} className="group-arrow" />
            </summary>
            <label>
              {t('Typeface')}
              <select
                value={family}
                onChange={(e) => {
                  face(e.target.value)
                  deviceData.setItem('family', e.target.value)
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
            {slider('Line height', spacing, 1.2, 2.1, 0.05, leading, 'leading')}
            {slider('Margins', margin, 2, 14, 1, inset, 'margin')}{' '}
          </details>
        </dialog>
      )}
      {editing && (
        <Sheet
          title="Save this page"
          dirty={!!draft.trim()}
          close={() => {
            write('')
            edit(null)
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const b = editing
              if (!b.cfi) return
              current.current = {
                ...b,
                places: [
                  {
                    id: crypto.randomUUID(),
                    cfi: b.cfi,
                    fraction: b.fraction || 0,
                    text: draft.trim(),
                    date: Date.now()
                  },
                  ...(b.places || [])
                ]
              }
              save(current.current)
              write('')
              edit(null)
              refresh(count + 1)
            }}
          >
            <textarea
              autoFocus
              placeholder={t('Add a thought (optional)')}
              value={draft}
              onChange={(e) => write(e.target.value)}
            />
            <div>
              <button
                type="button"
                onClick={() => {
                  write('')
                  edit(null)
                }}
              >
                {t('Cancel')}
              </button>
              <button className="add">{t('Save to journal')}</button>
            </div>
          </form>
        </Sheet>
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
            deviceData.setItem('night', String(!night))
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
          aria-label={scrolling ? t('Scroll up', 'تمرير لأعلى') : t('Previous page')}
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
          aria-label={scrolling ? t('Scroll down', 'تمرير لأسفل') : t('Next page')}
          onClick={() => view.current?.next()}
        >
          <ChevronRight />
        </button>
      </footer>
    </article>
  )
}

function BookButton({
  pressed,
  hold,
  tap,
  children,
  className
}: {
  pressed?: boolean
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
      aria-pressed={pressed}
      aria-haspopup={pressed === undefined ? 'dialog' : undefined}
      aria-description={
        (pressed === undefined && t('Hold for quick actions', 'اضغط مطولًا للإجراءات السريعة')) ||
        undefined
      }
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
  const [allBooks, set] = useState<Book[]>([]),
    books = useMemo(() => allBooks.filter((b) => !b.trashedAt), [allBooks]),
    trash = allBooks.filter((b) => b.trashedAt),
    [schedule, scheduleBackup] = useState(deviceData.getItem('backup-frequency') || 'daily'),
    [tick, refreshBackup] = useState(0),
    [active, open] = useState<Book>(),
    [query, search] = useState(''),
    [filter, choose] = useState(() => deviceData.getItem('library-status') || 'All'),
    [format, setFormat] = useState(() => deviceData.getItem('library-format') || ''),
    [hidePreference, setHideFinished] = useState(deviceData.getItem('library-hide') === '1'),
    hideFinished = hidePreference && filter !== 'Finished',
    [error, warn] = useState(''),
    [busy, wait] = useState(false)
  const [replayGuide, replay] = useState(false)
  const showGuide = p.guide && (!books.length || replayGuide)
  const [editingBook, editor] = useState<boolean | 'scan'>(false),
    [data, manage] = useState(false),
    [notice, report] = useState('')
  const [shelf, selectShelf] = useState(() => deviceData.getItem('library-shelf') || ''),
    [order, sort] = useState(() => deviceData.getItem('library-order') || 'Recent'),
    [ready, loaded] = useState(false)
  const [createdShelves, setCreatedShelves] = useState<string[]>(() => {
    try {
      const stored = JSON.parse(deviceData.getItem('interleaf-shelves') || '[]')
      return Array.isArray(stored) ? stored.filter((x): x is string => typeof x === 'string') : []
    } catch {
      return []
    }
  })
  const [shelfView, showShelves] = useState(false)
  const [panel, setPanel] = useState<
    | 'create'
    | 'manage'
    | 'rename'
    | 'merge'
    | 'move'
    | 'details'
    | 'status'
    | 'bulk'
    | 'add'
    | 'filters'
    | 'actions'
  >()
  const [managed, manageShelf] = useState('')
  const [selection, selectBooks] = useState<Set<string>>()
  const [moving, moveBooks] = useState<Book[]>([])
  const [destination, setDestination] = useState('')
  const chosen = selection ? books.filter((b) => selection.has(b.id)) : []
  const closePanel = () => {
    setPanel(undefined)
    moveBooks([])
  }
  const shelves = shelfNames([...createdShelves, ...books.flatMap(memberships)])
  const homeShelf = p.homeCollection.startsWith('shelf:') ? p.homeCollection.slice(6) : ''
  const homeFilter = homeShelf ? 'All' : p.homeCollection
  const hideLabel = t('Hide completed books', 'إخفاء الكتب المكتملة')
  useEffect(() => {
    if (!ready) return
    for (const [key, value] of Object.entries({
      status: filter,
      format,
      order,
      shelf,
      hide: hidePreference ? '1' : '0'
    })) {
      if (deviceData.getItem('library-' + key) !== value)
        deviceData.setItem('library-' + key, value)
    }
  }, [ready, filter, format, order, shelf, hidePreference])
  function resetFilters() {
    setFormat('')
    setHideFinished(false)
    sort('Recent')
    openCollection('', 'All')
  }
  function openCollection(name = '', status = filter) {
    go('Library')
    showShelves(false)
    selectShelf(name)
    choose(status)
    search('')
    closePanel()
    window.scrollTo(0, 0)
  }
  function startSelecting(first?: Book, to = '') {
    if (tab !== 'Library' || to || shelfView) openCollection()
    closePanel()
    setQuick(undefined)
    setDestination(to)
    selectBooks(new Set(first ? [first.id] : []))
  }
  function toggleBook(id: string) {
    const next = new Set(selection)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    selectBooks(next)
  }
  function move(rows: Book[]) {
    moveBooks(rows)
    setPanel('move')
  }
  const [cloudFiles, includeFiles] = useState(deviceData.getItem('drive-files') === '1')
  const [wifi, setWifi] = useState(deviceData.getItem('drive-wifi') === '1')
  const [auto, setAuto] = useState(deviceData.getItem('drive-auto') === '1')
  const [trashScreen, showTrash] = useState(false),
    [downloads, setDownloads] = useState(false)
  const [conflict, setConflict] = useState<{
    local: Book
    remote: Book
    finish: (book?: Book) => void
  }>()
  function chooseCopy(local: Book, remote: Book) {
    return new Promise<Book>((resolve, reject) => {
      setConflict({
        local,
        remote,
        finish(book) {
          setConflict(undefined)
          if (book) resolve(book)
          else reject(Error('cancel'))
        }
      })
    })
  }
  const [syncScreen, showSync] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [wake, refreshDrive] = useState(0)
  const syncingRef = useRef(false)

  const lastSynced = useRef<Book[] | undefined>(undefined)
  const failedSync = useRef<Book[] | undefined>(undefined)
  function requestSync() {
    failedSync.current = undefined
    lastSynced.current = undefined
    refreshDrive((v) => v + 1)
  }
  const driveBooks = useRef(books)
  driveBooks.current = books
  const [remote, setRemote] = useState<Book[]>([])
  const [cloudMessage, setCloudMessage] = useState('')
  async function driveAction(action: 'sync' | 'erase' | 'disconnect' | Book, silent = false) {
    if (busy || transferring.current || syncingRef.current) return
    if (
      action === 'erase' &&
      !confirm(
        t(
          'Delete all Interleaf data from Google Drive? Local books will stay.',
          'حذف جميع بيانات التطبيق من Google Drive؟ ستبقى الكتب المحلية.'
        )
      )
    )
      return
    syncingRef.current = true
    setSyncing(true)
    if (!silent) {
      transferring.current = true
      wait(true)
    }
    setCloudMessage('')
    try {
      const drive = await import('./drive')
      const d = await db
      if (action === 'erase' || action === 'disconnect') {
        if (action === 'erase') await drive.eraseCloud()
        await d.delete('files', 'drive-base')
        deviceData.removeItem('drive-account')
        deviceData.removeItem('drive-last')
        deviceData.removeItem('drive-auto')
        deviceData.removeItem('drive-wifi')
        setWifi(false)
        deviceData.removeItem('drive-files')
        setAuto(false)
        includeFiles(false)
        setRemote([])
        setCloudMessage(
          action === 'erase'
            ? t('Cloud data deleted.', 'تم حذف البيانات السحابية.')
            : t(
                'Disconnected. You can revoke access in your Google account.',
                'تم قطع الاتصال. يمكنك إلغاء الإذن من حساب Google.'
              )
        )
      } else if (action === 'sync') {
        const result = await drive.syncLibrary(
          books,
          shelves,
          cloudFiles,
          (id) => (books.find((b) => b.id === id)?.onDisk ? readNative(id) : d.get('files', id)),
          async (rows, names) => {
            const updates = rows
              .filter(
                (b) =>
                  !trash.some((r) => r.id === b.id) &&
                  (b.manual || books.some((local) => local.id === b.id))
              )
              .map((b) => ({ ...b, onDisk: books.find((local) => local.id === b.id)?.onDisk }))
            if (
              silent &&
              (driveBooks.current !== books ||
                transferring.current ||
                document.querySelector('dialog[open]'))
            )
              throw Error('stale')
            if (!(await commitBooks(updates, names, [], true))) throw Error('storage')
          },
          (await d.get('files', 'drive-base')) || [],
          chooseCopy,
          silent,
          () =>
            !silent ||
            (driveBooks.current === books &&
              !transferring.current &&
              !document.querySelector('dialog[open]') &&
              deviceData.getItem('drive-auto') === '1' &&
              !readerOpen.current)
        )
        await d.put(
          'files',
          result.merged.filter((b) => b.manual || books.some((local) => local.id === b.id)),
          'drive-base'
        )
        failedSync.current = undefined
        const missing = result.merged.filter(
          (b) => !b.manual && !allBooks.some((local) => local.id === b.id)
        )
        setRemote(missing.filter((b) => result.available.includes('interleaf-' + b.id)))
        setCloudMessage(
          missing.some((b) => !result.available.includes('interleaf-' + b.id))
            ? t(
                'Synced. Import matching files here and sync again to get their notes and progress.',
                'تمت المزامنة. استورد الملفات المطابقة ثم زامن مجدداً لاستعادة التقدم والملاحظات.'
              )
            : t('Synced.', 'تمت المزامنة.')
        )
      } else {
        const file = await drive.downloadBook(action)
        if (native) {
          await storeNative(action.id, file)
          await storage.verifyImport({ id: action.id })
        } else await d.put('files', file, action.id)
        if (!(await commitBooks([{ ...action, onDisk: native }], shelves, [], true)))
          throw Error('storage')
        const base: Book[] = (await d.get('files', 'drive-base')) || []
        await d.put('files', [...base.filter((b) => b.id !== action.id), action], 'drive-base')
        setRemote(remote.filter((b) => b.id !== action.id))
        setCloudMessage(t('Downloaded.', 'تم التنزيل.'))
      }
    } catch (error) {
      if (action === 'sync') failedSync.current = allBooks
      const code = error instanceof Error ? error.message : ''
      setCloudMessage(
        code === 'wifi'
          ? t('Waiting for Wi-Fi', 'بانتظار شبكة واي فاي')
          : code === 'conflict'
            ? t(
                'Changes on both devices. Tap Sync now to choose a copy.',
                'تغيّرت النسختان. اضغط على مزامنة الآن لاختيار نسخة.'
              )
            : code === 'stale'
              ? t('Changes pending', 'تغييرات معلّقة')
              : code === 'account'
                ? t('Different account. Disconnect before switching.', 'افصل الحساب قبل تغييره.')
                : code === 'auth' || code === '401' || code === '403'
                  ? t(
                      'Drive access unavailable. Check Google sign-in and app authorization.',
                      'تحقق من تسجيل الدخول وإذن Google Drive.'
                    )
                  : code === 'cancel'
                    ? t('Sync cancelled.', 'تم إلغاء المزامنة.')
                    : code === 'storage'
                      ? t('Check device storage.', 'تحقق من مساحة التخزين.')
                      : t(
                          'Drive transfer failed. Check your connection and storage, then retry.',
                          'تعذر النقل. تحقق من الاتصال والتخزين وأعد المحاولة.'
                        )
      )
    } finally {
      syncingRef.current = false
      setSyncing(false)
      if (!silent) {
        transferring.current = false
        wait(false)
      }
    }
  }
  const [recovery, checkpoint] = useState<number>()
  const [detail, show] = useState<string>()
  const selected = books.find((b) => b.id === detail)
  const [tab, go] = useState('Home')
  const updates = useUpdates(
    p.updates,
    ready &&
      !quick &&
      !panel &&
      !selection &&
      tab === 'Home' &&
      !active &&
      !detail &&
      !preferences &&
      !editingBook &&
      !data &&
      !busy
  )
  const [limit, showMore] = useState(48)
  useEffect(() => showMore(48), [query, format, filter, hideFinished, shelf, order])
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const listener = Android.addListener('backButton', () => {
      if (transferring.current && !document.querySelector('dialog[open] .sync-choices')) return
      const modal = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).at(-1)
      if (modal) {
        dismissDialog(modal)
        return
      }
      const catalogBack = document.querySelector<HTMLButtonElement>('.catalog-back')
      if (catalogBack) {
        catalogBack.click()
        return
      }
      if (selection) {
        if (destination) openCollection(destination)
        selectBooks(undefined)
        return
      }
      const cancel = document.querySelector<HTMLButtonElement>('.sheet button[type="button"]')
      if (cancel) cancel.click()
      else if (preferences) configure(false)
      else if (active) open(undefined)
      else if (detail) show(undefined)
      else if (tab === 'Catalog') go('Library')
      else if (query) search('')
      else if (tab === 'Library' && shelfView) showShelves(false)
      else if (tab !== 'Home') go('Home')
      else Android.minimizeApp()
    })
    return () => {
      void listener.then((l) => l.remove())
    }
  }, [
    preferences,
    active,
    tab,
    query,
    detail,
    selection,
    shelfView,
    shelf,
    filter,
    format,
    hideFinished,
    destination
  ])
  const readerOpen = useRef(false)
  const wasReading = useRef(false)
  useEffect(() => {
    if (wasReading.current && !active && auto) requestSync()
    wasReading.current = !!active
  }, [!!active, auto])
  readerOpen.current = !!active
  const [syncPending, retrySync] = useState(false)
  useEffect(() => {
    if (!auto) return
    const resume = () => {
      if (!document.hidden) {
        requestSync()
      }
    }
    const network = wifi
      ? (navigator as Navigator & { connection?: EventTarget }).connection
      : undefined
    network?.addEventListener('change', resume)
    window.addEventListener('online', resume)
    document.addEventListener('visibilitychange', resume)
    return () => {
      network?.removeEventListener('change', resume)
      window.removeEventListener('online', resume)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [auto, wifi])
  useEffect(() => {
    if (
      !auto ||
      !ready ||
      active ||
      busy ||
      syncing ||
      syncPending ||
      data ||
      panel ||
      quick ||
      editingBook ||
      selection ||
      !deviceData.getItem('drive-account') ||
      failedSync.current === allBooks ||
      lastSynced.current === allBooks
    )
      return
    const timer = setTimeout(
      () => {
        if (document.hidden || !navigator.onLine || transferring.current || syncingRef.current)
          return
        void driveAction('sync', true)
      },
      lastSynced.current ? 3500 : 350
    )
    return () => clearTimeout(timer)
  }, [
    books,
    auto,
    wake,
    ready,
    active,
    busy,
    syncing,
    syncPending,
    data,
    panel,
    quick,
    editingBook,
    selection
  ])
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
        warn('Could not open the shared book. Try Import.')
      }
    })
    return () => {
      void listener.then((l) => l.remove())
    }
  }, [ready])
  useEffect(() => {
    const refresh = () => refreshBackup((v) => v + 1)
    window.addEventListener('focus', refresh)
    const timer = setInterval(refresh, 3600000)
    return () => {
      window.removeEventListener('focus', refresh)
      clearInterval(timer)
    }
  }, [])
  async function snapshot(records: Book[]) {
    const stored = records.filter((b) => !samples.includes(b))
    if (!stored.length) return
    const d = await db
    const byId = new Map(stored.map((b) => [b.id, b]))
    const blob = await backup(
      stored,
      (id) => (byId.get(id)?.onDisk ? readNative(id) : d.get('files', id)),
      shelves,
      true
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
        if (
          schedule !== 'off' &&
          !busy &&
          !active &&
          (!f || Date.now() - f.lastModified > 86400000 * (schedule === 'weekly' ? 7 : 1))
        )
          return snapshot(books)
      })
      .catch(() => warn('Local recovery copy unavailable. Create a manual backup.'))
    return () => {
      stale = true
    }
  }, [ready, active, books, busy, schedule, tick])
  function dated(book: Book, old?: Book) {
    if (book.status !== 'Finished')
      return book.finishedAt ? { ...book, finishedAt: undefined } : book
    if (book.finishedAt || old?.status === 'Finished') return book
    return { ...book, finishedAt: Date.now() }
  }
  async function commitBooks(
    updated: Book[],
    names = shelves,
    deleted: Book[] = [],
    fromDrive = false
  ) {
    if ((!fromDrive && (transferring.current || busy)) || !ready) return false
    transferring.current = true
    wait(true)
    warn('')
    try {
      const previous = new Map(books.map((b) => [b.id, b]))
      updated = updated.map((book) => dated(book, previous.get(book.id)))
      if (updated.some((b) => b.trashedAt)) await snapshot(books)
      const d = await db
      const tx = d.transaction(['books', 'files'], 'readwrite')
      const records = tx.objectStore('books'),
        files = tx.objectStore('files')
      const catalog = shelfNames(names)
      const writes: Promise<unknown>[] = [tx.done, files.put(catalog, 'shelves')]
      for (const b of updated) writes.push(records.put(b, b.id))
      for (const b of deleted) writes.push(records.delete(b.id), files.delete(b.id))
      if (native && (updated.length || deleted.length))
        writes.push(
          files.put(
            {
              updated: updated.map((b) => b.id),
              deleted: deleted.map((b) => b.id),
              files: deleted.filter((b) => b.onDisk).map((b) => b.id)
            },
            'pending-batch'
          )
        )
      await Promise.all(writes)
      if (native)
        try {
          await finishBatch()
        } catch {
          retrySync(true)
          return false
        }
      const replacements = new Map(updated.map((b) => [b.id, b]))
      const removed = new Set(deleted.map((b) => b.id))
      for (const b of deleted) if (b.id.length === 1) deviceData.setItem('hidden/' + b.id, '1')

      set((old) => {
        const next = [
          ...updated.filter((b) => !old.some((o) => o.id === b.id)),
          ...old.filter((b) => !removed.has(b.id)).map((b) => replacements.get(b.id) || b)
        ]
        if (fromDrive) lastSynced.current = next
        return next
      })
      setCreatedShelves(catalog)
      selectBooks(undefined)
      closePanel()
      return true
    } catch {
      alert(t('Could not save changes. Check device storage.'))
      return false
    } finally {
      wait(false)
      transferring.current = false
    }
  }
  async function remove(rows: Book[]) {
    const title =
      rows.length === 1
        ? '“' + rows[0].title + '”'
        : rows.length + t(' selected books', ' كتب محددة')
    if (
      !confirm(
        t(
          'Move ' + title + ' to Trash? You can restore it from Settings → Trash.',
          'نقل ' + title + ' إلى المهملات؟ يمكنك الاستعادة من الإعدادات ← المهملات.'
        )
      )
    )
      return
    if (await commitBooks(rows.map((b) => ({ ...b, trashedAt: Date.now() })))) {
      show(undefined)
      editor(false)
    }
  }
  async function changeShelf(next: string) {
    if (
      !next &&
      !confirm(
        t(
          'Delete this shelf? All books will stay in your library.',
          'حذف الرف؟ ستبقى الكتب في المكتبة.'
        )
      )
    )
      return
    if (
      panel === 'merge' &&
      !confirm(
        t(
          'Move all books to “' + next + '” and remove “' + managed + '”?',
          'نقل الكتب إلى «' + next + '» وحذف الرف «' + managed + '»؟'
        )
      )
    )
      return
    const affected = books.filter((b) => onShelf(b, managed))
    const names = shelves.filter((name) => name !== managed)
    if (next) names.push(next)
    if (
      await commitBooks(
        affected.map((b) =>
          withShelves(
            b,
            memberships(b).map((n) => (shelfKey(n) === shelfKey(managed) ? next : n))
          )
        ),
        names
      )
    ) {
      if (homeShelf === managed) change({ homeCollection: next ? 'shelf:' + next : 'All' })
      if (shelf === managed) selectShelf(next)
    }
  }
  async function assign(rows: Book[], name: string) {
    if (
      (await commitBooks(
        rows.map((b) => withShelves(b, [...memberships(b), name])),
        [...shelves, name]
      )) &&
      selection &&
      name
    )
      openCollection(name)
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
            (id) => (books.find((b) => b.id === id)?.onDisk ? readNative(id) : d.get('files', id)),
            shelves,
            true
          )
        )
        report('Backup prepared. Keep a copy outside the app.')
      } else {
        const archive = await unpack(file)
        const restored = shelfNames([
          ...shelves,
          ...archive.shelves,
          ...archive.records.flatMap((row) => memberships(row.book))
        ])
        const rows = archive.records.filter(
          ({ book }) =>
            (fixtures || !/^[012]$/.test(book.id)) &&
            !books.some((b) => b.id === book.id && !samples.includes(b))
        )
        if (!rows.length && restored.length === shelves.length && !archive.history.hasChanges) {
          report('All books already exist. Nothing changed.')
          return
        }
        if (
          !confirm(
            t(
              'Restore missing history, preferences, shelves and ' +
                rows.length +
                ' books? Existing records will be kept.',
              'استعادة السجل والتفضيلات والرفوف والكتب المفقودة (' +
                rows.length +
                ')؟ ستبقى السجلات الحالية.'
            )
          )
        )
          return
        const tx = d.transaction(['books', 'files'], 'readwrite')
        const writes: Promise<unknown>[] = [
          tx.done,
          tx.objectStore('files').put(restored, 'shelves')
        ]
        for (const row of rows) {
          writes.push(tx.objectStore('books').put(row.book, row.book.id))
          if (row.file) writes.push(tx.objectStore('files').put(row.file, row.book.id))
        }
        await Promise.all(writes)
        setCreatedShelves(restored)
        set((old) => [
          ...rows.map((r) => r.book),
          ...old.filter((b) => !rows.some((r) => r.book.id === b.id))
        ])
        try {
          archive.history.restore()
        } catch {
          report(
            t(
              'Library restored. Not enough space for reading history and settings.',
              'تمت استعادة المكتبة. لا توجد مساحة كافية للسجل والإعدادات.'
            )
          )
          return
        }
        report(
          !rows.length
            ? t('Backup restored.', 'تمت استعادة النسخة الاحتياطية.')
            : t(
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
      .then(async (rows) => {
        const stored = await (await db).get('files', 'shelves')
        const names = shelfNames([...(stored ?? createdShelves), ...rows.flatMap(memberships)])
        setCreatedShelves(names)
        if (homeShelf && !names.includes(homeShelf)) change({ homeCollection: 'All' })
        set(
          [
            ...rows.filter((b) => fixtures || !/^[012]$/.test(b.id)),
            ...samples.filter(
              (b) => !deviceData.getItem('hidden/' + b.id) && !rows.some((r) => r.id === b.id)
            )
          ].sort((a, b) => b.time - a.time)
        )
      })
      .then(() => loaded(true))
      .catch(async () => {
        warn('Local storage unavailable.')
        if (
          native &&
          (await db
            .then((d) =>
              Promise.all([
                d.get('files', 'pending-attachment'),
                d.get('files', 'pending-batch')
              ]).then((values) => values.some(Boolean))
            )
            .catch(() => false))
        )
          retrySync(true)
      })
  }, [])
  useEffect(() => {
    if (ready && shelf && !createdShelves.includes(shelf) && !books.some((b) => onShelf(b, shelf)))
      selectShelf('')
  }, [ready, books, shelf, createdShelves])
  function save(b: Book) {
    if (b.status === 'Finished' || b.finishedAt)
      b = dated(
        b,
        books.find((old) => old.id === b.id)
      )
    if (memberships(b).some((n) => !createdShelves.includes(n))) {
      const names = shelfNames([...shelves, ...memberships(b)])
      setCreatedShelves(names)
      db.then((d) => d.put('files', names, 'shelves')).catch(() =>
        warn('Could not save changes. Check device storage.')
      )
    }
    set((old) => [b, ...old.filter((x) => x.id !== b.id)].sort((a, b) => b.time - a.time))
    persist(b).catch(() => warn('Could not save changes. Check device storage.'))
  }
  function toggleFinished(b: Book) {
    save({
      ...b,
      status: stateOf(b) === 'Finished' ? 'Want to read' : 'Finished'
    })
  }
  async function add(file: File, staged?: string, target?: Book) {
    if (transferring.current || busy || syncPending) return
    transferring.current = true
    wait(true)
    warn('')
    let parsed: Awaited<ReturnType<typeof makeBook>> | undefined
    try {
      const pdf = (await file.slice(0, 5).text()) === '%PDF-'
      if ((!pdf && !/\.epub$/i.test(file.name)) || file.size > maxSize) {
        warn('Choose an EPUB or PDF up to 300 MB.')
        return
      }
      const id = await fingerprint(file)
      if (trash.some((b) => b.id === id)) {
        warn(
          t(
            'This book is in Trash. Restore it from Settings → Trash.',
            'هذا الكتاب في المهملات. استعده من الإعدادات ← المهملات.'
          )
        )
        return
      }
      const known = books.find((b) => b.id === id)
      if (known && !target) {
        if (staged) {
          closePanel()
          go('Library')
          configure(false)
        }
        open(known)
        return true
      }
      const meta = pdf ? await (await import('./Pdf')).pdfInfo(file, id) : undefined
      if (!meta) parsed = await makeBook(file)
      const m = meta || parsed!.metadata
      const cover =
        meta?.cover || (parsed ? await thumbnail(parsed).catch(() => undefined) : undefined)
      const b: Book = {
        id,
        format: pdf ? 'pdf' : 'epub',
        onDisk: native,
        shelf: tab === 'Library' && !shelfView ? shelf : '',

        cover,
        title: label(m.title) || file.name.replace(/\.(pdf|epub)$/i, ''),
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
                '”? This keeps the reading position, both journals and favorites. This record takes priority for conflicting details, rating and cover.',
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
          ...withShelves({ ...known, ...target }, [
            ...memberships(target),
            ...(known ? memberships(known) : [])
          ]),
          subjects: [
            ...new Set([
              ...(target.subjects || []),
              ...(known?.subjects || []),
              ...(b.subjects || [])
            ])
          ].slice(0, 32),
          id,
          manual: false,
          format: b.format,
          onDisk: known ? known.onDisk : native,
          author: target.author === 'Unknown author' ? known?.author || b.author : target.author,
          cover: target.cover || known?.cover || cover,
          marked: target.marked || known?.marked,
          rating: target.rating ?? known?.rating,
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

      showShelves(false)
      search('')
      const current = { ...b }
      if (native) importedFiles.set(current, file)
      if (staged) go('Library')
      open(current)
      return true
    } catch {
      warn('Couldn’t import this book. Check the file and available storage.')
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
            'Restart to finish updating the library.',
            'تم حفظ المرفق. أعد التشغيل لإكمال تحديث المكتبة.'
          )}
        </p>
        <button className="add" onClick={() => location.reload()}>
          {t('Restart', 'إعادة التشغيل')}
        </button>
      </main>
    )
  if (active?.format === 'pdf')
    return (
      <Suspense fallback={<p>{t('Loading…')}</p>}>
        <PdfReader
          key={active.id}
          book={active}
          source={async () =>
            active.onDisk ? readerSource(active.id) : (await db).get('files', active.id)
          }
          save={save}
          exit={() => open(undefined)}
        />
      </Suspense>
    )
  if (active)
    return <Reader key={active.id} book={active} save={save} exit={() => open(undefined)} />
  const pendingMessage =
    auto && lastSynced.current !== allBooks && !syncing ? t('Sync pending', 'المزامنة معلّقة') : ''
  const driveStatus = syncing
    ? t('Syncing…', 'جارٍ المزامنة…')
    : pendingMessage && failedSync.current !== allBooks
      ? pendingMessage
      : [pendingMessage, cloudMessage].filter(Boolean).join(' · ')
  if (preferences)
    return (
      <Settings
        shelves={shelves}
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
        syncMessage={
          driveStatus ||
          (deviceData.getItem('drive-last')
            ? t('Last sync', 'آخر مزامنة') +
              ' · ' +
              new Date(Number(deviceData.getItem('drive-last'))).toLocaleString(p.language)
            : '')
        }
        trash={() => {
          configure(false)
          showTrash(true)
          manage(true)
        }}
        sources={
          Capacitor.isNativePlatform() ? (
            p.online ? (
              <Classics
                settings
                books={books}
                read={open}
                importBook={async (file, path) => {
                  const ok = await add(file, path)
                  if (ok) configure(false)
                  return ok
                }}
              />
            ) : (
              <p>
                {t('Online lookups are off in Settings.', 'البحث عبر الإنترنت معطّل في الإعدادات.')}
              </p>
            )
          ) : null
        }
        sync={
          native || fixtures
            ? () => {
                configure(false)
                showSync(true)
                manage(true)
              }
            : undefined
        }
        backup={() => {
          configure(false)
          go('Library')
          report('')
          manage(true)
        }}
        guide={() => {
          replay(true)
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
  const dialogs = (
    <>
      {panel === 'details' && selected && (
        <Sheet title="Book actions" close={closePanel}>
          <div className="menu-list">
            <button
              className="edit-book"
              onClick={() => {
                closePanel()
                editor(true)
              }}
            >
              <Pencil />
              {t('Edit book')}
            </button>
            <button className="danger" onClick={() => remove([selected])}>
              <Trash2 />
              {t('Delete book')}
            </button>
          </div>
        </Sheet>
      )}
      {panel === 'status' && (
        <Sheet title="Status" close={closePanel}>
          <div className="menu-list">
            {statuses.map((status) => (
              <button
                key={status}
                aria-pressed={
                  selected
                    ? stateOf(selected) === status
                    : chosen.every((b) => stateOf(b) === status)
                }
                onClick={() =>
                  commitBooks((selected ? [selected] : chosen).map((b) => ({ ...b, status })))
                }
              >
                {t(status)}
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {panel === 'move' && (
        <ShelfPicker
          names={shelves}
          books={moving}
          close={closePanel}
          apply={(rows) => commitBooks(rows, [...shelves, ...rows.flatMap(memberships)])}
        />
      )}
      {panel === 'create' && (
        <ShelfName
          names={shelves}
          close={closePanel}
          submit={async (name) => {
            if (await commitBooks([], [...shelves, name])) openCollection(name)
          }}
        />
      )}
      {panel === 'rename' && (
        <ShelfName names={shelves} initial={managed} close={closePanel} submit={changeShelf} />
      )}
      {panel === 'merge' && (
        <ShelfPicker
          merge
          names={shelves.filter((name) => name !== managed)}
          choose={changeShelf}
          close={closePanel}
        />
      )}
      {panel === 'manage' && (
        <Sheet title="Manage shelf" close={closePanel}>
          <h3 dir="auto">{managed}</h3>
          <div className="menu-list">
            <button disabled={!books.length} onClick={() => startSelecting(undefined, managed)}>
              {t('Add books', 'إضافة كتب')}
            </button>
            <button
              onClick={() => {
                change({ shelf: true, homeCollection: 'shelf:' + managed })
                closePanel()
              }}
            >
              {t('Show on Home', 'عرض في الرئيسية')}
              {homeShelf === managed && p.shelf && <Check />}
            </button>
            <button onClick={() => setPanel('rename')}>{t('Rename shelf')}</button>
            {shelves.length > 1 && (
              <button onClick={() => setPanel('merge')}>{t('Merge shelves')}</button>
            )}
            <button className="danger" onClick={() => changeShelf('')}>
              {t('Delete shelf')}
            </button>
          </div>
        </Sheet>
      )}
      {panel === 'bulk' && (
        <Sheet title="Book actions" close={closePanel}>
          <div className="menu-list">
            <button onClick={() => commitBooks(chosen.map((b) => ({ ...b, marked: true })))}>
              {t('Add to favorites', 'إضافة إلى المفضلة')}
            </button>
            <button onClick={() => commitBooks(chosen.map((b) => ({ ...b, marked: false })))}>
              {t('Remove from favorites', 'إزالة من المفضلة')}
            </button>
            <button className="danger" onClick={() => remove(chosen)}>
              {t('Delete')}
            </button>
          </div>
        </Sheet>
      )}
    </>
  )
  if (selected)
    return (
      <main className="detail" inert={busy} aria-busy={busy}>
        {dialogs}
        {editingBook && (
          <BookEditor
            book={selected}
            shelves={shelves}
            close={() => editor(false)}
            save={(b) => {
              save(b)
              editor(false)
            }}
            preview={<Cover book={selected} />}
          />
        )}
        {error && <p role="alert">{t(error)}</p>}
        <header>
          <button aria-label={t('Back')} onClick={() => show(undefined)}>
            <ArrowLeft />
          </button>
          <strong>{t('Book details')}</strong>
          <div className="detail-actions">
            <button
              aria-pressed={!!selected.marked}
              aria-label={t('Favorite')}
              onClick={() => save({ ...selected, marked: !selected.marked })}
            >
              <Bookmark fill={selected.marked ? 'currentColor' : 'none'} />
            </button>
            <button aria-label={t('Book actions')} onClick={() => setPanel('details')}>
              <MoreHorizontal />
            </button>
          </div>
        </header>
        <div className="book-layout">
          <div className="book-overview">
            <Cover book={selected} />
            <div>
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
              <div className="book-state">
                <button
                  aria-label={t('Status') + ' · ' + t(stateOf(selected))}
                  onClick={() => setPanel('status')}
                >
                  <span>{t(stateOf(selected))}</span>
                  <ChevronDown size={16} />
                </button>
                <button
                  aria-label={
                    t('Shelf') + ' · ' + (memberships(selected).join(' · ') || t('No shelf'))
                  }
                  onClick={() => move([selected])}
                >
                  <span dir="auto">{memberships(selected).join(' · ') || t('No shelf')}</span>
                  <ChevronDown size={16} />
                </button>
              </div>
              {(selected.cfi || selected.status === 'Finished') && (
                <div className="book-progress">
                  <progress
                    aria-label={t('Reading progress')}
                    max={1}
                    value={bookProgress(selected)}
                  />
                  <bdi>{Math.round(bookProgress(selected) * 100)}%</bdi>
                </div>
              )}
              {selected.manual ? (
                <>
                  <button className="add" disabled={busy} onClick={() => picker.current?.click()}>
                    <BookOpen size={19} />
                    {busy ? t('Working…') : t('Attach EPUB or PDF', 'إرفاق EPUB أو PDF')}
                  </button>
                  <input
                    hidden
                    ref={picker}
                    type="file"
                    accept=".epub,application/epub+zip,.pdf,application/pdf"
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
                  {selected.status === 'Finished'
                    ? t('Open book', 'فتح الكتاب')
                    : t(selected.cfi ? 'Resume' : 'Start reading')}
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
        <BookStats book={selected} />
        {p.online && p.recommendations && (
          <Catalog
            key={selected.id}
            related={selected}
            read={open}
            books={books}
            show={show}
            add={saveCatalogBook}
          />
        )}
      </main>
    )
  const available = books.filter((b) => !b.manual && !['Dropped', 'Finished'].includes(stateOf(b)))
  const latest =
    available.find((b) => stateOf(b) === 'Reading' && b.cfi) || available.find((b) => !b.cfi)
  const featured = tab === 'Home' && p.featured && latest
  const homeBooks = books.filter((b) => matchesBook(b, homeFilter, homeShelf))
  const shown =
    tab === 'Home'
      ? homeBooks.filter((b) => b !== featured || p.homeCollection !== 'All')
      : books
          .filter(
            (b) =>
              matchesBook(b, filter, shelf) &&
              (!format || (!b.manual && (b.format || 'epub') === format)) &&
              (!hideFinished || stateOf(b) !== 'Finished') &&
              [b.title, b.author, b.isbn, ...memberships(b)]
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
    <main data-tab={tab} aria-busy={busy} inert={busy && !data}>
      {dialogs}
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
              move([quick])
            }}
          >
            <LibraryBig />
            {t('Edit shelves', 'تعديل الرفوف')}
          </button>
          <button onClick={() => startSelecting(quick)}>
            <ListChecks />
            {t('Select books')}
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
              void remove([quick])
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
          startScanner={editingBook === 'scan'}
          close={() => editor(false)}
          save={(b) => {
            save(b)
            editor(false)
            show(b.id)
          }}
        />
      )}
      {panel === 'add' && (
        <Sheet title="Add to library" close={closePanel}>
          <div className="menu-list">
            <button
              onClick={() => {
                closePanel()
                picker.current?.click()
              }}
            >
              <BookOpen />
              {t('Import')} EPUB / PDF
            </button>
            <button
              onClick={() => {
                closePanel()
                if (shelfView) openCollection()
                editor(true)
              }}
            >
              <Pencil />
              {t('Add manually')}
            </button>
            <button
              onClick={() => {
                closePanel()
                if (shelfView) openCollection()
                editor('scan')
              }}
            >
              <ScanBarcode />
              {t('Scan ISBN')}
            </button>
            <button
              onClick={() => {
                closePanel()
                go('Catalog')
                window.scrollTo(0, 0)
              }}
            >
              <Compass />
              {t('Search Open Library', 'البحث في المكتبة المفتوحة')}
            </button>
            <button onClick={() => setPanel('create')}>
              <LibraryBig />
              {t('Create shelf')}
            </button>
          </div>
        </Sheet>
      )}
      {conflict && (
        <Sheet
          key="choose-sync"
          title={t('Choose a copy', 'اختر نسخة')}
          close={() => conflict.finish()}
        >
          <section className="sync-choices">
            <h3 dir="auto">{conflict.local.title}</h3>
            <p>
              {t(
                'Both copies changed. Choose which edits to keep where they conflict. Other notes will be merged.',
                'تغيّرت النسختان. اختر التعديلات التي تريد الاحتفاظ بها عند التعارض. ستُدمج الملاحظات الأخرى.'
              )}
            </p>
            {[conflict.local, conflict.remote].map((book, i) => (
              <button key={i} onClick={() => conflict.finish(book)}>
                <strong>
                  {i ? t('Google Drive', 'Google Drive') : t('This device', 'هذا الجهاز')}
                </strong>
                <bdi>
                  {book.status === 'Finished' ? 100 : Math.round((book.fraction || 0) * 100)}%
                </bdi>
                {book.positionAt && (
                  <small>
                    {t('Reading position', 'موضع القراءة')} ·{' '}
                    {new Date(book.positionAt).toLocaleString(p.language)}
                  </small>
                )}
              </button>
            ))}
            <button className="sync-cancel" onClick={() => conflict.finish()}>
              {t('Cancel')}
            </button>
          </section>
        </Sheet>
      )}
      {data && !conflict && (
        <Sheet
          title={
            trashScreen
              ? t('Trash', 'المهملات')
              : syncScreen
                ? t('Google Drive sync', 'مزامنة Google Drive')
                : 'Library backup'
          }
          close={() => {
            if (!busy) {
              manage(false)
              showSync(false)
              showTrash(false)
            }
          }}
        >
          {!syncScreen && !trashScreen && (
            <>
              <p>
                {t(
                  'Includes books, shelves, notes, reading history, goals and display preferences. Store this unencrypted file privately. Restore keeps existing records and settings.',
                  'تشمل الكتب والرفوف والملاحظات وسجل القراءة والأهداف وإعدادات العرض. احفظ الملف غير المشفّر في مكان خاص. تُحفظ السجلات الحالية.'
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
            </>
          )}
          {trashScreen && (
            <>
              {!trash.length && <p>{t('Trash is empty', 'المهملات فارغة')}</p>}{' '}
              {!!trash.length && (
                <details open>
                  <summary hidden>
                    {t('Trash', 'المهملات')} ({trash.length})
                  </summary>
                  {trash.map((b) => (
                    <div key={b.id}>
                      <p dir="auto">{b.title}</p>
                      <button
                        disabled={busy}
                        onClick={() =>
                          commitBooks(
                            [{ ...b, trashedAt: undefined }],
                            [...shelves, ...memberships(b)]
                          )
                        }
                      >
                        {t('Restore book', 'استعادة الكتاب')}
                      </button>{' '}
                      <button
                        disabled={busy}
                        className="danger"
                        onClick={() => {
                          if (
                            confirm(
                              t(
                                'Permanently remove this book from Trash? Existing backup copies will remain.',
                                'حذف نهائي من المهملات؟ ستبقى النسخ الاحتياطية.'
                              )
                            )
                          )
                            void commitBooks([], shelves, [b])
                        }}
                      >
                        {t('Delete forever', 'حذف نهائي')}
                      </button>
                    </div>
                  ))}
                </details>
              )}
            </>
          )}
          {syncScreen && (
            <details open={syncScreen || undefined} className="drive-sync">
              <summary hidden={syncScreen}>
                Google Drive · {t('Optional sync', 'مزامنة اختيارية')}
              </summary>
              <p>
                {t(
                  'Sync with your private Drive app folder. Includes book details, covers, progress, shelves, notes and reading sessions. No additional encryption. Deletions stay local.',
                  'زامن مع مجلد التطبيق الخاص في Drive. يشمل التفاصيل والأغلفة والتقدم والرفوف والملاحظات والجلسات دون تشفير إضافي. يبقى الحذف محلياً.'
                )}
              </p>
              <Toggle
                label={t('Also upload EPUB and PDF files', 'رفع ملفات EPUB وPDF أيضاً')}
                value={cloudFiles}
                disabled={syncing}
                update={(v) => {
                  includeFiles(v)
                  deviceData.setItem('drive-files', v ? '1' : '0')
                  requestSync()
                }}
              />
              {deviceData.getItem('drive-last') && (
                <>
                  <Toggle
                    label={t('Automatic sync', 'مزامنة تلقائية')}
                    value={auto}
                    disabled={syncing}
                    update={(v) => {
                      setAuto(v)
                      deviceData.setItem('drive-auto', v ? '1' : '0')
                      requestSync()
                    }}
                  />
                  <p>
                    {t(
                      'Sync on opening the app, after edits and when you close a book.',
                      'تتم المزامنة عند فتح التطبيق وبعد التعديل وإغلاق الكتاب.'
                    )}
                  </p>
                </>
              )}
              <button
                className="sync-primary"
                disabled={busy || syncing}
                onClick={() => driveAction('sync')}
              >
                {busy || syncing ? t('Working…') : t('Sync now', 'مزامنة الآن')}
              </button>
              {deviceData.getItem('drive-last') && (
                <p>
                  {t('Last sync', 'آخر مزامنة')} ·{' '}
                  {new Date(Number(deviceData.getItem('drive-last'))).toLocaleString(p.language)}
                </p>
              )}
              {auto && (
                <Toggle
                  label={t('Wi-Fi only for automatic sync', 'المزامنة التلقائية عبر واي فاي فقط')}
                  value={wifi}
                  disabled={syncing}
                  update={(v) => {
                    setWifi(v)
                    deviceData.setItem('drive-wifi', v ? '1' : '0')
                    requestSync()
                  }}
                />
              )}
              {driveStatus && <p role="status">{driveStatus}</p>}
              {remote.map((b) => (
                <button key={b.id} disabled={busy} onClick={() => driveAction(b)}>
                  {t('Download', 'تنزيل')} · {b.title}
                </button>
              ))}
              {deviceData.getItem('drive-account') && (
                <>
                  <button disabled={busy || syncing} onClick={() => driveAction('disconnect')}>
                    {t('Disconnect', 'قطع الاتصال')}
                  </button>
                  <button
                    disabled={busy || syncing}
                    className="danger"
                    onClick={() => driveAction('erase')}
                  >
                    {t('Delete cloud data', 'حذف البيانات السحابية')}
                  </button>
                </>
              )}
            </details>
          )}
          {!syncScreen && !trashScreen && (
            <>
              <ChoiceRow
                label={t('Local recovery copy', 'نسخة استعادة محلية')}
                value={schedule}
                options={[
                  ['daily', t('Daily', 'يومي')],
                  ['weekly', t('Weekly', 'أسبوعي')],
                  ['off', t('Off', 'متوقف')]
                ]}
                choose={(v) => {
                  deviceData.setItem('backup-frequency', v)
                  scheduleBackup(v)
                }}
              />
              <p>
                {t(
                  'Runs when the library is open. Moving a book to Trash also saves a recovery copy.',
                  'تُحفظ النسخة عند فتح المكتبة وعند نقل كتاب إلى المهملات.'
                )}
              </p>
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
            </>
          )}
        </Sheet>
      )}
      {selection ? (
        <header className="select-heading">
          <button
            aria-label={t('Cancel')}
            onClick={() => {
              if (destination) openCollection(destination)
              selectBooks(undefined)
            }}
          >
            <X />
          </button>
          <strong role="status">
            {chosen.length} {t('selected', 'محدد')}
          </strong>
          <button
            onClick={() => {
              const next = new Set(selection)
              const all = shown.every((b) => selection.has(b.id))
              for (const b of shown)
                if (all) next.delete(b.id)
                else next.add(b.id)
              selectBooks(next)
            }}
            disabled={!shown.length}
          >
            {shown.length > 0 && shown.every((b) => selection.has(b.id))
              ? t('Deselect all', 'إلغاء التحديد')
              : t('Select all', 'تحديد الكل')}
          </button>
        </header>
      ) : (
        <header>
          {tab === 'Catalog' && (
            <button aria-label={t('Back')} onClick={() => go('Library')}>
              <ArrowLeft />
            </button>
          )}
          <h1>
            <Brand />
            {tab === 'Discover' ? t('Discover') : t('Interleaf')}
          </h1>
          <button
            className="preferences-trigger"
            aria-label={t('Settings')}
            onClick={() => configure(true)}
          >
            <Settings2 size={21} />
          </button>
          {(tab === 'Library' || tab === 'Home') && (
            <button
              className="add"
              aria-haspopup={tab === 'Library' ? 'dialog' : undefined}
              disabled={busy}
              onClick={() => (tab === 'Library' ? setPanel('add') : picker.current?.click())}
            >
              {tab === 'Library' ? <Plus size={18} /> : <Upload size={18} />}
              {busy
                ? t('Adding…')
                : tab === 'Library'
                  ? t('Add', 'إضافة')
                  : t('Import file', 'استيراد ملف')}
            </button>
          )}
          <input
            hidden
            type="file"
            ref={picker}
            accept=".epub,application/epub+zip,.pdf,application/pdf"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) add(f)
              e.target.value = ''
            }}
          />
        </header>
      )}
      {error && <p role="alert">{t(error)}</p>}
      {tab === 'Home' && updates.status.version && (
        <button className="pref-line" onClick={() => configure('updates')}>
          {t('Update ready · Open Settings', 'التحديث جاهز · افتح الإعدادات')}{' '}
          {updates.status.version}
        </button>
      )}
      {tab === 'Discover' ? (
        <div className="discover-page">
          {p.online && Capacitor.isNativePlatform() && (
            <div className="discover-tabs">
              {[t('Explore', 'استكشف'), t('Downloads', 'التنزيلات')].map((label, i) => (
                <button
                  key={label}
                  aria-pressed={downloads === !!i}
                  onClick={() => setDownloads(!!i)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {downloads && p.online && Capacitor.isNativePlatform() ? (
            <Classics books={books} read={open} importBook={(file, path) => add(file, path)} />
          ) : (
            <Catalog
              discover
              read={open}
              books={books}
              show={show}
              add={saveCatalogBook}
              importBook={(file, path) => add(file, path)}
            />
          )}
        </div>
      ) : tab === 'Catalog' ? (
        <Catalog read={open} books={books} show={show} add={saveCatalogBook} />
      ) : tab === 'Journal' ? (
        <>
          <Notes books={books} save={save} open={open} />
        </>
      ) : (
        <>
          {tab === 'Home' && (
            <div className="home-overview">
              {featured && (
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
                      {latest.cfi ? ' · ' + Math.round(bookProgress(latest) * 100) + '%' : ''}
                    </span>
                    {latest.cfi && <progress max={1} value={bookProgress(latest)} />}
                    <b>
                      {t(latest.cfi ? 'Resume' : 'Start reading')} <ArrowRight size={17} />
                    </b>
                  </div>
                </BookButton>
              )}
              {(p.activity || showGuide) && (
                <div className="home-side">
                  {p.activity && <Activity books={books} />}
                  {showGuide && (
                    <Guide
                      close={() => {
                        replay(false)
                        change({ guide: false })
                      }}
                    />
                  )}
                </div>
              )}
            </div>
          )}
          {tab === 'Home' && !showGuide && !p.featured && !p.activity && !p.shelf && (
            <button onClick={() => configure(true)}>{t('Customize home', 'تخصيص الرئيسية')}</button>
          )}
          {(tab !== 'Home' ||
            (p.shelf && (shown.length > 0 || !featured || !homeBooks.length))) && (
            <>
              {!selection && (
                <div className="heading">
                  <h2>
                    {tab === 'Home'
                      ? homeShelf || t(homeFilter === 'All' ? 'On your shelf' : homeFilter)
                      : t('My library')}
                  </h2>
                  {tab === 'Home' && (
                    <button onClick={() => openCollection(homeShelf, homeFilter)}>
                      {t('View all')} <ChevronRight size={16} />
                    </button>
                  )}
                </div>
              )}
              {tab === 'Library' && (
                <>
                  {!shelfView && (
                    <SearchField
                      label="Search library"
                      placeholder={t('Search by title or author')}
                      value={query}
                      onChange={search}
                    />
                  )}
                  {!selection && (
                    <div className="library-toolbar">
                      <button
                        aria-expanded={panel === 'filters'}
                        aria-haspopup="dialog"
                        onClick={() => setPanel('filters')}
                      >
                        <SlidersHorizontal size={18} />
                        {t('Filters', 'التصفية')}
                      </button>
                      <button
                        aria-pressed={shelfView}
                        onClick={() => {
                          showShelves(!shelfView)
                          search('')
                        }}
                      >
                        <LibraryBig size={18} />
                        {shelfView ? t('Books', 'الكتب') : t('Shelves')}
                      </button>
                      <button
                        aria-label={t('Library actions', 'إجراءات المكتبة')}
                        aria-expanded={panel === 'actions'}
                        onClick={() => setPanel('actions')}
                      >
                        <MoreHorizontal size={20} />
                      </button>
                    </div>
                  )}
                  {panel === 'actions' && (
                    <Sheet title="Library actions" close={closePanel}>
                      <div className="menu-list">
                        <button disabled={!books.length} onClick={() => startSelecting()}>
                          <ListChecks />
                          {t('Select books')}
                        </button>
                        <button
                          onClick={() => {
                            closePanel()
                            report('')
                            manage(true)
                          }}
                        >
                          {t('Backup')}
                        </button>
                      </div>
                    </Sheet>
                  )}
                  {panel === 'filters' && (
                    <Sheet title="Sort and filter" close={closePanel}>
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
                          <button
                            key={f}
                            aria-pressed={f === filter}
                            onClick={() => {
                              choose(f)
                              showShelves(false)
                              closePanel()
                            }}
                          >
                            {t(f)}
                          </button>
                        ))}
                      </nav>
                      <Toggle
                        label={hideLabel}
                        value={hideFinished}
                        update={(checked) => {
                          if (checked && filter === 'Finished') choose('All')
                          setHideFinished(checked)
                          showShelves(false)
                        }}
                      />
                      <ChoiceRow
                        label={t('Format', 'الصيغة')}
                        value={format}
                        options={[
                          ['', t('All')],
                          ['epub', 'EPUB'],
                          ['pdf', 'PDF']
                        ]}
                        choose={setFormat}
                      />
                      <ChoiceRow
                        label={t('Shelf')}
                        value={shelf}
                        options={[
                          ['', t('All shelves')],
                          ...shelves.map((name): [string, string] => [name, name])
                        ]}
                        choose={(name) => {
                          selectShelf(name)
                          showShelves(false)
                          closePanel()
                        }}
                      />
                      <ChoiceRow
                        label={t('Sort')}
                        value={order}
                        options={['Recent', 'Title', 'Author', 'Rating'].map((key) => [
                          key,
                          t(key)
                        ])}
                        choose={(key) => {
                          sort(key)
                          showShelves(false)
                          closePanel()
                        }}
                      />
                      <div className="actions">
                        <button onClick={resetFilters}>{t('Reset filters')}</button>
                        <button className="add" onClick={closePanel}>
                          {t('Done')}
                        </button>
                      </div>
                    </Sheet>
                  )}
                  {shelfView ? (
                    <ShelfList
                      books={books}
                      names={shelves}
                      open={(name) => openCollection(name)}
                      manage={(name) => {
                        manageShelf(name)
                        setPanel('manage')
                      }}
                      create={() => setPanel('create')}
                    />
                  ) : (
                    <>
                      {selection && (destination || !chosen.length) && (
                        <p className="selection-hint">
                          {destination ? (
                            <>
                              {t('Add to ', 'إضافة إلى ')}
                              <bdi>{destination}</bdi>
                            </>
                          ) : (
                            t('Tap books to select them.', 'اضغط على الكتب لتحديدها.')
                          )}
                        </p>
                      )}

                      {!selection &&
                        (format ||
                          hideFinished ||
                          filter !== 'All' ||
                          shelf ||
                          order !== 'Recent') && (
                          <div className="library-selection">
                            <span>
                              {[
                                shelf,
                                filter === 'All' ? '' : t(filter),
                                format.toUpperCase(),
                                hideFinished ? hideLabel : '',
                                order === 'Recent' ? '' : t(order)
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                            {shelf && books.length > 0 && (
                              <button onClick={() => startSelecting(undefined, shelf)}>
                                {t('Add books', 'إضافة كتب')}
                              </button>
                            )}
                            <button onClick={resetFilters}>{t('Reset filters')}</button>
                          </div>
                        )}
                    </>
                  )}
                </>
              )}
              {!(tab === 'Library' && shelfView) && (
                <>
                  <section>
                    {shown.slice(0, tab === 'Home' ? 6 : limit).map((b) => (
                      <div key={b.id} className="item">
                        <BookButton
                          pressed={selection?.has(b.id)}
                          hold={(el) => (selection ? toggleBook(b.id) : showQuick(b, el))}
                          tap={() => (selection ? toggleBook(b.id) : show(b.id))}
                        >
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
                        {selection ? (
                          <i className="selection-check" aria-hidden="true">
                            {selection.has(b.id) && <Check size={19} />}
                          </i>
                        ) : (
                          <button
                            className="mark"
                            aria-label={t('Save', 'حفظ') + ' ' + b.title}
                            aria-pressed={!!b.marked}
                            onClick={() => save({ ...b, marked: !b.marked })}
                          >
                            <Bookmark size={17} fill={b.marked ? 'currentColor' : 'none'} />
                          </button>
                        )}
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
                          tab === 'Home' && p.homeCollection !== 'All'
                            ? t(
                                'No books in this collection yet.',
                                'لا توجد كتب في هذه المجموعة بعد.'
                              )
                            : query.trim() || (tab === 'Library' && hideFinished)
                              ? 'No matching books.'
                              : shelf
                                ? 'No matching books on this shelf.'
                                : filter === 'Saved'
                                  ? 'Tap a bookmark to save a book.'
                                  : filter === 'Reading'
                                    ? 'Open a book to start reading.'
                                    : filter === 'Imported'
                                      ? 'Import an EPUB or PDF to add it here.'
                                      : filter !== 'All'
                                        ? t('No books marked “', 'لا توجد كتب بحالة «') +
                                          t(filter) +
                                          t('”.', '».')
                                        : 'Add a book to get started.'
                        )}
                      </p>
                      {!books.length && tab === 'Library' && (
                        <button onClick={() => setPanel('add')}>{t('Add to library')}</button>
                      )}
                      {tab === 'Home' && homeShelf && books.length > 0 && (
                        <button onClick={() => startSelecting(undefined, homeShelf)}>
                          {t('Add books', 'إضافة كتب')}
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
      {selection ? (
        <nav className="dock bulk-bar" aria-label={t('Book actions')}>
          <button
            disabled={!chosen.length || busy}
            onClick={() => (destination ? assign(chosen, destination) : move(chosen))}
          >
            <LibraryBig />
            {destination ? t('Add selected books', 'إضافة الكتب المحددة') : t('Shelf')}
          </button>
          {!destination && (
            <>
              <button disabled={!chosen.length || busy} onClick={() => setPanel('status')}>
                <CheckCircle2 />
                {t('Status')}
              </button>
              <button disabled={!chosen.length || busy} onClick={() => setPanel('bulk')}>
                <MoreHorizontal />
                {t('More', 'المزيد')}
              </button>
            </>
          )}
        </nav>
      ) : (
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
              aria-current={(tab === 'Catalog' ? 'Library' : tab) === name ? 'page' : undefined}
              onClick={() => {
                go(name)
                showShelves(false)
                search('')
                window.scrollTo(0, 0)
              }}
            >
              <Icon size={21} />
              {t(name)}
            </button>
          ))}
        </nav>
      )}
    </main>
  )
}
async function startApp() {
  if (native) {
    try {
      await deviceData.initialize(storage)
    } catch {
      alert(
        t(
          'Device settings unavailable. Changes may not persist.',
          'إعدادات الجهاز غير متاحة. قد لا تُحفظ التغييرات.'
        )
      )
    }
  }
  loadPreferences()
  createRoot(document.getElementById('root')!).render(<App />)
}
void startApp()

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
