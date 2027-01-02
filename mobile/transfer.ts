import { deviceData } from './deviceData'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import type { Book } from './main'
import { t, prefs, change } from './preferences'

export const maxSize = 300 * 1024 * 1024
export async function fingerprint(file: Blob) {
  const hash = sha256.create()
  for (let pos = 0; pos < file.size; pos += 1048576)
    hash.update(new Uint8Array(await file.slice(pos, pos + 1048576).arrayBuffer()))
  return bytesToHex(hash.digest())
}
function encoded(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
export async function deliver(name: string, blob: Blob) {
  if (!Capacitor.isNativePlatform()) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    return
  }
  const uri = await writeBlob(name, Directory.Cache, blob)
  await Share.share({ files: [uri], dialogTitle: 'Save or share ' + name })
}
async function writeBlob(name: string, directory: Directory, blob: Blob) {
  const opt = { path: name, directory, recursive: true }
  const chunk = 768 * 1024
  const { uri } = await Filesystem.writeFile({ ...opt, data: await encoded(blob.slice(0, chunk)) })
  for (let i = chunk; i < blob.size; i += chunk)
    await Filesystem.appendFile({ ...opt, data: await encoded(blob.slice(i, i + chunk)) })
  return uri
}

function nativePath(id: string) {
  if (!/^[0-9a-f]{64}$/.test(id)) throw Error('Invalid file id')
  return { path: 'epubs/' + id + '.epub', directory: Directory.Data }
}
// Foliate's ZIP reader requests slices by byte offset. Keep full files for
// exports, but don't transfer hundreds of MiB just to render a chapter.
export async function readerSource(id: string) {
  const opt = nativePath(id)
  const { size } = await Filesystem.stat(opt)
  if (!size || size > maxSize) throw Error('Invalid EPUB size')
  if (size < 16 * 1024 * 1024) return readEpubFile(opt)
  const slice = (start = 0, end = size) => {
    const clamp = (n: number) => (n < 0 ? Math.max(0, size + n) : Math.min(size, n))
    const first = clamp(start)
    const last = Math.max(first, clamp(end))
    return {
      size: last - first,
      async arrayBuffer() {
        const bytes = new Uint8Array(last - first)
        for (let offset = first; offset < last; offset += 786432) {
          const length = Math.min(786432, last - offset)
          const { data } = await Filesystem.readFile({ ...opt, offset, length })
          if (typeof data !== 'string') throw Error('Invalid EPUB data')
          const raw = atob(data)
          if (raw.length !== length) throw Error('Incomplete EPUB')
          for (let i = 0; i < length; i++) bytes[offset - first + i] = raw.charCodeAt(i)
        }
        return bytes.buffer
      }
    }
  }
  return { name: id + '.epub', type: 'application/epub+zip', slice, ...slice() }
}

