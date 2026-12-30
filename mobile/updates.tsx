import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { useEffect, useRef, useState } from 'react'
import { change, t } from './preferences'

type Status = {
  state: 'idle' | 'debug' | 'ready' | 'permission' | 'none' | 'current' | 'failed'
  version?: string
  current?: string
  automatic?: boolean
  error?: string
}
type Progress = {
  state: 'checking' | 'fallback' | 'downloading' | 'verifying'
  received: number
  size: number
  progress: number
  attempt: number
}
const plugin = registerPlugin<{
  status(options: { check: boolean; manual: boolean }): Promise<Status>
  configure(options: { idle: boolean; auto: boolean }): Promise<void>
  cancel(): Promise<void>
  install(): Promise<void>
  addListener(
    event: 'updateProgress',
    listener: (progress: Progress) => void
  ): Promise<PluginListenerHandle>
}>('AppUpdates')

export function useUpdates(auto: boolean, idle: boolean) {
  const [status, set] = useState<Status>({ state: 'idle' })
  const [busy, wait] = useState(false)
  const [progress, setProgress] = useState<Progress>()
  const checking = useRef(false)
  async function check(manual = false) {
    if (!Capacitor.isNativePlatform() || checking.current) return
    checking.current = true
    wait(true)
    setProgress(undefined)
    try {
      const next = await plugin.status({ check: auto || manual, manual })
      set((old) => (next.state === 'idle' && old.state === 'failed' ? old : next))
    } catch {
      set((old) => ({ state: 'failed', current: old.current, error: 'connection' }))
    } finally {
      checking.current = false
      wait(false)
      setProgress(undefined)
    }
  }
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const listener = plugin.addListener('updateProgress', setProgress)
    return () => {
      void listener.then((handle) => handle.remove()).catch(() => {})
    }
  }, [])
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
    progress,
    check,
    cancel: () =>
      plugin.cancel().catch(() => set((old) => ({ ...old, state: 'failed', error: 'connection' }))),
    install: () =>
      plugin.install().catch((error: unknown) =>
        set((old) => ({
          state: 'failed',
          current: old.current,
          error: error instanceof Error && error.message === 'signature' ? 'signature' : 'installer'
        }))
      )
  }
}

export function UpdateControls({
  updates,
  auto
}: {
  updates: ReturnType<typeof useUpdates>
  auto: boolean
}) {
  const { status: s, busy, progress, check, install } = updates
  const errors: Record<string, string> = {
    cancelled: t('Download cancelled.', 'أُلغي التنزيل.'),
    interrupted: t(
      'Download interrupted. Retry to download the complete file.',
      'انقطع التنزيل. أعد المحاولة لتحميل الملف كاملًا.'
    ),
    timeout: t('The update server timed out. Try again.', 'انتهت مهلة خادم التحديث. حاول مجددًا.'),
    connection: t('Could not connect to the update server.', 'تعذر الاتصال بخادم التحديث.'),
    rateLimited: t(
      'The update server is limiting requests. Try again later.',
      'خادم التحديث يحدّ من الطلبات. حاول لاحقًا.'
    ),
    server: t('The update service is temporarily unavailable.', 'خدمة التحديث غير متاحة مؤقتًا.'),
    fileUnavailable: t('The release file could not be found.', 'تعذر العثور على ملف الإصدار.'),
    invalidResponse: t('The release information is invalid.', 'معلومات الإصدار غير صالحة.'),
    checksum: t(
      'The downloaded file failed its integrity check. Try again.',
      'فشل التحقق من سلامة الملف. حاول مجددًا.'
    ),
    signature: t(
      'The update signature or version could not be verified.',
      'تعذر التحقق من توقيع التحديث أو إصداره.'
    ),
    storage: t(
      'Could not store the update. Check available storage.',
      'تعذر حفظ التحديث. تحقق من مساحة التخزين.'
    ),
    installer: t('Android could not open the installer.', 'تعذر على أندرويد فتح المثبّت.')
  }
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
    failed: errors[s.error || 'connection'] || errors.connection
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
              'Checks daily on unmetered networks. Verified updates install when you leave Home if Android allows it.',
              'يفحص التطبيق GitHub يوميًا على الشبكات غير المحدودة ويثبّت التحديثات الموثوقة عند مغادرة الرئيسية إذا سمح أندرويد.'
            )}
          </p>
          <button
            className="pref-line"
            disabled={busy}
            onClick={() => (s.version ? install() : check(true))}
          >
            {busy
              ? progress?.state === 'downloading'
                ? t('Downloading…', 'جارٍ التنزيل…')
                : progress?.state === 'verifying'
                  ? t('Verifying…', 'جارٍ التحقق…')
                  : t('Checking…', 'جارٍ الفحص…')
              : s.state === 'permission'
                ? t('Review permission', 'مراجعة الإذن')
                : s.version
                  ? t('Install update', 'تثبيت التحديث') + ' ' + s.version
                  : s.state === 'failed'
                    ? t('Retry update', 'إعادة محاولة التحديث')
                    : t('Check for updates', 'البحث عن تحديثات')}
          </button>
        </>
      )}
      {busy ? (
        <div className="update-progress" role="status">
          <p>
            {progress?.state === 'downloading'
              ? t('Downloading update', 'جارٍ تنزيل التحديث') + ' · ' + progress.progress + '%'
              : progress?.state === 'verifying'
                ? t('Verifying download…', 'جارٍ التحقق من التنزيل…')
                : progress?.state === 'fallback'
                  ? t('Checking backup update service…', 'جارٍ فحص خدمة التحديث الاحتياطية…')
                  : t('Checking for updates…', 'جارٍ البحث عن تحديثات…')}
            {(progress?.attempt || 0) > 1 &&
              ' · ' + t('Retry', 'إعادة المحاولة') + ' ' + progress?.attempt}
          </p>
          {progress?.state === 'downloading' && (
            <>
              <bdi>
                {(progress.received / 1048576).toFixed(1)} / {(progress.size / 1048576).toFixed(1)}{' '}
                {t('MB', 'م.ب')}
              </bdi>
              <progress
                aria-label={t('Download progress', 'تقدم التنزيل')}
                max={100}
                value={progress.progress}
              />
              <button className="pref-line" onClick={updates.cancel}>
                {t('Cancel download', 'إلغاء التنزيل')}
              </button>
            </>
          )}
        </div>
      ) : (
        <p role="status">{s.state !== 'idle' && messages[s.state]}</p>
      )}
    </>
  )
}
