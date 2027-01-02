import { deviceData } from './deviceData'
import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Sheet } from './organize'
import { t, prefs } from './preferences'
import { deliver } from './transfer'
import type { Book } from './main'
import { sessions, seconds } from './readingTime'

const duration = (s: number) =>
  s < 60
    ? Math.floor(s) + ' ' + t('sec', 'ث')
    : (s >= 3600 ? Math.floor(s / 3600) + ' ' + t('h', 'س') + ' ' : '') +
      Math.floor((s % 3600) / 60) +
      ' ' +
      t('min', 'د')
export function BookStats({ book }: { book: Book }) {
  const [limit, expand] = useState(5)
  const logs = sessions(book.id)
  if (!logs.length && !book.finishedAt) return null
  const time = logs.reduce((sum, x) => sum + x.elapsed, 0)
  const fraction = book.fraction || 0
  const date = (stamp: number) => new Date(stamp).toLocaleDateString(prefs().language)
  return (
    <details className="book-stats">
      <summary>{t('Reading statistics', 'إحصاءات القراءة')}</summary>
      {!!logs.length && (
        <>
          <div className="stat-pairs">
            <div>
              <strong>{duration(time)}</strong>
              {t('Reading time', 'وقت القراءة')}
            </div>
            <div>
              <strong>{logs.length}</strong>
              {t('Sessions', 'الجلسات')}
            </div>
            <div>
              <strong>{duration(time / logs.length)}</strong>
              {t('Average session', 'متوسط الجلسة')}
            </div>
            {book.status !== 'Finished' && fraction > 0.01 && fraction < 1 && time >= 60 ? (
              <div>
                <strong>{duration((time * (1 - fraction)) / fraction)}</strong>
                {t('Estimated time left', 'الوقت المتبقي التقريبي')}
              </div>
            ) : (
              <div>
                <strong>{date(logs.reduce((n, l) => Math.min(n, l.started), Infinity))}</strong>
                {t('First tracked', 'أول قراءة مسجلة')}
              </div>
            )}
          </div>
          <details>
            <summary>{t('Session history', 'سجل الجلسات')}</summary>
            {[...logs]
              .sort((a, b) => b.started - a.started)
              .slice(0, limit)
              .map((l, i) => (
                <p key={i}>
                  {new Date(l.started).toLocaleString(prefs().language)} · {duration(l.elapsed)}
                </p>
              ))}
            {logs.length > limit && (
              <button className="collect" onClick={() => expand(logs.length)}>
                {t('View all', 'عرض الكل')}
              </button>
            )}
          </details>
        </>
      )}
      {book.finishedAt && (
        <p>
          {t('Finished')} · {date(book.finishedAt)}
        </p>
      )}
    </details>
  )
}

