// Adoration schedules (migration 114). Times are the parish's local
// wall-clock times as 'HH:MM' or 'HH:MM:SS' strings; '24:00' means midnight
// at the end of the day. An end at or before the start means the window
// runs overnight into the next morning (migration 116).

const toMin = (t) => {
  const [h, m] = String(t).split(':').map(Number)
  return h * 60 + (m || 0)
}
const DAY = 24 * 60
// Past midnight of the next day wraps around ('25:30' -> '01:30'); exactly
// midnight stays '24:00' so a same-day window still ends at the day's end
const toHHMM = (min) => {
  const m = min > DAY ? min - DAY : min
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** True when the window ends the next morning (e.g. 22:00 – 02:00). */
export function isOvernight({ start_time, end_time }) {
  return toMin(end_time) <= toMin(start_time)
}

/** The slots a schedule is split into: [{ index, start, end }] ('HH:MM'). */
export function adorationSlots({ start_time, end_time, slot_minutes }) {
  const start = toMin(start_time)
  let end = toMin(end_time)
  if (end <= start) end += DAY
  const step = Number(slot_minutes) || 60
  const out = []
  for (let s = start, i = 0; s < end; s += step, i++) {
    out.push({ index: i, start: toHHMM(s), end: toHHMM(Math.min(s + step, end)) })
  }
  return out
}

/** '13:30' -> '1:30 PM'; '24:00' and '00:00' -> '12:00 AM'. */
export function formatClock(t) {
  const min = toMin(t) % (24 * 60)
  const h = Math.floor(min / 60)
  const m = min % 60
  const suffix = h < 12 ? 'AM' : 'PM'
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${suffix}`
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** Input from <input type="time">: an end of '00:00' means until midnight. */
export function normalizeEnd(end) {
  return end === '00:00' ? '24:00' : end
}

/** True when the time window is valid for a schedule. */
export function validWindow(start, end) {
  if (!start || !end) return false
  const e = normalizeEnd(end)
  // Midnight to midnight is the whole day; otherwise the times must differ
  // (an end before the start runs overnight)
  if (e === '24:00' && toMin(start) === 0) return true
  return toMin(e) % DAY !== toMin(start) % DAY
}

// The Nth-weekday choices for a monthly schedule (week_of_month)
export const WEEKS_OF_MONTH = [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth'], [-1, 'Last']]

/** A monthly schedule: the Nth weekday of the month, or a date of the month. */
export function isMonthly(s) {
  return s.week_of_month != null || s.day_of_month != null
}

const iso = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`

/** Whether a schedule takes place on a date (same rules as adoration_occurs_on, migration 145). */
export function occursOn(s, dt) {
  if (s.on_date) return iso(dt) === s.on_date
  if (s.day_of_month != null) {
    const last = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate()
    return dt.getDate() === Math.min(s.day_of_month, last)
  }
  if (dt.getDay() !== Number(s.weekday)) return false
  if (s.week_of_month == null) return true
  if (Number(s.week_of_month) === -1) { const n = new Date(dt); n.setDate(n.getDate() + 7); return n.getMonth() !== dt.getMonth() }
  return Math.ceil(dt.getDate() / 7) === Number(s.week_of_month)
}

// The dates people can sign up for: a weekly schedule's next two (this week
// and next), a monthly one's next two (this month's and next month's), a
// one-time schedule's own date. `today` is 'yyyy-MM-dd' in local time.
export function adorationDates(s, today) {
  if (s.on_date) return [s.on_date]
  const [y, m, d] = today.split('-').map(Number)
  const out = []
  for (let i = 0; i <= 70 && out.length < 2; i++) {
    const dt = new Date(y, m - 1, d + i)
    if (occursOn(s, dt)) out.push(iso(dt))
  }
  return out
}
