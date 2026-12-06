import { tx } from '../../utils/tx'
import { useState } from 'react'
import { CheckCircleIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { CheckCircleIcon as CheckSolid } from '@heroicons/react/24/solid'
import { sharedKey } from '../../utils/parishSetup'

// Parish dashboard: "Launch your parish" — the few things that make a new
// parish worth joining, in order. Hidden once everything is done or the
// team dismisses it.
const DISMISS_KEY = (id) => `parish-checklist-dismissed-${id}`
const has = (v) => !!v && (typeof v !== 'object' || Object.keys(v).length > 0)

export default function SetupChecklist({ parishId, parish, stats, setActiveTab, onInvite }) {
  const [dismissed, setDismissed] = useState(() => { try { return localStorage.getItem(DISMISS_KEY(parishId)) === '1' } catch { return false } })
  let shared = false
  try { shared = localStorage.getItem(sharedKey(parishId)) === '1' } catch { /* storage blocked */ }

  const steps = [
    { key: 'mass', label: tx('Add Mass times'), hint: tx('The first thing parishioners look for.'), done: has(parish?.mass_times), go: () => setActiveTab('masstimes') },
    { key: 'confession', label: tx('Add Confession times'), hint: tx('Shown under Mass times on your parish page.'), done: has(parish?.confession_times), go: () => setActiveTab('masstimes') },
    { key: 'welcome', label: tx('Write a welcome message'), hint: tx('New parishioners see it when they join.'), done: has(parish?.welcome_message), go: () => setActiveTab('settings') },
    { key: 'post', label: tx('Post your first announcement'), hint: tx("So the feed isn't empty when people arrive."), done: (stats?.posts ?? 0) > 0, go: () => setActiveTab('announcements') },
    { key: 'bulletin', label: tx('Upload this week\'s bulletin'), hint: tx('Parishioners can read it in the app, and they get a notification.'), done: (stats?.bulletins ?? 0) > 0, go: () => setActiveTab('bulletin') },
    { key: 'invite', label: tx('Invite your parishioners'), hint: tx('Print the QR code for the bulletin, or share the link.'), done: shared || (stats?.followers ?? 0) >= 5, go: onInvite },
  ]
  const doneCount = steps.filter(s => s.done).length
  if (dismissed || doneCount === steps.length) return null

  function dismiss() {
    try { localStorage.setItem(DISMISS_KEY(parishId), '1') } catch { /* storage blocked */ }
    setDismissed(true)
  }

  return (
    <section aria-labelledby="launch-title" className="bg-white rounded-2xl border-2 border-gold/50 shadow-sm p-4 relative">
      <button type="button" onClick={dismiss} aria-label={tx('Hide the launch checklist')}
        className="absolute top-2 right-2 text-gray-500 hover:text-navy min-h-[40px] min-w-[40px] flex items-center justify-center">
        <XMarkIcon className="w-5 h-5" />
      </button>
      <h2 id="launch-title" className="font-bold text-navy">{tx('Launch your parish')}</h2>
      <p className="text-xs text-gray-500 mt-0.5">{doneCount}{' '}{tx('of')}{' '}{steps.length}{' '}{tx('done')}</p>
      <div className="h-1.5 bg-gray-100 rounded-full mt-2 overflow-hidden" aria-hidden="true">
        <div className="h-full bg-gold rounded-full transition-all" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ol className="mt-3 divide-y divide-gray-50">
        {steps.map(s => (
          <li key={s.key}>
            <button type="button" onClick={s.go} disabled={s.done}
              className="w-full text-left flex items-start gap-3 py-2.5 min-h-[44px] disabled:cursor-default group">
              {s.done
                ? <CheckSolid className="w-6 h-6 text-green-600 flex-shrink-0" aria-hidden="true" />
                : <CheckCircleIcon className="w-6 h-6 text-gray-300 flex-shrink-0" aria-hidden="true" />}
              <span className="flex-1 min-w-0">
                <span className={`block text-sm font-semibold ${s.done ? 'text-gray-500 line-through' : 'text-navy group-hover:underline'}`}>
                  {s.label}{s.done && <span className="sr-only">{' '}{tx('(done)')}</span>}
                </span>
                {!s.done && <span className="block text-xs text-gray-500">{s.hint}</span>}
              </span>
              {!s.done && <span className="text-xs font-bold text-gold-deep flex-shrink-0 pt-0.5" aria-hidden="true">{tx('Start →')}</span>}
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}