const daysText = (n: number) => n + ' ' + (n === 1 ? t('day', 'يوم') : t('days', 'أيام'))
const offset = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
export function Report({ close, goal, books }: { close: () => void; goal: number; books: Book[] }) {
  const [period, periodTo] = useState('Month')
  const today = new Date(),
    lang = prefs().language
  const [date, pick] = useState(today),
    [notice, notify] = useState(''),
    [, refresh] = useState(0)
  const year = date.getFullYear(),
    month = date.getMonth()
  const key = 'annualHours/' + year
  const target = Number(deviceData.getItem(key) || 50)
  const first = new Date(year, month, 1)
  const days = Array.from(
    { length: new Date(year, month + 1, 0).getDate() },
    (_, i) => new Date(year, month, i + 1)
  )
  const totals = Array.from({ length: 12 }, (_, m) => {
    let time = 0,
      active = 0
    for (let d = 1; d <= new Date(year, m + 1, 0).getDate(); d++) {
      const elapsed = seconds(new Date(year, m, d))
      time += elapsed
      if (elapsed > 0) active++
    }
    return { time, active }
  })
  const annual = totals.reduce((sum, m) => sum + m.time, 0)
  const weekly = period === 'Week',
    yearly = period === 'Year'
  const start = weekly
    ? offset(date, -((date.getDay() + 6) % 7))
    : yearly
      ? new Date(year, 0, 1)
      : first
  const shift = (delta: number) =>
    weekly
      ? offset(start, 7 * delta)
      : yearly
        ? new Date(year + delta, 0, 1)
        : new Date(year, month + delta, 1)
  const end = shift(1),
    previous = shift(-1)
  const label = (d: Date) => d.toLocaleDateString(lang, { month: 'short', day: 'numeric' })
  const title = weekly
    ? label(start) + ' – ' + label(offset(end, -1)) + ' · ' + offset(end, -1).getFullYear()
    : yearly
      ? String(year)
      : first.toLocaleDateString(lang, { month: 'long', year: 'numeric' })
  const values: number[] = []
  let best = 0,
    run = 0,
    total = 0,
    active = 0,
    prior = 0
  for (let d = start; d < end && d <= today; d = offset(d, 1)) {
    const value = seconds(d)
    values.push(value)
    total += value
    if (value > 0) {
      active++
      run++
      best = Math.max(best, run)
    } else run = 0
  }
  for (
    let d = previous, i = 0;
    d < start && (end <= today || i < values.length);
    d = offset(d, 1), i++
  )
    prior += seconds(d)
  let streak = 0
  for (let d = offset(today, seconds(today) ? 0 : -1); seconds(d) > 0; d = offset(d, -1)) streak++
  const finished = (from: Date, to: Date) =>
    books.filter(
      (b) => b.status === 'Finished' && b.finishedAt && b.finishedAt >= +from && b.finishedAt < +to
    ).length
  const booksGoal = 'annualBooks/' + year
  const bookTarget = Number(deviceData.getItem(booksGoal) || 0)
  const chart = yearly
    ? totals.map((m) => m.time)
    : Array.from({ length: 7 }, (_, i) => values[i] || 0)
  const peak = Math.max(...chart)
  const barLabel = (i: number) =>
    yearly
      ? new Date(year, i, 1).toLocaleDateString(lang, { month: 'short' })
      : offset(start, i).toLocaleDateString(lang, { weekday: 'short' })
  const previousLabel = weekly
    ? t('Previous week', 'الأسبوع السابق')
    : yearly
      ? t('Previous year', 'السنة السابقة')
      : t('Previous month', 'الشهر السابق')
  const nextLabel = weekly
    ? t('Next week', 'الأسبوع التالي')
    : yearly
      ? t('Next year', 'السنة التالية')
      : t('Next month', 'الشهر التالي')
  async function download() {
    const rows = [
      'month,reading_seconds,active_days',
      ...totals.map((m, i) =>
        [year + '-' + String(i + 1).padStart(2, '0'), Math.round(m.time), m.active].join(',')
      )
    ]
    try {
      await deliver(
        'interleaf-' + year + '.csv',
        new Blob([rows.join('\r\n')], { type: 'text/csv' })
      )
      notify('')
    } catch {
      notify(t('Export did not finish.', 'لم يكتمل التصدير.'))
    }
  }
  return (
    <Sheet title={t('Reading report', 'تقرير القراءة')} close={close}>
      {!prefs().tracking && (
        <p>
          {t('Reading time tracking is off in Settings.', 'تتبع وقت القراءة معطّل في الإعدادات.')}
        </p>
      )}
      <div className="report-page">
        <div className="period-tabs">
          {[
            ['Week', t('Week', 'أسبوع')],
            ['Month', t('Month', 'شهر')],
            ['Year', t('Year', 'سنة')]
          ].map(([key, text]) => (
            <button key={key} aria-pressed={key === period} onClick={() => periodTo(key)}>
              {text}
            </button>
          ))}
        </div>
        <div className="month-nav">
          <button aria-label={previousLabel} onClick={() => pick(previous)}>
            <ChevronLeft />
          </button>
          <strong>{title}</strong>
          <button disabled={end > today} aria-label={nextLabel} onClick={() => pick(end)}>
            <ChevronRight />
          </button>
        </div>
        <div className="stat-total">
          <strong>{duration(total)}</strong>
          {t('Total reading time', 'إجمالي وقت القراءة')}
        </div>
        <div className="stat-pairs">
          <div>
            <strong>{active}</strong>
            {t('Active days', 'أيام القراءة')}
          </div>
          <div>
            <strong>{duration(total / values.length)}</strong>
            {t('Daily average', 'المتوسط اليومي')}
          </div>
        </div>
        <h3>{t('Reading activity', 'نشاط القراءة')}</h3>
        {weekly || yearly ? (
          <div className="reading-bars">
            {chart.map((value, i) => (
              <div key={i}>
                <small>{barLabel(i)}</small>
                <progress value={value} max={peak || 1} />
                <span>{duration(value)}</span>
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className="calendar">
              {days.slice(0, 7).map((_, i) => (
                <small key={i}>
                  {new Date(2024, 0, 1 + i).toLocaleDateString(lang, { weekday: 'narrow' })}
                </small>
              ))}
              {days.map((d, i) => (
                <button
                  key={i}
                  style={i === 0 ? { gridColumnStart: ((first.getDay() + 6) % 7) + 1 } : undefined}
                  disabled={d > today}
                  aria-pressed={date.getDate() === i + 1}
                  aria-label={d.toLocaleDateString(lang) + ' · ' + duration(seconds(d))}
                  data-level={seconds(d) >= goal * 60 ? 'goal' : seconds(d) > 0 ? 'read' : 'none'}
                  onClick={() => pick(d)}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <p>
              {date.toLocaleDateString(lang, { day: 'numeric', month: 'long' })} ·{' '}
              {duration(seconds(date))}
            </p>
            <p>
              {t(
                'Filled days meet your current daily goal.',
                'الأيام الملوّنة بالكامل تحقق هدفك اليومي الحالي.'
              )}
            </p>
          </>
        )}
        <div className="stat-pairs">
          <div>
            <strong>{finished(start, end)}</strong>
            {t('Books finished', 'كتب مكتملة')}
          </div>
          <div>
            <strong>{daysText(streak)}</strong>
            {t('Current streak', 'السلسلة الحالية')}
          </div>
        </div>
        <details>
          <summary>{t('More statistics', 'إحصاءات إضافية')}</summary>
          <p>
            {previousLabel} · {duration(prior)}{' '}
            {end > today ? t('(same period)', '(نفس المدة)') : ''}
          </p>
          {weekly && (
            <p>
              {t('Consistency', 'الانتظام')} · {Math.round((100 * active) / values.length)}%
            </p>
          )}
          {yearly && peak > 0 && (
            <p>
              {t('Top month', 'أفضل شهر')} · {barLabel(chart.indexOf(peak))}
            </p>
          )}
          <p>
            {t('Longest streak in period', 'أطول سلسلة في الفترة')} · {daysText(best)}
          </p>
        </details>
        <details>
          <summary>
            {t('Reading goals', 'أهداف القراءة')} · {year}
          </summary>
          <label className="annual">
            {t('Book goal', 'هدف الكتب')} ·{' '}
            {finished(new Date(year, 0, 1), new Date(year + 1, 0, 1))}
            <select
              value={bookTarget}
              onChange={(e) => {
                deviceData.setItem(booksGoal, e.target.value)
                refresh((n) => n + 1)
              }}
            >
              {[0, 5, 10, 12, 20, 24, 30, 40, 50, 75, 100, 150, 200].map((n) => (
                <option key={n} value={n}>
                  {n || t('Off', 'إيقاف')}
                </option>
              ))}
            </select>
          </label>
          {bookTarget > 0 && (
            <progress
              className="annual-progress"
              aria-label={t('Books finished', 'كتب مكتملة')}
              max={bookTarget}
              value={finished(start, end)}
            />
          )}
          <label className="annual">
            {year} · {t('Yearly goal', 'الهدف السنوي')}
            <select
              value={target}
              onChange={(e) => {
                deviceData.setItem(key, e.target.value)
                refresh((n) => n + 1)
              }}
            >
              {[10, 25, 50, 75, 100, 150, 200, 300, 500].map((n) => (
                <option value={n} key={n}>
                  {n} {t('hours', 'ساعة')}
                </option>
              ))}
            </select>
          </label>
          <progress
            className="annual-progress"
            max={target * 3600}
            value={annual}
            aria-label={t('Yearly progress', 'التقدم السنوي')}
          />
          <div className="report-summary">
            <span>{duration(annual)}</span>
            <span>{Math.floor(annual / 36 / target)}%</span>
          </div>
        </details>
        <details>
          <summary>{t('Export', 'تصدير')}</summary>
          <button className="collect" onClick={download}>
            {t('Export monthly totals', 'تصدير المجاميع الشهرية')} · CSV
          </button>
        </details>
        {books.some((b) => b.status === 'Finished' && !b.finishedAt) && (
          <p>
            {t(
              'Books without a completion date are excluded from period totals.',
              'لا تشمل الإحصاءات الكتب التي ليس لها تاريخ إكمال.'
            )}
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
      </div>
    </Sheet>
  )
}