export async function readEpubFile(opt: { path: string; directory: Directory }) {
  const { uri } = await Filesystem.getUri(opt)
  const { size } = await Filesystem.stat(opt)
  if (!size || size > maxSize) throw Error('Invalid EPUB size')
  try {
    const response = await fetch(Capacitor.convertFileSrc(uri))
    if (!response.ok) throw Error()
    const blob = await response.blob()
    if (blob.size !== size) throw Error()
    return new File([blob], opt.path.split('/').pop()!, { type: 'application/epub+zip' })
  } catch {
    // Some Android WebViews reject a large single local response.
    const parts: Blob[] = []
    for (let offset = 0; offset < size; offset += 786432) {
      const length = Math.min(786432, size - offset)
      const { data } = await Filesystem.readFile({ ...opt, offset, length })
      if (typeof data !== 'string') throw Error()
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
      if (bytes.length !== length) throw Error('Incomplete EPUB')
      parts.push(new Blob([bytes]))
    }
    return new File(parts, opt.path.split('/').pop()!, { type: 'application/epub+zip' })
  }
}
export function readNative(id: string) {
  return readEpubFile(nativePath(id))
}
export async function storeNative(id: string, file: File) {
  const opt = nativePath(id)
  await writeBlob(opt.path, opt.directory, file)
}
export async function eraseNative(id: string) {
  await Filesystem.deleteFile(nativePath(id))
}
// Only portable display settings and reading data belong in a library export.
const readerOptions: Record<string, string[]> = {
  readerFlow: ['scrolled', 'paginated'],
  pageLayout: ['auto', 'single', 'double'],
  night: ['true', 'false'],
  paper: ['White', 'Ivory', 'Sepia'],
  turnSpeed: ['Paper', 'Swift', 'Instant'],
  family: ['serif', 'sans-serif', 'monospace', 'Literata', 'Atkinson']
}
export function portable(key: string, value: unknown): value is string {
  if (typeof value !== 'string') return false
  if (Object.hasOwn(readerOptions, key)) return readerOptions[key].includes(value)
  if (!/^\d+(\.\d+)?$/.test(value)) return false
  const n = Number(value)
  if (key === 'size') return n >= 14 && n <= 32
  if (key === 'margin') return n >= 2 && n <= 14
  if (key === 'leading') return n >= 1.2 && n <= 2.1
  if (key === 'goal') return [5, 10, 15, 20, 30, 45, 60].includes(n)
  if (/^annual(Hours|Books)\/\d{4}$/.test(key))
    return Number.isInteger(n) && n >= 0 && n <= 500 && (!key.startsWith('annualHours') || n > 0)
  if (/^seconds\/\d{4}-\d{1,2}-\d{1,2}$/.test(key)) return n <= 90000
  return /^session\/[a-zA-Z0-9-]{1,100}\/\d{1,14}\/[a-f0-9-]{36}$/.test(key) && n <= 31536000
}
function history() {
  const { accent, theme, language, featured, activity, shelf, homeCollection } = prefs()
  return {
    display: { accent, theme, language, featured, activity, shelf, homeCollection },
    values: Object.fromEntries(
      deviceData
        .keys()
        .filter((k) => portable(k, deviceData.getItem(k)))
        .map((k) => [k, deviceData.getItem(k)])
    )
  }
}
function missingHistory(data?: ReturnType<typeof history>) {
  const values = Object.entries(data?.values || {}).filter(
    ([key, value]) => portable(key, value) && deviceData.getItem(key) === null
  )
  const display = deviceData.getItem('interleaf.preferences.v1') ? undefined : data?.display
  if (
    display &&
    (!['Light', 'Dark', 'System'].includes(display.theme) ||
      !['en', 'ar'].includes(display.language) ||
      !['Black', 'Clay', 'Indigo', 'Berry'].includes(display.accent) ||
      typeof display.homeCollection !== 'string' ||
      (!['All', 'Reading', 'Saved', 'Want to read'].includes(display.homeCollection) &&
        !display.homeCollection.startsWith('shelf:')) ||
      ![display.featured, display.activity, display.shelf].every((v) => typeof v === 'boolean'))
  )
    throw Error('Invalid display preferences')
  return {
    hasChanges: !!display || values.length > 0,
    restore() {
      const added: string[] = []
      try {
        for (const [key, value] of values) {
          if (deviceData.getItem(key) !== null) continue
          deviceData.setItem(key, value!)
          added.push(key)
        }
        if (display) {
          const { accent, theme, language, featured, activity, shelf, homeCollection } = display
          change({ accent, theme, language, featured, activity, shelf, homeCollection })
        }
      } catch (error) {
        for (const key of added) deviceData.removeItem(key)
        throw error
      }
    }
  }
}
export async function backup(
  books: Book[],
  get: (id: string) => Promise<File | undefined>,
  shelves: string[] = [],
  includeHistory = false,
  metadataOnly = false,
  remoteSessions: Record<string, string> = {}
) {
  const parts: Blob[] = []
  const rows = []
  for (const b of books) {
    const f = metadataOnly || b.manual || b.id.length === 1 ? undefined : await get(b.id)
    if (!metadataOnly && !b.manual && b.id.length > 1 && !f) throw Error('Missing EPUB')
    const { onDisk, ...book } = b
    rows.push({ book, size: f?.size || 0 })
    if (f) parts.push(f)
  }
  const manifest = new Blob([
    JSON.stringify({
      format: 'interleaf-mobile-1',
      rows,
      shelves,
      history: metadataOnly
        ? {
            values: {
              ...remoteSessions,
              ...Object.fromEntries(
                Object.entries(history().values).filter(([key]) => key.startsWith('session/'))
              )
            }
          }
        : includeHistory
          ? history()
          : undefined
    })
  ])
  if (manifest.size > 64 * 1024 * 1024) throw Error('Manifest too large')
  const size = new DataView(new ArrayBuffer(4))
  size.setUint32(0, manifest.size)
  return new Blob([size, manifest, ...parts], { type: 'application/octet-stream' })
}
export async function unpack(file: File, metadataOnly = false) {
  const size = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0)
  if (size > 64 * 1024 * 1024) throw Error()
  const manifest = JSON.parse(await file.slice(4, 4 + size).text())
  if (manifest.format !== 'interleaf-mobile-1' || !Array.isArray(manifest.rows)) throw Error()
  const seen = new Set<string>()
  let pos = 4 + size
  const records: { book: Book; file?: File }[] = []
  for (const row of manifest.rows) {
    const b: Book = row.book,
      n = row.size
    if (
      typeof b.id !== 'string' ||
      seen.has(b.id) ||
      !Number.isSafeInteger(n) ||
      n < 0 ||
      n > maxSize ||
      pos + n > file.size ||
      (b.otherShelves != null &&
        (!Array.isArray(b.otherShelves) ||
          b.otherShelves.some((name: unknown) => typeof name !== 'string'))) ||
      (b.finishedAt != null &&
        (!Number.isSafeInteger(b.finishedAt) ||
          b.finishedAt < 0 ||
          b.finishedAt > 8640000000000000)) ||
      typeof b.title !== 'string' ||
      typeof b.author !== 'string' ||
      !Number.isFinite(b.time) ||
      [b.cfi, b.review, b.shelf, b.status, b.isbn].some(
        (v) => v != null && typeof v !== 'string'
      ) ||
      [b.catalogWork, b.catalogEdition, b.bookLanguage, b.wikisource].some(
        (v) => v != null && typeof v !== 'string'
      ) ||
      (b.subjects != null &&
        (!Array.isArray(b.subjects) || b.subjects.some((v: unknown) => typeof v !== 'string'))) ||
      (b.cover && !/^data:image\/(?:jpeg|webp|png);base64,/.test(b.cover)) ||
      (b.places &&
        (!Array.isArray(b.places) ||
          b.places.some(
            (p) =>
              (p.id != null && typeof p.id !== 'string') ||
              typeof p.text !== 'string' ||
              typeof p.cfi !== 'string' ||
              !Number.isFinite(p.date) ||
              !Number.isFinite(p.fraction) ||
              [p.tags, p.color].some((v) => v != null && typeof v !== 'string')
          )))
    )
      throw Error()
    delete b.onDisk
    delete b.trashedAt
    if (b.format !== undefined && !['pdf', 'epub'].includes(b.format)) throw Error()
    seen.add(b.id)
    if (n) {
      // Android document-provider slices can be readable but fail IndexedDB writes
      // with InvalidBlob. Store the exact bytes validated, detached from the picker.
      const hash = sha256.create()
      const parts: Blob[] = []
      for (let offset = 0; offset < n; offset += 1048576) {
        const end = Math.min(n, offset + 1048576)
        const bytes = await file.slice(pos + offset, pos + end).arrayBuffer()
        if (bytes.byteLength !== end - offset) throw Error('Incomplete backup')
        hash.update(new Uint8Array(bytes))
        parts.push(new Blob([bytes]))
      }
      if (bytesToHex(hash.digest()) !== b.id) throw Error()
      const pdf = (await parts[0].slice(0, 5).text()) === '%PDF-'
      if (pdf !== (b.format === 'pdf')) throw Error('Invalid format')
      const epub = new File(parts, pdf ? 'restored.pdf' : 'restored.epub', {
        type: pdf ? 'application/pdf' : 'application/epub+zip'
      })
      records.push({ book: b, file: epub })
      pos += n
    } else {
      if (
        !(metadataOnly && !b.manual && /^[a-f0-9]{64}$/.test(b.id)) &&
        !/^[012]$/.test(b.id) &&
        !(b.manual && /^manual-[\da-f-]{36}$/.test(b.id))
      )
        throw Error()
      records.push({ book: b })
    }
  }
  if (pos !== file.size) throw Error()
  const shelves: string[] = manifest.shelves ?? []
  if (!Array.isArray(shelves) || shelves.some((name) => typeof name !== 'string')) throw Error()
  const sessions: Record<string, string> = {}
  if (metadataOnly)
    for (const [key, value] of Object.entries(manifest.history?.values || {})) {
      if (key.startsWith('session/') && portable(key, value)) sessions[key] = value
    }
  return {
    records,
    shelves,
    sessions,
    history: missingHistory(metadataOnly ? undefined : manifest.history)
  }
}

