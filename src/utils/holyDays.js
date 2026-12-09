import { getEaster } from './liturgical'

// The days a US parish should tell people about, for the parish team's
// weekly checklist. Follows the USCCB rules for holy days of obligation:
//  - Mary, Mother of God (Jan 1), the Assumption (Aug 15) and All Saints
//    (Nov 1) are not obligatory when they fall on a Saturday or a Monday.
//  - The Immaculate Conception (Dec 8) always is, except on a Sunday, when
//    it moves to Monday without the obligation.
//  - Ascension Thursday is kept only in the provinces of Boston, Hartford,
//    New York, Newark, Philadelphia and Omaha; elsewhere it moves to Sunday.
//  - A holy day that falls on a Sunday needs no extra reminder.
// Christmas is covered by "post your Christmas schedule" weeks ahead.

const ASCENSION_THURSDAY_STATES = new Set(['MA', 'ME', 'NH', 'VT', 'CT', 'RI', 'NY', 'NJ', 'PA', 'NE'])

// How many days ahead each kind shows up on the checklist
const LEAD = { obligation: 8, no_obligation: 8, observance: 8, season: 8, lent_friday: 6 }

const at = (y, m, d) => new Date(y, m, d)
const plus = (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n)
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
export const ymd = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

function adventStart(year) {
  const christmas = at(year, 11, 25)
  const dow = christmas.getDay()
  return plus(christmas, -(dow === 0 ? 28 : dow + 21))
}

/** Everything in one year worth telling a parish about. */
export function parishObservances(year, { state } = {}) {
  const easter = getEaster(year)
  const out = []
  const add = (o) => out.push({ ...o, key: `${o.id}:${ymd(o.date)}` })

  // Holy days of obligation
  for (const [id, name, month, day, liftable] of [
    ['mary_mother', 'Mary, Mother of God', 0, 1, true],
    ['assumption', 'the Assumption of Mary', 7, 15, true],
    ['all_saints', 'All Saints Day', 10, 1, true],
    ['immaculate', 'the Immaculate Conception', 11, 8, false],
  ]) {
    const date = at(year, month, day)
    const dow = date.getDay()
    if (dow === 0) {
      if (id === 'immaculate') add({ id, name, date: plus(date, 1), kind: 'no_obligation', reason: 'moved' })
      continue
    }
    if (liftable && (dow === 1 || dow === 6)) add({ id, name, date, kind: 'no_obligation', reason: dow === 1 ? 'monday' : 'saturday' })
    else add({ id, name, date, kind: 'obligation' })
  }
  if (ASCENSION_THURSDAY_STATES.has(String(state || '').toUpperCase())) {
    add({ id: 'ascension', name: 'the Ascension of the Lord', date: plus(easter, 39), kind: 'obligation' })
  }

  // Big weekdays that aren't obligations but fill the church
  add({ id: 'ash_wednesday', name: 'Ash Wednesday', date: plus(easter, -46), kind: 'observance' })
  add({ id: 'holy_thursday', name: 'Holy Thursday', date: plus(easter, -3), kind: 'observance' })
  add({ id: 'good_friday', name: 'Good Friday', date: plus(easter, -2), kind: 'observance' })
  for (const [id, name, month, day] of [
    ['all_souls', 'All Souls Day', 10, 2],
    ['guadalupe', 'Our Lady of Guadalupe', 11, 12],
  ]) {
    const date = at(year, month, day)
    if (date.getDay() !== 0) add({ id, name, date, kind: 'observance' })
  }

  // Schedules people plan around, posted weeks ahead
  add({ id: 'christmas_schedule', name: 'Christmas', date: at(year, 11, 24), kind: 'prepare', lead: 24 })
  add({ id: 'easter_schedule', name: 'Holy Week and Easter', date: plus(easter, -7), kind: 'prepare', lead: 21, easter })

  // Seasons
  add({ id: 'advent', name: 'Advent', date: adventStart(year), kind: 'season' })
  for (let f = plus(easter, -44); f < plus(easter, -7); f = plus(f, 7)) {
    add({ id: 'lent_friday', name: 'Fridays of Lent', date: f, kind: 'lent_friday' })
  }

  return out
}

/** What's coming up soon enough to act on today, soonest first. */
export function upcomingObservances(today = new Date(), { state } = {}) {
  const t = startOfDay(today)
  return [
    ...parishObservances(t.getFullYear(), { state }),
    ...parishObservances(t.getFullYear() + 1, { state }),
  ]
    .filter((o) => t <= o.date && t >= plus(o.date, -(o.lead ?? LEAD[o.kind])))
    .sort((a, b) => a.date - b.date)
}
