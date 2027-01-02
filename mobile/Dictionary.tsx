import { useEffect, useState, useRef } from 'react'
import { openDB } from 'idb'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { t, prefs } from './preferences'
import { Sheet } from './organize'

type Entry = [string, [string, string][]]
import { deviceData } from './deviceData'
const packs = {
  en: {
    label: 'English',
    size: '1.2 MB',
    digest: '539a87cc86a46c8ceaeed219aa8cf1322b06ec8e7bdcfd645f20755e0b7f0511'
  },
  ar: {
    label: 'Arabic',
    size: '439 KB',
    digest: '035b5ef3ef43380746124938ef2f8e838008da5b80bf35e894e5dd3372f83e22'
  },
  fr: {
    label: 'French',
    size: '1.1 MB',
    digest: 'a6bf3e9f4955acbaa99ebeb17c49cbd9b8ff9944f77999fbb03ad9396f70a780'
  }
}
type Language = keyof typeof packs
export function Dictionaries({ word = '' }: { word?: string }) {
  const [language, select] = useState<Language>(
    /[\u0600-\u06ff]/.test(word)
      ? 'ar'
      : deviceData.getItem('dictionary-latin') === 'fr'
        ? 'fr'
        : 'en'
  )
  return (
    <>
      <div className="dictionary-options">
        {(['en', 'fr', 'ar'] as const).map((lang) => (
          <button
            key={lang}
            aria-pressed={language === lang}
            onClick={() => {
              select(lang)
              if (lang !== 'ar') deviceData.setItem('dictionary-latin', lang)
            }}
          >
            {lang === 'ar' ? 'العربية' : lang === 'fr' ? 'Français' : 'English'}
          </button>
        ))}
      </div>
      <Pack key={language} language={language} word={word} />
    </>
  )
}
function Pack({ word, language }: { word: string; language: Language }) {
  const { label, digest, size } = packs[language]
  const url =
    'https://raw.githubusercontent.com/Ahmed-Ayari/interleaf_mobile/main/mobile/dictionaries/' +
    language +
    '-v1.gz'
  const store = 'english'
  const dictionary = () =>
    openDB('interleaf-dictionaries' + (language === 'en' ? '' : '-' + language), 1, {
      upgrade(db) {
        db.createObjectStore(store)
      }
    })
  async function install(signal: AbortSignal) {
    const response = await fetch(url, { signal, credentials: 'omit' })
    if (!response.ok) throw Error('download')
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytesToHex(sha256(bytes)) !== digest) throw Error('invalid pack')
    const entries: Entry[] = await new Response(
      new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
    ).json()
    // Read only the relevant prefix during lookup, without one database write per word.
    const groups = new Map<string, Entry[]>()
    for (const entry of entries) {
      const prefix = entry[0].slice(0, 2)
      if (!groups.has(prefix)) groups.set(prefix, [])
      groups.get(prefix)!.push(entry)
    }
    const db = await dictionary()
    try {
      if (signal.aborted) throw Error('cancelled')
      const tx = db.transaction(store, 'readwrite')
      for (const [prefix, rows] of groups) void tx.store.put(rows, prefix)
      void tx.store.put(digest, 'installed')
      await tx.done
    } finally {
      db.close()
    }
  }
  async function lookup(word: string) {
    const db = await dictionary()
    try {
      if ((await db.get(store, 'installed')) !== digest) return null
      if (!word) return []
      if (language === 'ar') word = word.replace(/[\u0640\u064b-\u065f\u0670]/g, '')
      const stem =
        language === 'ar'
          ? word.replace(/^ال/, '')
          : language === 'fr'
            ? word.replace(/s$/, '')
            : word.replace(/(?:ies|ing|ed|es|s)$/, '')
      const forms = new Set([word])
      if (stem.length >= 2 && stem !== word) {
        if (word.endsWith('ies')) forms.add(stem + 'y')
        if (word.endsWith('es')) forms.add(word.slice(0, -1))
        forms.add(stem)
        if (/(ed|ing)$/.test(word)) {
          forms.add(stem + 'e')
          if (stem.at(-1) === stem.at(-2)) forms.add(stem.slice(0, -1))
        }
      }
      for (const key of forms) {
        const rows: Entry[] = (await db.get(store, key.slice(0, 2))) || []
        const hit = rows.find(([head]) => head === key)
        if (hit) return [hit]
      }
      return []
    } finally {
      db.close()
    }
  }

  const [result, set] = useState<Entry[] | null>()
  const [error, warn] = useState('')
  const [busy, work] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => {
    let live = true
    lookup(word)
      .then((rows) => {
        if (live) set(rows)
      })
      .catch(() => warn(t('Could not read dictionary.', 'تعذر فتح القاموس.')))
    return () => {
      live = false
      request.current?.abort()
    }
  }, [word])
  async function update() {
    work(true)
    warn('')
    const controller = new AbortController()
    request.current = controller
    const timeout = setTimeout(() => controller.abort(), 60000)
    try {
      if (result) {
        const db = await dictionary()
        try {
          await db.clear(store)
        } finally {
          db.close()
        }
      } else await install(controller.signal)
      set(await lookup(word))
    } catch {
      warn(
        t(
          'Could not update dictionary. Check your connection and storage, then try again.',
          'تعذر تحديث القاموس. تحقق من الاتصال ومساحة التخزين ثم حاول مجددًا.'
        )
      )
    } finally {
      clearTimeout(timeout)
      work(false)
    }
  }
  return (
    <div className="dictionary">
      {error && <p role="alert">{error}</p>}
      {result === undefined && !error && <p role="status">{t('Loading…', 'جارٍ التحميل…')}</p>}
      {result === null && (
        <p>
          {language !== 'en'
            ? t('Offline definitions in English.', 'تعريفات بالإنجليزية دون اتصال.')
            : t(
                'Download Simple English once to look up words offline.',
                'نزّل قاموس الإنجليزية المبسطة للبحث دون اتصال.'
              )}
        </p>
      )}
      {result &&
        word &&
        (result.length ? (
          <div lang="en" dir="ltr">
            {result[0][0] !== word && <strong>{result[0][0]}</strong>}
            {result[0][1].map(([pos, meaning], i) => (
              <p key={i}>
                <em>{pos}</em> {meaning}
              </p>
            ))}
          </div>
        ) : (
          <p>{t('No entry in this dictionary.', 'لا يوجد تعريف في هذا القاموس.')}</p>
        ))}
      {result !== undefined && (!word || !result) && (
        <button className="pref-line" disabled={busy} onClick={update}>
          {busy
            ? t('Updating…', 'جارٍ التحديث…')
            : result
              ? language !== 'en'
                ? t('Remove ' + label + ' dictionary', 'حذف قاموس ' + label)
                : t('Remove English dictionary', 'حذف قاموس الإنجليزية')
              : language !== 'en'
                ? t('Download ' + label, 'تنزيل ' + label) + ' · ' + size
                : t('Download English · 1.2 MB', 'تنزيل الإنجليزية · 1.2 ميغابايت')}
        </button>
      )}
      <small>
        <a
          href={language === 'en' ? 'https://simple.wiktionary.org/' : 'https://en.wiktionary.org/'}
          target="_blank"
          rel="noreferrer"
        >
          {language === 'en' ? 'Simple English Wiktionary' : 'English Wiktionary'}
        </a>{' '}
        via Kaikki.org ·{' '}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">
          CC BY-SA 4.0
        </a>
      </small>
    </div>
  )
}

export function Definition({ text, close }: { text: string; close: () => void }) {
  const word = text
    .trim()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .toLowerCase()
  const valid = word.length > 0 && word.length <= 90
  return (
    <Sheet title={t('Define')} close={close}>
      {valid ? (
        <>
          <strong dir="auto">{word}</strong>
          <Dictionaries word={word} />
          {prefs().online && (
            <a
              target="_blank"
              rel="noreferrer"
              href={'https://en.wiktionary.org/wiki/' + encodeURIComponent(word)}
            >
              {t('Look up on Wiktionary')}
            </a>
          )}
        </>
      ) : (
        <p>{t('Select a word or short phrase.', 'حدد كلمة أو عبارة قصيرة.')}</p>
      )}
    </Sheet>
  )
}
