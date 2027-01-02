import { Brand } from './Brand'
import { Dictionaries } from './Dictionary'
import { deviceData } from './deviceData'
import { homeOptions } from './shelves'
import { useEffect, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  Bell,
  BookOpen,
  Check,
  ChevronRight,
  HardDrive,
  House,
  Monitor,
  Moon,
  Palette,
  Shield,
  Sun,
  Type,
  X
} from 'lucide-react'
import { Capacitor } from '@capacitor/core'
import { Sheet, ChoiceRow } from './organize'
import { UpdateControls, type useUpdates } from './updates'
import { LocalNotifications } from '@capacitor/local-notifications'
import { change, prefs, setFont, t, type Preferences } from './preferences'

const id = 9051
const native = Capacitor.isNativePlatform()
function Group({
  icon,
  title,
  children,
  expanded = false
}: {
  icon: ReactNode
  title: string
  children: ReactNode
  expanded?: boolean
}) {
  return (
    <details className="pref-group" open={expanded}>
      <summary>
        <span aria-hidden="true" style={{ display: 'contents' }}>
          {icon}
        </span>
        {title}
        <ChevronRight className="group-arrow" aria-hidden="true" />
      </summary>
      {children}
    </details>
  )
}
export function Toggle({
  label,
  value,
  update,
  disabled = false
}: {
  label: string
  value: boolean
  update: (checked: boolean) => void
  disabled?: boolean
}) {
  return (
    <label className="pref-line">
      {label}
      <input
        type="checkbox"
        role="switch"
        disabled={disabled}
        checked={value}
        onChange={(e) => update(e.target.checked)}
      />
    </label>
  )
}
function Reminders({ p }: { p: Preferences }) {
  const [busy, wait] = useState(false),
    [error, warn] = useState('')
  useEffect(() => {
    if (!native || !p.reminder) return
    void Promise.all([LocalNotifications.checkPermissions(), LocalNotifications.getPending()])
      .then(([perm, pending]) => {
        if (perm.display !== 'granted' || !pending.notifications.some((n) => n.id === id))
          change({ reminder: false })
      })
      .catch(() =>
        warn(t('Could not check notification status.', 'تعذّر التحقق من حالة التنبيهات.'))
      )
  }, [])
  async function previewReminder() {
    if (busy) return
    wait(true)
    warn('')
    try {
      const { display } = await LocalNotifications.requestPermissions()
      if (display !== 'granted') {
        warn(
          t(
            'Allow notifications in Android settings to use reminders.',
            'اسمح بالتنبيهات في إعدادات أندرويد.'
          )
        )
        return
      }
      await LocalNotifications.schedule({
        notifications: [
          {
            id: 9052,
            isExactNotification: false,
            title: 'Interleaf',
            body: t(
              'Reminder preview · Time for a few pages.',
              'معاينة التذكير · حان وقت قراءة بضع صفحات.'
            ),
            schedule: { at: new Date(Date.now() + 5000) }
          }
        ]
      })
      warn(
        t(
          'Preview scheduled. Your daily reminder is unchanged.',
          'تمت جدولة المعاينة دون تغيير التذكير اليومي.'
        )
      )
    } catch {
      warn(t('Could not schedule a preview.', 'تعذّر جدولة المعاينة.'))
    } finally {
      wait(false)
    }
  }
  async function schedule(enabled: boolean, time: string) {
    if (!time || busy) return
    if (!enabled && !p.reminder) {
      change({ time })
      return
    }
    wait(true)
    warn('')
    try {
      if (enabled) {
        const perm = await LocalNotifications.requestPermissions()
        if (perm.display !== 'granted') {
          change({ reminder: false })
          warn(
            t(
              'Allow notifications in Android settings to use reminders.',
              'اسمح بالتنبيهات في إعدادات أندرويد.'
            )
          )
          return
        }
        const [hour, minute] = time.split(':').map(Number)
        await LocalNotifications.schedule({
          notifications: [
            {
              id,
              title: 'Interleaf',
              body: t('Time for a few pages.', 'حان وقت قراءة بضع صفحات.'),
              isExactNotification: false,
              schedule: { on: { hour, minute, second: 0 } }
            }
          ]
        })
      } else await LocalNotifications.cancel({ notifications: [{ id }] })
      change({ time, reminder: enabled })
    } catch {
      warn(t('Could not update the reminder. Try again.', 'تعذّر تحديث التذكير. حاول مجددًا.'))
    } finally {
      wait(false)
    }
  }
  return (
    <Group icon={<Bell />} title={t('Reminders', 'التذكيرات')}>
      <Toggle
        label={t('Daily reading reminder', 'تذكير يومي بالقراءة')}
        value={p.reminder}
        disabled={!native || busy}
        update={(v) => void schedule(v, p.time)}
      />
      <label className="pref-line">
        {t('Local time', 'التوقيت المحلي')}
        <input
          type="time"
          value={p.time}
          disabled={!native || busy}
          onChange={(e) => void schedule(p.reminder, e.target.value)}
        />
      </label>
      {native && (
        <button className="pref-line" disabled={busy} onClick={previewReminder}>
          {t('Test notification', 'اختبار الإشعار')}
          <Bell size={18} />
        </button>
      )}
      <p role="status">
        {error ||
          (native
            ? t(
                'Android may delay delivery while saving battery.',
                'قد يؤخر أندرويد الإشعار لتوفير البطارية.'
              )
            : t(
                'Reminders are available in the Android app.',
                'التذكيرات متوفرة في تطبيق أندرويد.'
              ))}
      </p>
    </Group>
  )
}
export function Guide({ close }: { close: () => void }) {
  const [step, next] = useState(0)
  const tips = [
    [
      t('Your first book', 'كتابك الأول'),
      t(
        'Import a DRM-free EPUB or PDF, or add a book manually. Sync is optional.',
        'استورد كتاب EPUB أو PDF غير محمي أو أضف كتابًا يدويًا. المزامنة اختيارية.'
      )
    ],
    [
      t('Make the page yours', 'خصّص صفحتك'),
      t(
        'Swipe to turn a page. Tap the text for controls, then Aa to adjust the type and paper.',
        'اسحب لتقليب الصفحة. اضغط على النص ثم Aa لضبط الخط ولون الورق.'
      )
    ],
    [
      t('Keep a passage', 'احفظ مقطعًا'),
      t(
        'Select words to highlight them. Revisit them in Journal. Export a private backup from Library.',
        'حدّد كلمات لتظليلها وراجعها في اليوميات. احفظ نسخة احتياطية من المكتبة.'
      )
    ]
  ]
  return (
    <aside className="guide">
      <button className="dismiss" aria-label={t('Dismiss guide', 'إغلاق الدليل')} onClick={close}>
        <X size={18} />
      </button>
      <small>
        <Brand size={16} />
        {t('GET STARTED', 'ابدأ هنا')} · {step + 1} / 3
      </small>
      <h2>{tips[step][0]}</h2>
      <p>{tips[step][1]}</p>
      <div>
        {step > 0 && <button onClick={() => next(step - 1)}>{t('Back')}</button>}
        <button onClick={() => (step === 2 ? close() : next(step + 1))}>
          {step === 2 ? t('Done') : t('Next', 'التالي')}
          <ChevronRight size={16} />
        </button>
      </div>
    </aside>
  )
}
export function Settings({
  shelves,
  focusUpdates,
  updates,
  p,
  close,
  inspect,
  backup,
  sources,
  syncMessage,
  trash,
  sync,
  guide
}: {
  shelves: string[]
  updates: ReturnType<typeof useUpdates>
  focusUpdates: boolean
  p: Preferences
  close: () => void
  inspect: () => Promise<{ books: number; recovery: number; count: number }>
  sources: React.ReactNode
  syncMessage: string
  trash: () => void
  backup: () => void
  sync?: () => void
  guide: () => void
}) {
  const [usage, setUsage] = useState<Awaited<ReturnType<typeof inspect>>>()
  const [message, notify] = useState('')
  const [fontError, fail] = useState('')
  const [licenses, showLicenses] = useState('')
  useEffect(() => {
    if (focusUpdates) document.getElementById('app-version')?.closest('details')?.scrollIntoView()
    else window.scrollTo(0, 0)
    void inspect()
      .then(setUsage)
      .catch(() => notify(t('Storage details unavailable.', 'تعذّر عرض تفاصيل التخزين.')))
  }, [])
  const home = [
    ['featured', t('Continue reading', 'متابعة القراءة')],
    ['activity', t('Daily activity', 'النشاط اليومي')],
    ['shelf', t('Bookshelf', 'رف الكتب')]
  ] as const
  const mb = (bytes: number) =>
    new Intl.NumberFormat(p.language, { maximumFractionDigits: 1 }).format(bytes / 1048576) +
    ' ' +
    t('MB', 'م.ب')
  return (
    <main className="preferences">
      <header>
        <button aria-label={t('Back')} onClick={close}>
          <ArrowLeft aria-hidden="true" />
        </button>
        <h1>{t('Settings')}</h1>
      </header>
      <h2 className="settings-section">{t('Reading', 'القراءة')}</h2>
      <Group expanded icon={<Palette />} title={t('Appearance', 'المظهر')}>
        <div className="mode-picker">
          {(
            [
              ['Light', Sun],
              ['Dark', Moon],
              ['System', Monitor]
            ] as const
          ).map(([key, Icon]) => (
            <button
              key={key}
              aria-label={
                key === 'System'
                  ? t('System theme', 'اتباع مظهر النظام')
                  : key === 'Light'
                    ? t('Light theme', 'المظهر الفاتح')
                    : t('Dark theme', 'المظهر الداكن')
              }
              aria-pressed={p.theme === key}
              onClick={() => change({ theme: key })}
            >
              <Icon aria-hidden="true" size={18} />
              {t(key)}
            </button>
          ))}
        </div>
        <div className="pref-line">
          {t('Accent', 'لون التمييز')}
          <div className="swatches">
            {['Black', 'Clay', 'Indigo', 'Berry'].map((accent) => (
              <button
                key={accent}
                aria-label={t(accent) + ' · ' + t('Accent color', 'لون التمييز')}
                aria-pressed={p.accent === accent}
                data-color={accent}
                onClick={() => change({ accent })}
              >
                <i aria-hidden="true">{accent === p.accent && <Check size={17} />}</i>
              </button>
            ))}
          </div>
        </div>
        <ChoiceRow
          label={t('Language', 'اللغة')}
          value={p.language}
          options={[
            ['en', 'English'],
            ['ar', 'العربية']
          ]}
          choose={(language) => change({ language })}
        />
      </Group>
      <Group icon={<Type />} title={t('Reader font', 'خط القراءة')}>
        <label className="pref-line">
          {t('Import font', 'استيراد خط')}
          <input
            className="font-file"
            type="file"
            accept=".ttf,.otf,.woff,.woff2"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              try {
                await setFont(file)
                fail('')
              } catch {
                fail(t('Choose a valid font up to 8 MB.', 'اختر ملف خط صالحًا لا يزيد عن ٨ م.ب.'))
              }
            }}
          />
          <span>{t('Choose file', 'اختيار ملف')}</span>
        </label>
        {p.font && (
          <button
            className="pref-line"
            onClick={() =>
              void setFont().catch(() => fail(t('Could not remove font.', 'تعذّر حذف الخط.')))
            }
          >
            <bdi>{p.font}</bdi>
            {t('Remove', 'إزالة')}
          </button>
        )}
        <p role={fontError ? 'alert' : undefined}>
          {fontError ||
            t(
              'TTF, OTF, WOFF or WOFF2. Importing replaces your custom font and selects it in the reader.',
              'استيراد خط جديد يستبدل الخط المخصص ويفعّله في القارئ.'
            )}
        </p>
      </Group>
      <Group icon={<BookOpen />} title={t('Dictionaries', 'القواميس')}>
        <Dictionaries />
      </Group>
      <h2 className="settings-section">{t('Library', 'المكتبة')}</h2>
      <Group icon={<House />} title={t('Home screen', 'الشاشة الرئيسية')}>
        {home.map(([key, label]) => (
          <Toggle key={key} label={label} value={p[key]} update={(v) => change({ [key]: v })} />
        ))}
        {p.shelf && (
          <ChoiceRow
            label={t('Home collection', 'مجموعة الرئيسية')}
            value={p.homeCollection}
            options={[
              ...homeOptions.map((key): [string, string] => [
                key,
                key === 'All' ? t('Recent') : t(key)
              ]),
              ...shelves.map((name): [string, string] => ['shelf:' + name, name])
            ]}
            choose={(homeCollection) => change({ homeCollection })}
          />
        )}
        <button className="pref-line" onClick={guide}>
          {t('Show getting started guide', 'عرض دليل البداية')}
          <ChevronRight />
        </button>
      </Group>
      {sources && (
        <Group icon={<BookOpen />} title={t('Book sources', 'مصادر الكتب')}>
          {sources}
        </Group>
      )}
      <h2 className="settings-section">{t('Data', 'البيانات')}</h2>
      {sync && (
        <button className="pref-line sync-entry" onClick={sync}>
          <HardDrive /> {t('Google Drive sync', 'مزامنة Google Drive')}{' '}
          <span aria-hidden="true">›</span>
        </button>
      )}
      {sync && syncMessage && (
        <p className="sync-feedback" role="status">
          {syncMessage}
        </p>
      )}
      <button className="pref-line sync-entry" onClick={backup}>
        <HardDrive />
        {t('Backup and restore', 'النسخ والاستعادة')}
        <ChevronRight />
      </button>
      <button className="pref-line sync-entry" onClick={trash}>
        <HardDrive />
        {t('Trash', 'المهملات')}
        <ChevronRight />
      </button>
      <Group icon={<HardDrive />} title={t('Storage', 'التخزين')}>
        {usage && (
          <>
            <div className="pref-line">
              {t('Imported books', 'الكتب المستوردة')} ({usage.count})<bdi>{mb(usage.books)}</bdi>
            </div>
            <div className="pref-line">
              {t('Recovery copy', 'نسخة الاستعادة')}
              <bdi>{mb(usage.recovery)}</bdi>
            </div>
          </>
        )}
        <button
          className="pref-line"
          onClick={async () => {
            if (
              !confirm(
                t(
                  'Clear reading time history? Books, notes and progress will stay.',
                  'مسح سجل وقت القراءة؟ ستبقى الكتب والملاحظات ومواضع القراءة.'
                )
              )
            )
              return
            deviceData
              .keys()
              .filter((key) => key.startsWith('seconds/') || key.startsWith('session/'))
              .forEach((key) => deviceData.removeItem(key))
            notify(t('Reading history cleared.', 'تم مسح سجل وقت القراءة.'))
          }}
        >
          {t('Clear reading time history', 'مسح سجل وقت القراءة')}
        </button>
        <p role="status">
          {message ||
            t(
              'Manage books from Library → Edit book. Removing the app also removes its local recovery copy.',
              'يمكنك إدارة الكتب من المكتبة عبر تعديل الكتاب. حذف التطبيق يزيل أيضًا نسخة الاستعادة المحلية.'
            )}
        </p>
      </Group>
      <h2 className="settings-section">{t('General', 'عام')}</h2>
      <Reminders p={p} />{' '}
      <Group icon={<Shield />} title={t('Privacy', 'الخصوصية')}>
        <Toggle
          label={t('Track reading time', 'تسجيل مدة القراءة')}
          value={p.tracking}
          update={(v) => change({ tracking: v })}
        />
        <Toggle
          label={t('Online lookups', 'البحث عبر الإنترنت')}
          value={p.online}
          update={(v) => change({ online: v })}
        />
        {p.online && (
          <>
            <Toggle
              label={t('Book suggestions', 'اقتراحات الكتب')}
              value={p.recommendations}
              update={(recommendations) => change({ recommendations })}
            />
            <p>
              {t(
                'Suggestions send one subject or author to Open Library. Ratings and reading history stay on this device for ranking.',
                'ترسل الاقتراحات موضوعًا أو مؤلفًا إلى Open Library. يتم ترتيب النتائج محليًا حسب تقييماتك وسجل القراءة.'
              )}
            </p>
          </>
        )}
        <p>
          {t(
            'Open Library receives searches and ISBNs. Covers load from Open Library and Internet Archive. Define works offline after downloading the dictionary from GitHub. Only an explicit Wiktionary search sends the word online.',
            'تستقبل المكتبة المفتوحة البحث والرقم الدولي. تأتي الأغلفة من المكتبة المفتوحة وأرشيف الإنترنت . يعمل القاموس محليًا بعد تنزيله من GitHub. لا تُرسل الكلمة إلا عند اختيار البحث في ويكاموس.'
          )}
        </p>
      </Group>
      {native && (
        <Group
          expanded={focusUpdates}
          icon={<HardDrive />}
          title={t('App updates', 'تحديثات التطبيق')}
        >
          <UpdateControls updates={updates} auto={p.updates} />
        </Group>
      )}
      <button
        className="pref-line"
        onClick={async () => {
          try {
            const file = await fetch('/third-party.txt')
            if (!file.ok) throw Error()
            showLicenses(await file.text())
          } catch {
            notify(t('Notices unavailable.', 'الإشعارات غير متاحة.'))
          }
        }}
      >
        {t('Open source licenses', 'تراخيص المصادر المفتوحة')}
        <ChevronRight />
      </button>
      {licenses && (
        <Sheet
          title={t('Open source licenses', 'تراخيص المصادر المفتوحة')}
          close={() => showLicenses('')}
        >
          <pre
            dir="ltr"
            style={{
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere',
              fontSize: 13,
              textAlign: 'left'
            }}
          >
            {licenses}
          </pre>
        </Sheet>
      )}
      <div className="prefs-end">
        <BookOpen size={18} /> Interleaf · Android
      </div>
    </main>
  )
}
