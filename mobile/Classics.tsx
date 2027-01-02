import { Opds } from './Opds'
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { Filesystem, Directory } from '@capacitor/filesystem'
import { useRef, useState, useEffect } from 'react'
import { Download, BookOpen } from 'lucide-react'
import type { Result } from './catalog'
import { t, prefs } from './preferences'
import { readEpubFile } from './transfer'
import type { Book } from './main'

type Progress = { bytes: number; size: number }
const plugin = registerPlugin<{
  catalog(options: { url: string }): Promise<{ xml: string; url: string }>
  download(options: { url: string; catalog?: boolean }): Promise<{ path: string }>
  cancel(): Promise<void>
  addListener(name: 'progress', listener: (p: Progress) => void): Promise<PluginListenerHandle>
}>('Classics')

export function Classics({
  settings = false,
  match,
  books,
  read,
  importBook
}: {
  settings?: boolean
  match?: Result
  books: Book[]
  read: (b: Book) => void
  importBook: (file: File, path: string, source?: string) => Promise<boolean | undefined>
}) {
  const [url, setUrl] = useState('')
  const [invalid, invalidLink] = useState(false)

  const [current, start] = useState('')
  const [failed, fail] = useState('')
  const [progress, update] = useState<Progress>()
  const [saving, save] = useState(false)
  const pending = useRef(false)
  const cancelled = useRef(false)
  function cancel() {
    cancelled.current = true
    if (pending.current) void plugin.cancel().catch(() => {})
  }
  useEffect(() => () => cancel(), [])
  if (!prefs().online || !Capacitor.isNativePlatform()) return null
  async function download(page: string) {
    if (pending.current || !prefs().online) return
    if (page === 'link') {
      try {
        const parsed = new URL(url.trim())
        if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.hash)
          throw Error()
      } catch {
        invalidLink(true)
        return
      }
    }
    pending.current = true
    cancelled.current = false
    start(page)
    fail('')
    update(undefined)
    let listener: PluginListenerHandle | undefined,
      path = ''
    try {
      listener = await plugin.addListener('progress', update)
      if (cancelled.current) return
      const catalog = page.startsWith('https://')
      const direct = page === 'link'
      path = (await plugin.download(catalog ? { url: page, catalog: true } : { url: url.trim() }))
        .path
      if (cancelled.current) return
      const file = await readEpubFile({ directory: Directory.Cache, path })
      if (cancelled.current) return
      save(true)
      if (!(await importBook(file, path, undefined))) throw Error()
      path = ''
    } catch {
      if (!cancelled.current) fail(page)
    } finally {
      if (path) await Filesystem.deleteFile({ directory: Directory.Cache, path }).catch(() => {})
      await listener?.remove().catch(() => {})
      pending.current = false
      start('')
      save(false)
    }
  }
  function controls(page: string, title: string, book?: Book) {
    const active = current === page
    return active ? (
      <>
        <progress
          aria-label={title}
          max={progress?.size || 1}
          value={progress && progress.size > 0 ? progress.bytes : undefined}
        />
        <span role="status">
          {saving
            ? t('Saving…', 'جارٍ الحفظ…')
            : progress
              ? Math.ceil(progress.bytes / 1024) + ' KB'
              : t('Downloading…', 'جارٍ التنزيل…')}
        </span>
        <button disabled={saving} onClick={cancel}>
          {t('Cancel', 'إلغاء')}
        </button>
      </>
    ) : (
      <>
        {failed === page && (
          <span role="alert">
            {t(
              'Download failed. Check your connection or storage.',
              'تعذّر التنزيل. تحقق من الاتصال أو التخزين.'
            )}
          </span>
        )}
        <button
          disabled={!!current || (page === 'link' && !url.trim())}
          onClick={() => (book ? read(book) : download(page))}
        >
          {book ? <BookOpen size={17} /> : <Download size={17} />}
          {book
            ? t(book.cfi ? 'Resume' : 'Start reading')
            : failed === page
              ? t('Retry', 'إعادة المحاولة')
              : t('Download book', 'تنزيل الكتاب')}
        </button>
      </>
    )
  }
  const sources = (
    <div className="classics-list">
      <Opds
        settings={settings}
        match={match}
        fetchFeed={(url) => plugin.catalog({ url })}
        stop={() => {
          if (pending.current) cancel()
          else void plugin.cancel().catch(() => {})
        }}
        downloading={!!current}
        controls={controls}
      />
      {settings && (
        <details className="classic-row">
          <summary>{t('Import from URL', 'استيراد من رابط')}</summary>
          <label className="note-field">
            {t('EPUB or PDF link', 'رابط EPUB أو PDF')}
            <input
              type="url"
              dir="ltr"
              maxLength={4096}
              placeholder="https://…"
              autoComplete="off"
              disabled={!!current}
              value={url}
              onChange={(e) => {
                setUrl(e.target.value)
                invalidLink(false)
                fail('')
              }}
            />
          </label>
          <p>
            {t(
              'Direct HTTPS link to an EPUB or PDF, up to 32 MB. No redirects or sign-in.',
              'رابط HTTPS مباشر لملف EPUB أو PDF حتى 32 ميغابايت، دون إعادة توجيه أو تسجيل دخول.'
            )}
          </p>
          {invalid && (
            <p role="alert">
              {t(
                'Enter a direct HTTPS link without login details or a fragment.',
                'أدخل رابط HTTPS مباشرًا دون بيانات دخول أو جزء بعد علامة #.'
              )}
            </p>
          )}
          {controls('link', 'EPUB')}
        </details>
      )}
    </div>
  )
  return sources
}
