import { Capacitor, registerPlugin } from '@capacitor/core'
import { useEffect, useState } from 'react'
import { change, t } from './preferences'

type Status = {
  state: 'idle' | 'debug' | 'ready' | 'permission' | 'none' | 'current' | 'failed'
  version?: string
  current?: string
  automatic?: boolean
}
const plugin = registerPlugin<{
  status(options: { check: boolean; manual: boolean }): Promise<Status>
  configure(options: { idle: boolean; auto: boolean }): Promise<void>
  install(): Promise<void>
}>('AppUpdates')

export function useUpdates(auto: boolean, idle: boolean) {
  const [status, set] = useState<Status>({ state: 'idle' })
  const [busy, wait] = useState(false)
  async function check(manual = false) {
    if (!Capacitor.isNativePlatform()) return
    wait(true)
    try {
      set(await plugin.status({ check: auto || manual, manual }))
    } catch {
      set({ state: 'failed' })
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    void plugin.configure({ auto, idle }).catch(() => {})
  }, [auto, idle])
  useEffect(() => {
    const resume = () => {
      if (!document.hidden) void check()
    }
    resume()
    document.addEventListener('visibilitychange', resume)
    return () => document.removeEventListener('visibilitychange', resume)
  }, [auto])
  return {
    status,
    busy,
    check,
    install: () => plugin.install().catch(() => set({ state: 'failed' }))
  }
}

export function UpdateControls({
  updates,
  auto
}: {
  updates: ReturnType<typeof useUpdates>
  auto: boolean
}) {
  const { status: s, busy, check, install } = updates
  const messages = {
    idle: t('Checks on unmetered networks once a day.', 'فحص يومي على شبكات غير محدودة.'),
    none: t('No stable Android release is published yet.', 'لم يُنشر إصدار مستقر بعد.'),
    debug: t(
      'Debug build. Automatic updates require a signed release.',
      'نسخة تجريبية للمطورين. تتطلب التحديثات إصدارًا موقّعًا.'
    ),
    ready:
      auto && s.automatic
        ? t(
            'Ready. Leave the app from Home to apply, or install now.',
            'جاهز. غادر التطبيق من الرئيسية للتحديث أو ثبّت الآن.'
          )
        : t('Ready to install.', 'جاهز للتثبيت.'),
    permission: t(
      'Android needs permission to install this update.',
      'يتطلب تثبيت التحديث إذنًا من أندرويد.'
    ),
    current: t('Up to date.', 'لديك أحدث إصدار.'),
    failed: t(
      'Update unavailable. Check your connection and try again.',
      'التحديث غير متاح. تحقّق من الاتصال وحاول مجددًا.'
    )
  }
  return (
    <>
      <div id="app-version" className="pref-line">
        Interleaf <bdi>{s.current}</bdi>
      </div>
      {s.state !== 'debug' && (
        <>
          <label className="pref-line">
            {t('Automatic updates', 'التحديثات التلقائية')}
            <input
              type="checkbox"
              role="switch"
              checked={auto}
              onChange={(e) => change({ updates: e.target.checked })}
            />
          </label>
          <p>
            {t(
              'Checks GitHub daily on unmetered networks. Verified updates install when you leave Home if Android allows it.',
              'يفحص التطبيق GitHub يوميًا على الشبكات غير المحدودة ويثبّت التحديثات الموثوقة عند مغادرة الرئيسية إذا سمح أندرويد.'
            )}
          </p>
          <button
            className="pref-line"
            disabled={busy}
            onClick={() => (s.version ? install() : check(true))}
          >
            {busy
              ? t('Checking…', 'جارٍ الفحص…')
              : s.state === 'permission'
                ? t('Review permission', 'مراجعة الإذن')
                : s.version
                  ? t('Install update', 'تثبيت التحديث') + ' ' + s.version
                  : t('Check for updates', 'البحث عن تحديثات')}
          </button>
        </>
      )}
      <p role="status">{s.state !== 'idle' && messages[s.state]}</p>
    </>
  )
}
