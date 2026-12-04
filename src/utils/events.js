// An event is over when it ends, not when it starts. With no end time given,
// it counts as going on for two hours.
const DEFAULT_MS = 2 * 3600e3

export function isEventOver(event, now = Date.now()) {
  const end = event.end_time ? new Date(event.end_time).getTime() : new Date(event.start_time).getTime() + DEFAULT_MS
  return end < now
}

/** PostgREST `.or()` filter for events that aren't over yet */
export function notOverFilter(now = Date.now()) {
  return `end_time.gte.${new Date(now).toISOString()},and(end_time.is.null,start_time.gte.${new Date(now - DEFAULT_MS).toISOString()})`
}

/** A stored time as the local wall time a datetime-local field wants */
export function toLocalInput(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
