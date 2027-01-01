import { deviceData } from './deviceData'
import { useEffect } from 'react'
export function day(d = new Date()) {
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-')
}
export function seconds(d: Date) {
  return Number(deviceData.getItem('seconds/' + day(d)) || 0)
}
export function sessions(book: string) {
  return deviceData
    .keys()
    .filter((k) => k.startsWith('session/' + book + '/'))
    .map((key) => ({
      started: Number(key.split('/')[2]),
      elapsed: Number(deviceData.getItem(key))
    }))
}
export function useReadingTime(enabled: boolean, book: string) {
  useEffect(() => {
    if (!enabled) return
    let last = Date.now(),
      activity = last
    let session = '',
      full = false
    const tick = () => {
      if (full) return
      const now = Date.now()
      const elapsed = Math.min(now, activity + 180000) - last
      if (elapsed > 0 && now - last < 30000) {
        const date = new Date(last)
        if (!session) session = 'session/' + book + '/' + last + '/' + crypto.randomUUID()
        const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1)
        const first = Math.min(elapsed, midnight.getTime() - last)
        try {
          deviceData.setItem('seconds/' + day(date), String(seconds(date) + first / 1000))
          if (first < elapsed)
            deviceData.setItem(
              'seconds/' + day(midnight),
              String(seconds(midnight) + (elapsed - first) / 1000)
            )
          deviceData.setItem(session, String(Number(deviceData.getItem(session)) + elapsed / 1000))
        } catch {
          full = true
          clearInterval(timer)
          window.dispatchEvent(new Event('interleaf-history-full'))
        }
      }
      last = now
    }
    const touch = () => {
      if (document.hidden) return
      tick()
      if (Date.now() - activity >= 180000) session = ''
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
  }, [enabled, book])
}