export function markdown(books: Book[]) {
  return books
    .map((b) =>
      [
        '# ' + b.title,
        b.author === 'Unknown author' ? t(b.author) : b.author,
        b.review ? '## ' + t('Review', 'مراجعة') + '\n\n' + b.review : '',
        ...(b.places || []).map((p) =>
          [
            '## ' +
              new Date(p.date).toISOString().slice(0, 10) +
              ' · ' +
              Math.round(p.fraction * 100) +
              '%',
            p.text || t('Bookmark', 'إشارة مرجعية'),
            p.tags
          ]
            .filter(Boolean)
            .join('\n\n')
        )
      ]
        .filter(Boolean)
        .join('\n\n')
    )
    .join('\n\n---\n\n')
}

export async function quoteCard(text: string, b: Book) {
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1350
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#000000'
  ctx.fillRect(0, 0, 1080, 1350)
  ctx.fillStyle = '#e0c886'
  ctx.font = '160px Georgia,serif'
  const rtl = prefs().language === 'ar'
  ctx.direction = rtl ? 'rtl' : 'ltr'
  const x = rtl ? 980 : 100
  ctx.fillText('“', x, 206)
  ctx.fillStyle = '#fff5de'
  let lines: string[] = []
  for (let size = 66; size >= 28; size -= 2) {
    ctx.font = size + 'px Georgia,serif'
    lines = ['']
    for (const word of text.split(/\s+/)) {
      const line = lines.length - 1
      const next = (lines[line] + ' ' + word).trim()
      if (ctx.measureText(next).width <= 880) lines[line] = next
      else lines.push(word)
    }
    if (lines.length * size * 1.35 <= 840) {
      lines.forEach((v, i) => ctx.fillText(v, x, 276 + i * size * 1.35, 880))
      break
    }
    if (size === 28) throw Error('Select a shorter quote')
  }
  ctx.font = '40px Georgia,serif'
  ctx.fillStyle = '#e0c886'
  ctx.fillText(b.title, x, 1160, 880)
  ctx.font = '32px sans-serif'
  ctx.fillText(b.author === 'Unknown author' ? t(b.author) : b.author, x, 1220, 880)
  const png = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((v) => (v ? resolve(v) : reject()))
  )
  await deliver('Interleaf-quote.png', png)
}
