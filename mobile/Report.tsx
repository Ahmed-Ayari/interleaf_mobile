import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Sheet } from './organize'
import { t, prefs } from './preferences'
import { deliver } from './transfer'
import { seconds } from './readingTime'

const duration = (s: number) =>
  s < 60
    ? Math.floor(s) + ' ' + t('sec', 'ث')
    : (s >= 3600 ? Math.floor(s / 3600) + ' ' + t('h', 'س') + ' ' : '') +
      Math.floor((s % 3600) / 60) +
      ' ' +
      t('min', 'د')
export function Report({ close, goal }: { close: () => void; goal: number }) {
  const today = new Date(),
    lang = prefs().language
  const [date, pick] = useState(today),
    [notice, notify] = useState(''),
    [, refresh] = useState(0)
  const year = date.getFullYear(),
    month = date.getMonth()
  const key = 'annualHours/' + year
  const target = Number(localStorage.getItem(key) || 50)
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
  const current = totals[month]
  const title = first.toLocaleDateString(lang, { month: 'long', year: 'numeric' })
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
      <div className="month-nav">
        <button
          aria-label={t('Previous month', 'الشهر السابق')}
          onClick={() => pick(new Date(year, month - 1, 1))}
        >
          <ChevronLeft />
        </button>
        <strong>{title}</strong>
        <button
          disabled={year === today.getFullYear() && month === today.getMonth()}
          aria-label={t('Next month', 'الشهر التالي')}
          onClick={() => pick(new Date(year, month + 1, 1))}
        >
          <ChevronRight />
        </button>
      </div>
      <div className="report-summary">
        <span>{duration(current.time)}</span>
        <span>
          {current.active}{' '}
          {current.active === 1 ? t('active day', 'يوم قراءة') : t('active days', 'أيام قراءة')}
        </span>
      </div>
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
      <label className="annual">
        {year} · {t('Yearly goal', 'الهدف السنوي')}
        <select
          value={target}
          onChange={(e) => {
            localStorage.setItem(key, e.target.value)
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
      <button className="collect" onClick={download}>
        {t('Export monthly totals', 'تصدير المجاميع الشهرية')} · CSV
      </button>
      {notice && <p role="status">{notice}</p>}
    </Sheet>
  )
}
