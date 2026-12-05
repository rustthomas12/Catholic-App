import { useCallback, useEffect, useState } from 'react'
import { BellAlertIcon, UsersIcon } from '@heroicons/react/24/outline'
import { supabase } from '../../lib/supabase'
import { tx } from '../../utils/tx'
import { toast } from '../shared/Toast'
import Modal from '../shared/Modal'

// Event page, for the event's organizers only (migration 136): who's coming,
// and a reminder for people who haven't answered yet.
export default function EventOrganizerCard({ eventId, over }) {
  const [info, setInfo] = useState(null)
  const [asking, setAsking] = useState(false)
  const [sending, setSending] = useState(false)
  const [showPeople, setShowPeople] = useState(false)

  const load = useCallback(() => supabase.rpc('event_organizer_info', { p_event_id: eventId })
    .then(({ data }) => setInfo(data ?? null)), [eventId])
  useEffect(() => { load() }, [load])

  if (!info) return null

  async function send() {
    setSending(true)
    const { data, error } = await supabase.rpc('send_event_nudge', { p_event_id: eventId })
    setSending(false)
    setAsking(false)
    if (error) { toast.error(/recently/.test(error.message) ? tx('A reminder was sent recently. You can send another tomorrow.') : tx("Couldn't send the reminder. Please try again.")); return }
    toast.success(data === 1 ? tx('Reminder sent to 1 person.') : tx('Reminder sent to {{n}} people.', { n: data }))
    load()
  }

  const left = 3 - info.nudge_count
  return (
    <section aria-label={tx('For organizers')} className="mt-5 rounded-2xl border border-gold/40 bg-gold/5 p-4">
      <p className="text-xs font-bold uppercase tracking-wider text-gold-deep">{tx('For organizers')}</p>
      <p className="mt-1 text-navy">
        <span className="text-2xl font-bold">{info.going}</span> <span className="text-sm font-semibold">{tx('going')}</span>
        <span className="text-gray-400 mx-2" aria-hidden="true">·</span>
        <span className="text-2xl font-bold">{info.maybe}</span> <span className="text-sm font-semibold">{tx('maybe')}</span>
        <span className="text-gray-400 mx-2" aria-hidden="true">·</span>
        <span className="text-2xl font-bold">{info.waiting}</span> <span className="text-sm font-semibold">{tx("haven't answered")}</span>
      </p>
      {info.people.length > 0 && (
        <button type="button" onClick={() => setShowPeople(v => !v)} aria-expanded={showPeople}
          className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-navy underline underline-offset-2 min-h-[40px]">
          <UsersIcon className="w-4 h-4" aria-hidden="true" />
          {showPeople ? tx("Hide who's coming") : tx("See who's coming")}
        </button>
      )}
      {showPeople && (
        <ul className="mt-1 space-y-1 text-sm text-gray-800">
          {info.people.map((p, i) => (
            <li key={i} className="flex justify-between gap-3 border-b border-gold/20 last:border-0 py-1">
              <span className="min-w-0 truncate">{p.name}</span>
              <span className="text-gray-600 flex-shrink-0">{p.response === 'yes' ? tx('going') : tx('maybe')}</span>
            </li>
          ))}
        </ul>
      )}
      {!over && (
        <div className="mt-3">
          <button type="button" disabled={!info.can_nudge || info.waiting === 0} onClick={() => setAsking(true)}
            className="inline-flex items-center gap-2 bg-navy text-white text-sm font-semibold px-4 min-h-[44px] rounded-xl disabled:opacity-50">
            <BellAlertIcon className="w-5 h-5" aria-hidden="true" />
            {tx('Remind people to RSVP')}
          </button>
          <p className="mt-1.5 text-xs text-gray-600">
            {info.waiting === 0 ? tx('Everyone has answered.')
              : !info.can_nudge && left > 0 && info.nudged_at ? tx('Reminder sent. You can send another tomorrow.')
                : left <= 0 ? tx("You've sent all 3 reminders for this event.")
                  : tx('Sends a notification to people who haven\'t answered. Up to 3 times, once a day.')}
          </p>
        </div>
      )}
      <Modal isOpen={asking} onClose={() => setAsking(false)} title={tx('Remind people to RSVP?')}>
        <p className="text-sm text-gray-700">
          {info.waiting === 1 ? tx("1 person who hasn't answered will get a notification asking if they're coming.")
            : tx("{{n}} people who haven't answered will get a notification asking if they're coming.", { n: info.waiting })}
        </p>
        <div className="mt-4 flex gap-2 justify-end">
          <button type="button" onClick={() => setAsking(false)} className="px-4 min-h-[44px] rounded-xl text-sm font-semibold text-navy border border-gray-200">{tx('Cancel')}</button>
          <button type="button" onClick={send} disabled={sending} className="px-4 min-h-[44px] rounded-xl text-sm font-semibold bg-navy text-white disabled:opacity-60">{sending ? tx('Sending…') : tx('Send reminder')}</button>
        </div>
      </Modal>
    </section>
  )
}
