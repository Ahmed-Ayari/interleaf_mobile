import { useEffect, useState } from 'react'
import { prefs } from './preferences'

export type Result = {
  key: string
  googleId?: string
  description?: string
  published?: string
  title: string
  author_name?: string[]
  first_publish_year?: number
  cover_i?: number
  isbn?: string
  edition?: string
  subjects: string[]
  language?: string
}

export function isbnKey(value: string) {
  const id = value.replace(/[\s-]/g, '').toUpperCase()
  if (
    /^97[89]\d{10}$/.test(id) &&
    Array.from(id).reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0) % 10 === 0
  )
    return id
  if (
    /^\d{9}[\dX]$/.test(id) &&
    Array.from(id).reduce((s, c, i) => s + (c === 'X' ? 10 : Number(c)) * (10 - i), 0) % 11 === 0
  ) {
    const prefix = '978' + id.slice(0, 9)
    const sum = Array.from(prefix).reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0)
    return prefix + ((10 - (sum % 10)) % 10)
  }
  return ''
}
const strings = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()) : []
export async function searchCatalog(term: string, field?: 'subject' | 'author'): Promise<Result[]> {
  if (!prefs().online) return []
  const isbn = field ? '' : isbnKey(term)
  const params = new URLSearchParams({
    limit: '10',
    fields:
      'key,title,author_name,first_publish_year,cover_i,subject,editions,editions.key,editions.title,editions.cover_i,editions.language,editions.isbn_13,editions.isbn_10',
    [field || (isbn ? 'isbn' : 'q')]: isbn || term.trim()
  })
  const response = await fetch('https://openlibrary.org/search.json?' + params, {
    signal: AbortSignal.timeout(12000),
    credentials: 'omit'
  })
  if (!response.ok) throw Error('Catalogue unavailable')
  const { docs } = await response.json()
  if (!Array.isArray(docs)) throw Error('Invalid catalogue')
  return docs.flatMap((row) => {
    if (typeof row?.key !== 'string' || typeof row.title !== 'string' || !row.title.trim())
      return []
    const ed = row.editions?.docs?.[0]
    const edition = typeof ed?.key === 'string' ? ed.key : undefined
    const id = ed?.cover_i ?? (isbn ? undefined : row.cover_i)
    return [
      {
        key: row.key,
        title:
          typeof ed?.title === 'string' && ed.title.trim() ? ed.title.trim() : row.title.trim(),
        author_name: strings(row.author_name),
        first_publish_year: Number.isInteger(row.first_publish_year)
          ? row.first_publish_year
          : undefined,
        cover_i: Number.isSafeInteger(id) && id > 0 ? id : undefined,
        edition,
        isbn: isbn || [...strings(ed?.isbn_13), ...strings(ed?.isbn_10)].map(isbnKey).find(Boolean),
        subjects: strings(row.subject).slice(0, 32),
        language: strings(ed?.language)[0]
      }
    ]
  })
}

export function googleImage(id?: string) {
  if (prefs().online && id && /^[a-zA-Z0-9_-]{1,60}$/.test(id))
    return (
      'https://books.google.com/books/content?id=' +
      id +
      '&printsec=frontcover&img=1&zoom=1&source=gbs_api'
    )
}
export async function googleSearch(query: string): Promise<Result[]> {
  if (!prefs().online) return []
  const isbn = isbnKey(query)
  const response = await fetch('https://interleaf-books.vercel.app/api/books', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: isbn ? 'isbn:' + isbn : query.trim() }),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(14000)
  })
  if (response.status === 429) throw Error('limit')
  if (!response.ok) throw Error('Search failed')
  const { items } = await response.json()
  if (!Array.isArray(items)) return []
  return items.flatMap(({ id, volumeInfo: v }) => {
    if (
      typeof id !== 'string' ||
      !googleImage(id) ||
      typeof v?.title !== 'string' ||
      !v.title.trim()
    )
      return []
    const ids = Array.isArray(v.industryIdentifiers)
      ? v.industryIdentifiers.flatMap((x: { identifier?: string }) =>
          typeof x?.identifier === 'string' ? [isbnKey(x.identifier)] : []
        )
      : []
    return [
      {
        key: 'google:' + id,
        googleId: id,
        edition: 'google:' + id,
        title: v.title.trim(),
        author_name: strings(v.authors),
        isbn: ids.find(Boolean),
        subjects: strings(v.categories),
        language: typeof v.language === 'string' ? v.language : undefined,
        description: typeof v.description === 'string' ? v.description.slice(0, 4000) : '',
        published: typeof v.publishedDate === 'string' ? v.publishedDate : undefined
      }
    ]
  })
}
export function metadata(h: Result) {
  return {
    catalogWork: h.key,
    catalogEdition: h.edition,
    coverId: h.cover_i,
    subjects: h.subjects,
    bookLanguage: h.language,
    firstPublished: h.first_publish_year
  }
}

// The URL is always derived from a numeric ID, including after backup restore.
export function useCatalogCover(id?: number, saved = false) {
  const [image, setImage] = useState<{ id: number; url: string }>()
  const online = prefs().online
  useEffect(() => {
    if (!id || !Number.isSafeInteger(id) || id <= 0) return
    const url = 'https://covers.openlibrary.org/b/id/' + id + '-M.jpg?default=false'
    const controller = new AbortController()
    let disposed = false,
      src = ''
    async function load() {
      const cache = saved
        ? await window.caches?.open('interleaf-covers-v1').catch(() => undefined)
        : undefined
      const cached = await cache?.match(url).catch(() => undefined)
      if (disposed || (!cached && (!online || !prefs().online))) return
      const res =
        cached ??
        (await fetch(url, {
          credentials: 'omit',
          signal: controller.signal,
          referrerPolicy: 'no-referrer'
        }))
      if (!res.ok || !/^image\/(jpeg|png|webp)\b/i.test(res.headers.get('content-type') || ''))
        return
      const blob = await res.blob()
      if (disposed || !blob.size || blob.size > 1024 * 1024) return
      const bitmap = await createImageBitmap(blob)
      const valid = bitmap.width > 1 && bitmap.height > 1
      bitmap.close()
      if (!valid || disposed) return
      src = URL.createObjectURL(blob)
      setImage({ id: id!, url: src })
      if (cache && !cached) {
        await cache.put(url, new Response(blob, { headers: { 'Content-Type': blob.type } }))
        const entries = await cache.keys()
        if (entries.length > 128)
          await Promise.all(entries.slice(0, -128).map((entry) => cache.delete(entry)))
      }
    }
    const timer = setTimeout(() => controller.abort(), 10000)
    load()
      .catch(() => {})
      .finally(() => clearTimeout(timer))
    return () => {
      disposed = true
      controller.abort()
      clearTimeout(timer)
      if (src) URL.revokeObjectURL(src)
    }
  }, [id, online, saved])
  return image?.id === id ? image?.url : undefined
}
