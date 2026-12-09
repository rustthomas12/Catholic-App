import { format, parseISO } from 'date-fns'
import { tx } from '../../utils/tx'
import { formatClock, isOvernight, WEEKDAYS } from '../../utils/adoration'

// Words for an adoration schedule, shared by the adoration screens and the
// parish team's weekly checklist.

export function when(s) {
  const span = `${formatClock(s.start_time)} – ${formatClock(s.end_time)}${isOvernight(s) ? ` ${tx('(next day)')}` : ''}`
  return s.weekday != null
    ? `${tx('Every {{day}}', { day: tx(WEEKDAYS[s.weekday]) })} · ${span}`
    : `${format(parseISO(s.on_date), 'EEEE, MMMM d')} · ${span}`
}

// The ready-to-send announcement for a schedule
export function announcement(s) {
  return {
    title: `Sign up for ${s.title}`,
    body: `${s.title}: ${when(s)}${s.location ? `, ${s.location}` : ''}. `
      + (s.weekday != null ? `Sign up week by week: pick an hour for this week or next ` : `Pick an hour `)
      + `on the parish page under Events. Tap your time to sign up, and tap it again to cancel.`
      + (s.notes ? `\n\n${s.notes}` : ''),
  }
}
