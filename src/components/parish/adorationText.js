import { format, parseISO } from 'date-fns'
import { tx } from '../../utils/tx'
import { formatClock, isOvernight, isMonthly, WEEKDAYS } from '../../utils/adoration'

// Words for an adoration schedule, shared by the adoration screens and the
// parish team's weekly checklist.

// "15th": English ordinal for a day of the month
export const ordinal = (n) => {
  const v = n % 100
  return n + (v >= 11 && v <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'))
}

// The repeat, in words: "Every Friday", "First Friday of every month",
// "The 15th of every month", or the date of a one-time schedule
export function repeatText(s) {
  if (s.on_date) return format(parseISO(s.on_date), 'EEEE, MMMM d')
  if (s.day_of_month != null) return tx('The {{ordinal}} of every month', { ordinal: ordinal(s.day_of_month), day: s.day_of_month })
  const day = tx(WEEKDAYS[s.weekday])
  switch (s.week_of_month) {
    case 1: return tx('First {{day}} of every month', { day })
    case 2: return tx('Second {{day}} of every month', { day })
    case 3: return tx('Third {{day}} of every month', { day })
    case 4: return tx('Fourth {{day}} of every month', { day })
    case -1: return tx('Last {{day}} of every month', { day })
    default: return tx('Every {{day}}', { day })
  }
}

export function when(s) {
  const span = `${formatClock(s.start_time)} – ${formatClock(s.end_time)}${isOvernight(s) ? ` ${tx('(next day)')}` : ''}`
  return `${repeatText(s)} · ${span}`
}

// The ready-to-send announcement for a schedule
export function announcement(s) {
  return {
    title: `Sign up for ${s.title}`,
    body: `${s.title}: ${when(s)}${s.location ? `, ${s.location}` : ''}. `
      + (s.on_date ? `Pick an hour `
        : isMonthly(s) ? `Sign up month by month: pick an hour for this month's date or next month's `
        : `Sign up week by week: pick an hour for this week or next `)
      + `on the parish page under Events. Tap your time to sign up, and tap it again to cancel.`
      + (s.notes ? `\n\n${s.notes}` : ''),
  }
}
