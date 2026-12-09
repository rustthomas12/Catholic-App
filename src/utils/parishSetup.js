import { tx } from './tx'
// The parish dashboard's launch checklist remembers, per device, that the
// team has shared its join code / QR (SetupChecklist, ParishJoinCode)
export const sharedKey = (id) => `parish-shared-${id}`

export function markParishShared(parishId) {
  try { localStorage.setItem(sharedKey(parishId), '1') } catch { /* storage blocked */ }
}

// ── Launch checklist (SetupChecklist) ──
export const DISMISS_KEY = (id) => `parish-checklist-dismissed-${id}`
const has = (v) => !!v && (typeof v !== 'object' || Object.keys(v).length > 0)

export const isDismissed = (parishId) => { try { return localStorage.getItem(DISMISS_KEY(parishId)) === '1' } catch { return false } }

export function launchSteps({ parishId, parish, stats, setActiveTab, onInvite }) {
  let shared = false
  try { shared = localStorage.getItem(sharedKey(parishId)) === '1' } catch { /* storage blocked */ }
  return [
    { key: 'mass', label: tx('Add Mass times'), hint: tx('The first thing parishioners look for.'), done: has(parish?.mass_times), go: () => setActiveTab('masstimes') },
    { key: 'confession', label: tx('Add Confession times'), hint: tx('Shown under Mass times on your parish page.'), done: has(parish?.confession_times), go: () => setActiveTab('masstimes') },
    { key: 'welcome', label: tx('Write a welcome message'), hint: tx('New parishioners see it when they join.'), done: has(parish?.welcome_message), go: () => setActiveTab('settings') },
    { key: 'post', label: tx('Post your first announcement'), hint: tx("So the feed isn't empty when people arrive."), done: (stats?.posts ?? 0) > 0, go: () => setActiveTab('announcements') },
    { key: 'bulletin', label: tx('Upload this week\'s bulletin'), hint: tx('Parishioners can read it in the app, and they get a notification.'), done: (stats?.bulletins ?? 0) > 0, go: () => setActiveTab('bulletin') },
    { key: 'invite', label: tx('Invite your parishioners'), hint: tx('Print the QR code for the bulletin, or share the link.'), done: shared || (stats?.followers ?? 0) >= 5, go: onInvite },
  ]
}

// Setup is behind them: every step done, or the list hidden. The dashboard
// then shows the weekly checklist instead.
export function setupFinished({ parishId, parish, stats }) {
  return isDismissed(parishId) || launchSteps({ parishId, parish, stats }).every(s => s.done)
}

