import { deviceData } from './deviceData'
export const speeds = { Paper: 460, Swift: 270, Instant: 0 }
export type Speed = keyof typeof speeds
export function preferredSpeed(): Speed {
  const key = deviceData.getItem('turnSpeed')
  return key === 'Swift' || key === 'Instant' ? key : 'Paper'
}

type Turn = (from: number, to: number, render: (offset: number) => void) => Promise<void>
export type Paginator = HTMLElement & {
  interleafTurn?: Turn
  interleafChapter?: (direction: number, load: () => Promise<void>) => Promise<void>
}

// Foliate owns pagination, RTL, dragging, and selection. Animate only its
// final scroll offset. A partial swipe has less distance left to travel.
export function connectTurns(renderer: Paginator, host: HTMLElement) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const edge = document.createElement('div')
  edge.className = 'paper-edge'
  edge.ariaHidden = 'true'
  host.append(edge)
  let finish: (() => void) | undefined
  let chapter: ViewTransition | undefined
  if (typeof document.startViewTransition === 'function') {
    renderer.interleafChapter = async (direction, load) => {
      if (!renderer.hasAttribute('animated') || document.hidden) return load()
      const root = document.documentElement
      const speed = preferredSpeed()
      root.style.setProperty('--turn-time', speeds[speed] + 'ms')
      root.dataset.leaf = direction > 0 ? 'forward' : 'back'
      root.dataset.turn = speed
      const transition = document.startViewTransition(async () => {
        if (host.isConnected) await load()
      })
      chapter = transition
      // Skipping a transition is normal on resize or when the reader closes.
      transition.ready.catch(() => {})
      try {
        await transition.finished
      } finally {
        if (chapter === transition) {
          chapter = undefined
          delete root.dataset.leaf
          delete root.dataset.turn
          root.style.removeProperty('--turn-time')
        }
      }
    }
  }
  function configure() {
    chapter?.skipTransition()
    finish?.()
    renderer.toggleAttribute(
      'animated',
      renderer.getAttribute('flow') !== 'scrolled' &&
        !reduced.matches &&
        preferredSpeed() !== 'Instant'
    )
  }
  function visibility() {
    if (document.hidden) {
      chapter?.skipTransition()
      finish?.()
    }
  }
  renderer.interleafTurn = (from, to, render) =>
    new Promise((resolve) => {
      finish?.()
      const width = host.clientWidth
      const speed = preferredSpeed()
      const distance = Math.abs(to - from)
      if (!width || distance < 2 || reduced.matches || document.hidden || !speeds[speed]) {
        render(to)
        resolve()
        return
      }
      const duration = speeds[speed] * Math.sqrt(Math.min(1, distance / width))
      const direction = Math.sign(to - from)
      const start = performance.now()
      let frame = 0
      finish = () => {
        cancelAnimationFrame(frame)
        edge.style.opacity = '0'
        finish = undefined
        render(to)
        resolve()
      }
      function step(now: number) {
        const t = Math.max(0, (now - start) / duration)
        if (t >= 1) {
          finish?.()
          return
        }
        const p = 1 - (1 - t) ** 2 * (1 + 0.8 * t)
        render(from + (to - from) * p)
        if (speed === 'Paper') {
          const remaining = (1 - p) * distance
          const x = direction > 0 ? remaining : width - remaining
          edge.style.transform = 'translate3d(' + x + 'px,0,0) scaleX(' + direction + ')'
          edge.style.opacity = String(Math.sin(Math.PI * t) * Math.min(1, distance / 100))
        }
        frame = requestAnimationFrame(step)
      }
      frame = requestAnimationFrame(step)
    })
  configure()
  reduced.addEventListener('change', configure)
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('interleaf-speed', configure)
  return () => {
    finish?.()
    chapter?.skipTransition()
    edge.remove()
    reduced.removeEventListener('change', configure)
    document.removeEventListener('visibilitychange', visibility)
    window.removeEventListener('interleaf-speed', configure)
  }
}
