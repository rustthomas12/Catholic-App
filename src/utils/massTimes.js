// Reads the parish's Mass / Confession rows ({ day: times }, as typed in
// the dashboard: "Sunday": "7:00 AM, 10:30 AM") into real times, for
// "Next Mass: today 5:00 PM". Rows it can't read (Holy Days, "by
// appointment") are simply skipped.

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const SHORT = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

/** Day label → weekday numbers (0 = Sunday). [] when it isn't a weekday. */
export function dayIndexes(label) {
  const l = String(label || '').toLowerCase().trim()
  if (!l) return []
  if (/holy|feast|appointment|first friday|first saturday/.test(l)) return []
  if (/daily|every ?day/.test(l)) return [0, 1, 2, 3, 4, 5, 6]
  if (/week ?days?|mon(day)?\s*[-–to]+\s*fri(day)?/.test(l)) return [1, 2, 3, 4, 5]
  if (/week ?ends?/.test(l)) return [6, 0]
  // Ranges like "Tue–Thu"
  const range = l.match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?\s*[-–]\s*(sun|mon|tue|wed|thu|fri|sat)/)
  if (range) {
    const a = SHORT.indexOf(range[1]), b = SHORT.indexOf(range[2])
    const out = []
    for (let d = a; ; d = (d + 1) % 7) { out.push(d); if (d === b || out.length > 7) break }
    return out
  }
  const found = new Set()
  DAY_NAMES.forEach((name, i) => {
    if (new RegExp(`\\b(${name}|${SHORT[i]})s?\\b`).test(l)) found.add(i)
  })
  return [...found]
}

// "7, 9, 11 AM" means all three: a time without AM or PM takes it from the
// one after it, choosing the one that keeps the list in order
// ("10, 12 PM" is 10 AM and noon; "11, 1 PM" is 11 AM)
function shareMeridiem(s) {
  const mins = (h, m, pm) => (h % 12 + (pm ? 12 : 0)) * 60 + Number(m || 0)
  const re = /(?<![\d:.\/-])(\d{1,2})(?::(\d{2}))?(\s*(?:,|&|;|\band\b|\by\b)(?:\s*(?:and|y|&)\b)?\s*)(?=(\d{1,2})(?::(\d{2}))?\s*(a|p)\.?\s?m\b)/g
  for (let i = 0; i < 12; i++) {
    const next = s.replace(re, (all, h, m, sep, h2, m2, half) => {
      if (h < 1 || h > 12 || h2 < 1 || h2 > 12) return all
      const pm = half === 'p'
      const same = mins(h, m, pm) < mins(h2, m2, pm)
      return `${h}${m ? `:${m}` : ''} ${same === pm ? 'pm' : 'am'}${sep}`
    })
    if (next === s) break
    s = next
  }
  return s
}

/** "7:00 AM, 10:30am & noon" → minutes after midnight, sorted. Ranges count from their start. */
export function parseTimes(text) {
  const out = new Set()
  let s = String(text || '').toLowerCase()
  // A range ("3:00–3:45 PM") means it starts at 3:00 PM: keep the start
  s = s.replace(/(\d{1,2}(?::\d{2})?)\s*(?:-|–|—|to)\s*\d{1,2}(?::\d{2})?\s*(a\.?\s?m\.?|p\.?\s?m\.?)/g, '$1 $2')
  s = shareMeridiem(s)
  const re = /(\d{1,2})(?::(\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?)|\bnoon\b/g
  let m
  while ((m = re.exec(s))) {
    if (m[0] === 'noon') { out.add(12 * 60); continue }
    let h = parseInt(m[1], 10)
    const min = m[2] ? parseInt(m[2], 10) : 0
    if (h < 1 || h > 12 || min > 59) continue
    const pm = m[3].startsWith('p')
    if (h === 12) h = pm ? 12 : 0
    else if (pm) h += 12
    out.add(h * 60 + min)
  }
  return [...out].sort((a, b) => a - b)
}

/** Can the row be read? (for the dashboard editor's hint) */
export function rowReadable(day, time) {
  return dayIndexes(day).length > 0 && parseTimes(time).length > 0
}

/** Next time in the schedule after `now`, within a week, or null */
export function nextFromSchedule(schedule, now = new Date()) {
  if (!schedule || typeof schedule !== 'object' || Array.isArray(schedule)) return null
  const rows = Object.entries(schedule).map(([day, time]) => ({ days: dayIndexes(day), times: parseTimes(time) }))
    .filter(r => r.days.length && r.times.length)
  if (!rows.length) return null
  const nowMin = now.getHours() * 60 + now.getMinutes()
  for (let offset = 0; offset < 8; offset++) {
    const dow = (now.getDay() + offset) % 7
    const times = rows.filter(r => r.days.includes(dow)).flatMap(r => r.times)
      .filter(t => offset > 0 || t > nowMin).sort((a, b) => a - b)
    if (times.length) {
      const d = new Date(now)
      d.setDate(now.getDate() + offset)
      d.setHours(Math.floor(times[0] / 60), times[0] % 60, 0, 0)
      return d
    }
  }
  return null
}

/** "Today 5:00 PM" / "Tomorrow 8:00 AM" / "Sunday 10:30 AM" */
export function describeNext(date, now = new Date(), locale) {
  if (!date) return null
  const time = date.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })
  const startOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((startOf(date) - startOf(now)) / 86400000)
  if (days === 0) return { when: 'today', time }
  if (days === 1) return { when: 'tomorrow', time }
  return { when: date.toLocaleDateString(locale, { weekday: 'long' }), time }
}
