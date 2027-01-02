// Build the optional word list outside the APK from Kaikki's Simple English extract.
import { createReadStream, writeFileSync, mkdirSync } from 'node:fs'
import { createGunzip, gzipSync } from 'node:zlib'
import { createInterface } from 'node:readline'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const language = process.argv[3] || 'en'
const source = process.argv[2] || '.cache/simple.jsonl.gz'
const stream = createReadStream(source)
const entries = new Map()
const lines = createInterface({
  input: source.endsWith('.gz') ? stream.pipe(createGunzip()) : stream
})
for await (const line of lines) {
  const { lang_code, word, pos, senses } = JSON.parse(line)
  if (lang_code !== language || !word || word.length > 90) continue
  const key =
    language === 'ar' ? word.replace(/[\u0640\u064b-\u065f\u0670]/g, '') : word.toLowerCase()
  if (
    language !== 'en' &&
    (key.length > 32 || key.includes(' ') || ['name', 'symbol', 'character'].includes(pos))
  )
    continue
  for (const sense of senses || []) {
    if (language !== 'en' && (sense.form_of || sense.tags?.includes('form-of'))) continue
    const meaning = sense.glosses?.at(-1)
    if (!meaning || meaning.length > 600) continue
    const definitions = entries.get(key) || []
    if (
      definitions.length === (language === 'en' ? 4 : 2) ||
      definitions.some((d) => d[1] === meaning)
    )
      continue
    definitions.push([pos, meaning])
    entries.set(key, definitions)
  }
}
assert(
  entries.size > (language === 'ar' ? 17000 : 20000) &&
    entries.has({ en: 'book', ar: 'كتاب', fr: 'livre' }[language])
)
const bytes = gzipSync(JSON.stringify([...entries].sort(([a], [b]) => (a < b ? -1 : 1))), {
  level: 9
})
mkdirSync('dictionaries', { recursive: true })
writeFileSync('dictionaries/' + language + '-v1.gz', bytes)
console.log(
  entries.size,
  bytes.length,
  createHash('sha256').update(bytes).digest('hex'),
  entries.get({ en: 'reading', ar: 'كتاب', fr: 'livre' }[language])
)
