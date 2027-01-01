type Changes = Record<string, string | null>
export type Store = {
  readSettings(): Promise<{ values: Record<string, string> }>
  updateSettings(arg: { changes: Changes }): Promise<void>
}

let cache: Map<string, string> | undefined
let store: Store | undefined
let pending: Changes = {}
let scheduled = false
let warned = false

// Persist the timer and its session in one transaction, including on reader exit.
function queue(key: string, value: string | null) {
  pending[key] = value
  if (scheduled) return
  scheduled = true
  queueMicrotask(() => {
    const changes = pending
    pending = {}
    scheduled = false
    store!.updateSettings({ changes }).catch(() => {
      if (!warned)
        alert(
          document.documentElement.lang === 'ar'
            ? 'تعذر حفظ الإعدادات أو سجل القراءة.'
            : 'Could not save settings or reading history.'
        )
      warned = true
    })
  })
}

export const deviceData = {
  async initialize(native: Store) {
    const { values } = await native.readSettings()
    if (!values.initialized) {
      const legacy = Object.keys(localStorage).filter((k) =>
        /^(seconds\/|session\/|annualHours\/|annualBooks\/|hidden\/|(?:interleaf\.preferences\.v1|interleaf-shelves|dismissed-works|goal|awake|locked|paper|night|size|family|leading|margin|pageLayout|readerFlow|turnSpeed)$)/.test(
          k
        )
      )
      for (const k of legacy) values[k] = localStorage.getItem(k)!
      values.initialized = '1'
      await native.updateSettings({ changes: values })
    }
    cache = new Map(Object.entries(values))
    store = native
    // Clear only migrated history so clearing it in Settings leaves no legacy copy.
    for (const key of Object.keys(localStorage))
      if ((key.startsWith('seconds/') || key.startsWith('session/')) && cache.has(key))
        localStorage.removeItem(key)
  },
  keys() {
    return cache ? [...cache.keys()] : Object.keys(localStorage)
  },
  getItem(key: string) {
    return cache ? (cache.get(key) ?? null) : localStorage.getItem(key)
  },
  setItem(key: string, value: string) {
    if (!cache) return localStorage.setItem(key, value)
    cache.set(key, value)
    queue(key, value)
  },
  removeItem(key: string) {
    if (!cache) return localStorage.removeItem(key)
    cache.delete(key)
    queue(key, null)
  }
}
