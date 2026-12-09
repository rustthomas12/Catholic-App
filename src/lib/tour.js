import { useSyncExternalStore } from 'react'

// The guided tour: whether it's running, and the "show it after onboarding"
// flag. Kept tiny so the shell can import it without loading the tour itself.

let active = false
const subscribers = new Set()
const emit = () => { for (const cb of [...subscribers]) cb() }

export function startTour() { active = true; emit() }
export function endTour() { active = false; emit() }

export function useTourActive() {
  return useSyncExternalStore(
    (cb) => { subscribers.add(cb); return () => subscribers.delete(cb) },
    () => active,
    () => false,
  )
}

const key = (uid) => `infold-tour:${uid}`

// Onboarding and pastor setup call this; Home picks it up once
export function queueTour(uid) {
  if (!uid) return
  try { localStorage.setItem(key(uid), 'pending') } catch { /* private mode */ }
}

// True once per queued tour
export function takeQueuedTour(uid) {
  try {
    if (localStorage.getItem(key(uid)) !== 'pending') return false
    localStorage.setItem(key(uid), 'done')
    return true
  } catch { return false }
}
