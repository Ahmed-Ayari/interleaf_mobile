import { day } from './readingTime'
import { registerPlugin } from '@capacitor/core'
import { backup, unpack, fingerprint, maxSize } from './transfer'
import type { Book } from './main'
import { deviceData } from './deviceData'
import { t } from './preferences'

const access = registerPlugin<{
  authorize(options: { silent: boolean; wifiOnly: boolean }): Promise<{ token: string }>
}>(
  'DriveAccess',
  import.meta.env.MODE === 'test'
    ? { web: async () => ({ authorize: async () => ({ token: 'test-only' }) }) }
    : {}
)
const host = 'https://www.googleapis.com'
const path = '/drive/v3/files'
const manifest = 'interleaf-library-v1'
type Entry = { id: string; name: string; size: string }
function content(b: Book) {
  const { time, onDisk, ...record } = b
  return JSON.stringify(
    Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)))
  )
}
// Track progress separately from edits to notes, covers and other metadata.
function position(b: Book) {
  return { cfi: b.cfi, fraction: b.fraction, positionAt: b.positionAt }
}
function metadata(b: Book) {
  const { cfi, fraction, positionAt, places, ...rest } = b
  return rest
}
function reconcile(
  local: Book,
  remote: Book,
  prior: Book | undefined,
  choose: (a: Book, b: Book) => Book
) {
  const a = content(local),
    b = content(remote),
    base = prior && content(prior)
  if (a === b || base === b) return local
  if (base === a) return remote
  let decision: Book | undefined
  const resolve = () => (decision ??= choose(local, remote))
  const left = content(metadata(local)),
    right = content(metadata(remote)),
    previous = prior && content(metadata(prior))
  const record =
    left === right || right === previous ? local : left === previous ? remote : resolve()
  const x = JSON.stringify(position(local)),
    y = JSON.stringify(position(remote)),
    z = prior && JSON.stringify(position(prior))
  const stamp = (book: Book) => (Number.isSafeInteger(book.positionAt) ? book.positionAt! : 0)
  let latest: Book
  if (x === y || y === z) latest = local
  else if (x === z) latest = remote
  else if (!prior && (!local.cfi || !remote.cfi)) latest = local.cfi ? local : remote
  else if (stamp(local) !== stamp(remote)) latest = stamp(local) > stamp(remote) ? local : remote
  else latest = resolve()
  const index = (book?: Book) =>
    new Map((book?.places || []).map((p) => [p.id || JSON.stringify([p.cfi, p.date]), p]))
  const l = index(local),
    r = index(remote),
    old = index(prior)
  const places = []
  for (const key of new Set([...l.keys(), ...r.keys()])) {
    const one = l.get(key),
      two = r.get(key),
      before = JSON.stringify(old.get(key))
    const first = JSON.stringify(one),
      second = JSON.stringify(two)
    const item =
      first === second || second === before
        ? one
        : first === before
          ? two
          : resolve() === local
            ? one
            : two
    if (item) places.push(item)
  }
  return {
    ...metadata(record),
    ...position(latest),
    time: Math.max(local.time, remote.time),
    places: places.sort((a, b) => b.date - a.date)
  }
}
async function connect(silent = false) {
  const { token } = await access
    .authorize({ silent, wifiOnly: silent && deviceData.getItem('drive-wifi') === '1' })
    .catch((e) => {
      if (e.message === 'wifi') throw e
      throw Error('auth')
    })
  async function request(route: string, method = 'GET', body?: Blob) {
    const result = await fetch(host + route, {
      method,
      body,
      headers: { Authorization: 'Bearer ' + token },
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(120000)
    })
    if (!result.ok) throw Error(String(result.status))
    return result
  }
  const { user } = await (
    await request('/drive/v3/about?fields=user(permissionId,emailAddress)')
  ).json()
  if (!user?.permissionId) throw Error('auth')
  const account = deviceData.getItem('drive-account')
  if (account && account !== user.permissionId) throw Error('account')
  if (!account) {
    if (silent) throw Error('auth')
    if (
      !confirm(
        t('Use this Google Drive account?', 'استخدام حساب Google Drive هذا؟') +
          ' ' +
          (user.emailAddress || '')
      )
    )
      throw Error('cancel')
    deviceData.setItem('drive-account', user.permissionId)
  }
  const entries: Entry[] = []
  let cursor = ''
  do {
    const q = new URLSearchParams({
      spaces: 'appDataFolder',
      fields: 'nextPageToken,files(id,name,size)',
      q: 'trashed = false',
      pageSize: '1000'
    })
    if (cursor) q.set('pageToken', cursor)
    const page = await (await request(path + '?' + q)).json()
    entries.push(
      ...page.files.filter(
        (e: Entry) => e.name === manifest || /^interleaf-[0-9a-f]{64}$/.test(e.name)
      )
    )
    cursor = page.nextPageToken
  } while (cursor)
  return {
    entries,
    async upload(name: string, data: Blob) {
      const boundary = crypto.randomUUID()
      const body = new Blob(
        [
          '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',
          JSON.stringify({ name, parents: ['appDataFolder'] }),
          '\r\n--' + boundary + '\r\nContent-Type: application/octet-stream\r\n\r\n',
          data,
          '\r\n--' + boundary + '--\r\n'
        ],
        { type: 'multipart/related; boundary=' + boundary }
      )
      await request('/upload' + path + '?uploadType=multipart', 'POST', body)
    },
    async download(entry: Entry, limit: number) {
      if (!(Number(entry.size) > 0 && Number(entry.size) <= limit)) throw Error('size')
      const blob = await (
        await request(path + '/' + encodeURIComponent(entry.id) + '?alt=media')
      ).blob()
      if (blob.size !== Number(entry.size)) throw Error('incomplete')
      return new File([blob], entry.name)
    },
    remove: (e: Entry) => request(path + '/' + encodeURIComponent(e.id), 'DELETE')
  }
}
export async function eraseCloud() {
  const drive = await connect()
  for (const entry of drive.entries) await drive.remove(entry)
}
export async function syncLibrary(
  books: Book[],
  shelves: string[],
  files: boolean,
  get: (id: string) => Promise<File>,
  apply: (rows: Book[], names: string[]) => Promise<void>,
  base: Book[],
  silent = false,
  current = () => true
) {
  const drive = await connect(silent)
  const old = drive.entries.filter((e) => e.name === manifest)
  const rows = new Map(books.filter((b) => b.id.length > 1).map((b) => [b.id, b]))
  const names = new Set(shelves)
  const sessions: Record<string, string> = {}
  for (const entry of old) {
    const data = await unpack(await drive.download(entry, 64 * 1024 * 1024 + 4), true)
    for (const name of data.shelves) names.add(name)
    Object.assign(sessions, data.sessions)
    for (const { book } of data.records) {
      const local = rows.get(book.id)
      const prior = base.find((b) => b.id === book.id)
      rows.set(
        book.id,
        local
          ? reconcile(local, book, prior, (a, b) => {
              if (silent) throw Error('conflict')
              const percent = (r: Book) => Math.round((r.fraction || 0) * 100) + '%'
              const choice = prompt(
                a.title +
                  '\n' +
                  t(
                    'Conflicting edits. Choose which conflicting values to keep. Other notes are merged.',
                    'اختر النسخة المفضلة للتعديلات المتعارضة. ستُدمج الملاحظات الأخرى.'
                  ) +
                  '\n1 · ' +
                  t('Current', 'الحالي') +
                  ' ' +
                  percent(a) +
                  '\n2 · Drive ' +
                  percent(b)
              )
              if (choice !== '1' && choice !== '2') throw Error('cancel')
              return choice === '1' ? a : b
            })
          : book
      )
    }
  }
  const available = new Set(drive.entries.map((e) => e.name))
  if (files)
    for (const book of books) {
      const name = 'interleaf-' + book.id
      if (book.manual || book.id.length === 1 || available.has(name)) continue
      if (!current()) throw Error('stale')
      const file = await get(book.id)
      if ((await fingerprint(file)) !== book.id) throw Error('identity')
      await drive.upload(name, file)
    }
  const merged = [...rows.values()]
  const archive = await backup(merged, async () => undefined, [...names], true, true, sessions)
  if (!current()) throw Error('stale')
  await drive.upload(manifest, archive)
  if (!current()) throw Error('stale')
  await apply(merged, [...names])
  for (const [key, value] of Object.entries(sessions)) {
    if (deviceData.getItem(key) !== null) continue
    const date = new Date(Number(key.split('/')[2]))
    if (!Number.isFinite(date.valueOf())) continue
    const daily = 'seconds/' + day(date)
    deviceData.setItem(key, value)
    deviceData.setItem(daily, String(Number(deviceData.getItem(daily) || 0) + Number(value)))
  }
  for (const entry of old) await drive.remove(entry)
  deviceData.setItem('drive-last', String(Date.now()))
  return { merged, available: [...available] }
}
export async function downloadBook(book: Book) {
  const drive = await connect()
  const entry = drive.entries.find((e) => e.name === 'interleaf-' + book.id)
  if (!entry) throw Error('missing')
  const file = await drive.download(entry, maxSize)
  if ((await fingerprint(file)) !== book.id) throw Error('identity')
  return new File([file], book.title + (book.format === 'pdf' ? '.pdf' : '.epub'))
}
