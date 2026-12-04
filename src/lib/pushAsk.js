import { supabase } from './supabase'
import { platform } from './platform'

// When inFold may ask someone to turn on notifications, kept per device.
//  - the general banner: from the second visit, at most 3 times, 10 days apart
//  - at a useful moment (RSVP, post, group, message): once per kind of moment,
//    and never two within a day
// The phone's own question only follows a tap on "Turn on": on iPhone it can
// be asked once, ever.

const KEY = 'infold-push-ask'
const OLD_DISMISSED_KEY = 'infold-push-dismissed' // before: one X hid it for good
const DAY = 86400000
export const MAX_BANNERS = 3
export const BANNER_GAP = 10 * DAY
export const MOMENT_GAP = DAY
export const MOMENTS = ['event', 'post', 'prayer', 'group', 'message']

const EMPTY = { banners: 0, last: 0, lastPopup: 0, moments: {} }

export function readAsks(now = Date.now()) {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (saved) return { ...EMPTY, ...saved }
    if (localStorage.getItem(OLD_DISMISSED_KEY)) {
      const migrated = { ...EMPTY, banners: 1, last: now }
      localStorage.setItem(KEY, JSON.stringify(migrated))
      return migrated
    }
  } catch { /* storage blocked or damaged */ }
  return { ...EMPTY }
}

export function canShowBanner(now = Date.now()) {
  const a = readAsks(now)
  return a.banners < MAX_BANNERS && now - a.last >= BANNER_GAP
}

export function canShowMoment(reason, now = Date.now()) {
  const a = readAsks(now)
  return MOMENTS.includes(reason) && !a.moments[reason] && now - a.lastPopup >= MOMENT_GAP
}

/** Record that a request was on screen. */
export function noteAsked(source, now = Date.now()) {
  const a = readAsks(now)
  const next = { ...a, last: now, moments: { ...a.moments } }
  if (source === 'banner') { next.banners += 1; next.lastPopup = now }
  if (MOMENTS.includes(source)) { next.moments[source] = now; next.lastPopup = now }
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* private mode */ }
}

// ── Asking at a useful moment ──────────────────────────────
const EVENT = 'infold-push-moment'
/** Offer notifications now, if this person may be asked (PushPrompt decides). */
export function askForPush(reason) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: reason }))
}
export function onPushMoment(fn) {
  const handle = (e) => fn(e.detail)
  window.addEventListener(EVENT, handle)
  return () => window.removeEventListener(EVENT, handle)
}

// ── Counting answers (migration 129) ───────────────────────
export function logAsk(source, action) {
  try { supabase.from('push_ask_events').insert({ source, action, platform }).then(() => {}, () => {}) } catch { /* never in the way */ }
}

/** "Turn on" was tapped: ask the phone, and record what came of it. */
export async function turnOnPush(subscribe, source) {
  logAsk(source, 'yes')
  const ok = await subscribe()
  logAsk(source, ok ? 'on' : ok === false ? 'refused' : 'failed')
  return !!ok
}
