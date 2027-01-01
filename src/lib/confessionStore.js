import { Capacitor } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'
import { LocalNotifications } from '@capacitor/local-notifications'
import { addDays, format, parseISO } from 'date-fns'
import { supabase } from './supabase'
import { tx } from '../utils/tx'

// Confession Tracker dates live only on this device: the phone's own storage
// in the apps (Preferences), the browser's in the web app. They are never
// sent to inFold, so no one but the person holding the device can see them.
// The reminder is a local notification the phone schedules for itself.
//
// Dates are 'yyyy-MM-dd' strings, kept newest first, one per day.

const native = Capacitor.isNativePlatform()
const key = (uid) => `infold-confessions:${uid}`
const importedKey = (uid) => `infold-confessions-imported:${uid}`
export const REMINDER_ID = 7001 // the one confession reminder notification

async function read(k) {
  if (native) return (await Preferences.get({ key: k })).value
  try { return localStorage.getItem(k) } catch { return null }
}
async function write(k, v) {
  if (native) return Preferences.set({ key: k, value: v })
  try { localStorage.setItem(k, v) } catch { /* private mode */ }
}
async function erase(k) {
  if (native) return Preferences.remove({ key: k })
  try { localStorage.removeItem(k) } catch { /* private mode */ }
}

const tidy = (dates) => [...new Set(dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort().reverse()

/** All of this person's confession dates on this device, newest first. */
export async function listConfessions(uid) {
  if (!uid) return []
  await importFromServer(uid)
  try { return tidy(JSON.parse((await read(key(uid))) || '[]')) } catch { return [] }
}

async function save(uid, dates) {
  await write(key(uid), JSON.stringify(tidy(dates)))
  window.dispatchEvent(new CustomEvent('infold-confessions-changed'))
}

export async function addConfession(uid, date) {
  await save(uid, [...(await listConfessions(uid)), date])
}
export async function changeConfession(uid, from, to) {
  await save(uid, (await listConfessions(uid)).map((d) => (d === from ? to : d)))
}
export async function removeConfession(uid, date) {
  await save(uid, (await listConfessions(uid)).filter((d) => d !== date))
}
export async function clearConfessions(uid) {
  await save(uid, [])
}

/** On account deletion: nothing of this person's tracker stays on the device. */
export async function forgetConfessions(uid) {
  if (!uid) return
  await erase(key(uid))
  await erase(importedKey(uid))
  if (native) await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] }).catch(() => {})
}

// Dates logged before the tracker moved onto the device were kept on the
// server. Copy them here once, then delete the server's copy.
const importing = new Map() // uid -> the import in progress
function importFromServer(uid) {
  if (!importing.has(uid)) importing.set(uid, (async () => {
    if ((await read(importedKey(uid))) === '1') return
    const { data, error } = await supabase.from('confession_tracker').select('confessed_at').eq('user_id', uid)
    if (error) return // try again next time
    if (data?.length) {
      let have = []
      try { have = JSON.parse((await read(key(uid))) || '[]') } catch { /* start fresh */ }
      await write(key(uid), JSON.stringify(tidy([...have, ...data.map((r) => r.confessed_at)])))
      const { error: delError } = await supabase.from('confession_tracker').delete().eq('user_id', uid)
      if (delError) return // keep both copies; delete next time
    }
    await write(importedKey(uid), '1')
  })().finally(() => importing.delete(uid)))
  return importing.get(uid)
}

/**
 * (Re)schedule the phone's confession reminder from the person's settings
 * (on/off, every N days, at what time; kept with their other notification
 * settings, which hold no dates) and their last confession on this device.
 * Apps only: the web app has no reminders.
 *
 * @param {boolean} ask  ask for notification permission if not yet decided
 */
export async function syncConfessionReminder(uid, { ask = false } = {}) {
  if (!native || !uid) return
  try {
    await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] })
    const { data: prefs } = await supabase.from('notification_preferences')
      .select('confession_reminder, reminder_interval_days, confession_reminder_time')
      .eq('user_id', uid).maybeSingle()
    if (prefs?.confession_reminder === false) return
    const [last] = await listConfessions(uid)
    if (!last) return

    let perm = await LocalNotifications.checkPermissions()
    if (perm.display === 'prompt' && ask) perm = await LocalNotifications.requestPermissions()
    if (perm.display !== 'granted') return

    const days = prefs?.reminder_interval_days ?? 30
    const [h, m] = String(prefs?.confession_reminder_time ?? '10:00').split(':').map(Number)
    const at = addDays(parseISO(last), days)
    at.setHours(h || 10, m || 0, 0, 0)
    // Overdue already: remind at the chosen time tomorrow rather than never
    if (at <= new Date()) {
      at.setTime(addDays(new Date(), 1).getTime())
      at.setHours(h || 10, m || 0, 0, 0)
    }
    const since = Math.round((at - parseISO(last)) / 86400e3)
    await LocalNotifications.schedule({
      notifications: [{
        id: REMINDER_ID,
        title: tx('Confession reminder'),
        body: tx('It has been {{days}} days since your last confession.', { days: since }),
        schedule: { at },
        extra: { url: '/faith/confession-tracker' },
      }],
    })
  } catch { /* reminders are a nicety; never break the tracker */ }
}

export const todayStr = () => format(new Date(), 'yyyy-MM-dd')
