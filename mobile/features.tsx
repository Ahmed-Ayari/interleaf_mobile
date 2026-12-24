import { useState, useEffect } from 'react'
import { Compass, ChevronRight, Clock3 } from 'lucide-react'
import type { Book } from './main'

function day(d = new Date()) {
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-')
}
function seconds(d: Date) {
  return Number(localStorage.getItem('seconds/' + day(d)) || 0)
}
export function useReadingTime(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    let last = Date.now(),
      activity = last
    const tick = () => {
      const now = Date.now()
      const elapsed = Math.min(now, activity + 180000) - last
      if (elapsed > 0 && now - last < 30000) {
        const date = new Date(last)
        localStorage.setItem('seconds/' + day(date), String(seconds(date) + elapsed / 1000))
      }
      last = now
    }
    const touch = () => {
      tick()
      activity = Date.now()
    }
    const visibility = () => {
      if (document.hidden) {
        tick()
        activity = 0
      } else touch()
    }
    const timer = setInterval(tick, 5000)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pointerdown', touch)
    window.addEventListener('interleaf-turn', touch)
    return () => {
      tick()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pointerdown', touch)
      window.removeEventListener('interleaf-turn', touch)
    }
  }, [enabled])
}

export function Activity() {
  const [goal, set] = useState(Number(localStorage.getItem('goal') || 15))
  const [more, expand] = useState(false)
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - 6 + i)
    return d
  })
  const today = seconds(week[6])
  return (
    <aside className="activity">
      <button onClick={() => expand(!more)} aria-expanded={more}>
        <Clock3 size={19} />
        <div>
          <strong>Today’s reading</strong>
          <span>
            {Math.floor(today / 60)} min {Math.floor(today % 60)} sec · {goal} min goal
          </span>
        </div>
        <div className="week">
          {week.map((d) => (
            <i key={day(d)} style={{ height: Math.min(34, 4 + (30 * seconds(d)) / (goal * 60)) }} />
          ))}
        </div>
        <ChevronRight size={18} />
      </button>
      {more && (
        <div className="activityMore">
          <h2>Last seven days</h2>
          <div className="days">
            {week.map((d) => (
              <div key={day(d)}>
                {d.toLocaleDateString(undefined, { weekday: 'short' })}
                <strong>{Math.floor(seconds(d) / 60)}m</strong>
              </div>
            ))}
          </div>
          <label>
            Daily goal
            <select
              value={goal}
              onChange={(e) => {
                set(Number(e.target.value))
                localStorage.setItem('goal', e.target.value)
              }}
            >
              {[5, 10, 15, 20, 30, 45, 60].map((n) => (
                <option key={n} value={n}>
                  {n} minutes
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </aside>
  )
}

type Result = { key: string; title: string; author_name?: string[]; first_publish_year?: number }
export function Discover({ books, show }: { books: Book[]; show: (id: string) => void }) {
  const [query, type] = useState(''),
    [hits, set] = useState<Result[]>([]),
    [message, status] = useState(''),
    [busy, wait] = useState(false)
  const unread = books.filter((b) => !b.cfi)
  return (
    <>
      <h2>Discover</h2>
      {unread.length > 0 && (
        <>
          <h3>Unread on your shelf</h3>
          {unread.slice(0, 4).map((b) => (
            <button key={b.id} className="entry" onClick={() => show(b.id)}>
              <Compass />
              <div>
                <strong>{b.title}</strong>
                <span>{b.author}</span>
              </div>
              <ChevronRight />
            </button>
          ))}
        </>
      )}
      <h3>Explore Open Library</h3>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (!query.trim() || busy) return
          wait(true)
          status('Searching…')
          set([])
          try {
            const r = await fetch(
              'https://openlibrary.org/search.json?limit=10&fields=key,title,author_name,first_publish_year&q=' +
                encodeURIComponent(query.trim()),
              { signal: AbortSignal.timeout(12000) }
            )
            if (!r.ok) throw Error()
            const { docs } = await r.json()
            set(docs)
            status(docs.length ? '' : 'No books found.')
          } catch {
            status('Catalogue unavailable. You can still read offline.')
          } finally {
            wait(false)
          }
        }}
      >
        <label>
          <input
            aria-label="Catalogue search"
            placeholder="Title or author"
            value={query}
            onChange={(e) => type(e.target.value)}
          />
          <button disabled={busy} className="add">
            Search
          </button>
        </label>
      </form>
      <span>Only your search goes to Open Library.</span>
      <p role="status">{message}</p>
      {hits.map((h) => (
        <div className="entry" key={h.key}>
          <strong>{h.title}</strong>
          <div>{[h.author_name?.join(', '), h.first_publish_year].filter(Boolean).join(' · ')}</div>
        </div>
      ))}
    </>
  )
}
