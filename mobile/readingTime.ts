import { useEffect } from 'react'
export function day(d = new Date()) {
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-')
}
export function seconds(d: Date) {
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
