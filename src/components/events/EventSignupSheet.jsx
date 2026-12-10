import { useCallback, useEffect, useState } from 'react'
import { BellAlertIcon, CheckCircleIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth.jsx'
import { tx } from '../../utils/tx'
import { toast } from '../shared/Toast'
import Modal from '../shared/Modal'

// Event page: the sign-up sheet (migration 140). Organizers list what's
// needed and how many spots; people take a spot and can say what they'll
// bring. Organizers can ask people who are coming but haven't taken a spot.
const SUGGESTIONS = ['Main dish', 'Side dish', 'Dessert', 'Drinks', 'Paper goods', 'Setup', 'Cleanup']

export default function EventSignupSheet({ eventId, over }) {
  const { user } = useAuth()
  const [items, setItems] = useState(null)
  const [organizer, setOrganizer] = useState(false)
  const [nudge, setNudge] = useState(null)
  const [busy, setBusy] = useState(null)
  const [joining, setJoining] = useState(null) // item id whose note box is open
  const [note, setNote] = useState('')
  const [label, setLabel] = useState('')
  const [slots, setSlots] = useState(1)
  const [removing, setRemoving] = useState(null)
  const [asking, setAsking] = useState(false)

  const load = useCallback(async () => {
    const [itemsRes, orgRes] = await Promise.all([
      supabase.from('event_signup_items')
        .select('id, label, slots, position, signups:event_signups(user_id, note, created_at, profile:profiles!user_id(full_name))')
        .eq('event_id', eventId)
        .order('position').order('created_at'),
      supabase.rpc('is_event_organizer', { p_event_id: eventId }),
    ])
    setItems(itemsRes.error ? [] : itemsRes.data ?? [])
    setOrganizer(orgRes.data === true)
    if (orgRes.data === true) {
      supabase.rpc('event_signup_nudge_info', { p_event_id: eventId }).then(({ data }) => setNudge(data ?? null))
    }
  }, [eventId])
  useEffect(() => { load() }, [load])

  if (items === null) return null
  if (!items.length && !organizer) return null

  const taken = (i) => i.signups?.length ?? 0
  const mine = (i) => i.signups?.find(s => s.user_id === user?.id)
  const open = items.reduce((n, i) => n + Math.max(i.slots - taken(i), 0), 0)

  async function signUp(item) {
    setBusy(item.id)
    const { error } = await supabase.from('event_signups').insert({ item_id: item.id, note: note.trim() || null })
    setBusy(null)
    if (error) {
      toast.error(/taken/.test(error.message) ? tx('Someone just took the last spot.')
        : /over/.test(error.message) ? tx('This event is over.')
          : tx('Could not save. Please try again.'))
    } else {
      toast.success(tx('Thank you! You signed up for {{item}}.', { item: item.label }))
      setJoining(null); setNote('')
    }
    load()
  }

  async function leave(item, userId = user?.id) {
    setBusy(item.id)
    const { error } = await supabase.from('event_signups').delete().match({ item_id: item.id, user_id: userId })
    setBusy(null)
    if (error) toast.error(tx('Could not save. Please try again.'))
    load()
  }

  async function addItem(e) {
    e?.preventDefault()
    const name = label.trim()
    if (!name) return
    setBusy('add')
    const { error } = await supabase.from('event_signup_items').insert({
      event_id: eventId, label: name, slots: Math.min(Math.max(Number(slots) || 1, 1), 100),
      position: items.length ? Math.max(...items.map(i => i.position)) + 1 : 0,
    })
    setBusy(null)
    if (error) { toast.error(tx('Could not save. Please try again.')); return }
    setLabel(''); setSlots(1)
    load()
  }

  async function removeItem(item) {
    setBusy(item.id)
    const { error } = await supabase.from('event_signup_items').delete().eq('id', item.id)
    setBusy(null); setRemoving(null)
    if (error) toast.error(tx('Could not save. Please try again.'))
    load()
  }

  async function sendNudge() {
    setBusy('nudge')
    const { data, error } = await supabase.rpc('send_event_signup_nudge', { p_event_id: eventId })
    setBusy(null); setAsking(false)
    if (error) {
      toast.error(/recently/.test(error.message) ? tx('A reminder was sent recently. You can send another tomorrow.')
        : /taken/.test(error.message) ? tx('Every spot is already taken.')
          : tx("Couldn't send the reminder. Please try again."))
      return
    }
    toast.success(data === 1 ? tx('Reminder sent to 1 person.') : tx('Reminder sent to {{n}} people.', { n: data }))
    load()
  }

  const nudgeLeft = nudge ? 3 - nudge.nudge_count : 0
  return (
    <section aria-labelledby="signup-sheet-title" className="mt-5 pt-4 border-t border-gray-100">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="signup-sheet-title" className="text-base font-bold text-navy">{tx('Sign-up sheet')}</h2>
        {items.length > 0 && (
          <span className="text-xs font-semibold text-gray-600">
            {open === 0 ? tx('All spots taken') : open === 1 ? tx('1 spot open') : tx('{{n}} spots open', { n: open })}
          </span>
        )}
      </div>
      {items.length > 0 && !over && open > 0 && !items.some(mine) && (
        <p className="mt-1 text-sm text-gray-700">{tx('Coming? Take a spot to help make it happen.')}</p>
      )}
      {!items.length && organizer && (
        <p className="mt-1 text-sm text-gray-700">{tx('Need dishes, drinks or helpers? List what you need and people can sign up for it.')}</p>
      )}

      <ul className="mt-3 space-y-2">
        {items.map(item => {
          const n = taken(item)
          const me = mine(item)
          const full = n >= item.slots
          return (
            <li key={item.id} className={`rounded-xl border p-3 ${me ? 'border-navy bg-lightbg' : 'border-gray-200'}`}>
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-navy break-words">{item.label}</p>
                  <p className="text-xs text-gray-600">{tx('{{taken}} of {{slots}} taken', { taken: n, slots: item.slots })}</p>
                </div>
                {!over && (me ? (
                  <button type="button" disabled={busy === item.id} onClick={() => leave(item)}
                    className="flex-shrink-0 text-sm font-semibold text-navy border border-gray-200 bg-white rounded-xl px-3 min-h-[40px] disabled:opacity-50">
                    {tx('Remove me')}
                  </button>
                ) : !full && joining !== item.id && (
                  <button type="button" onClick={() => { setJoining(item.id); setNote('') }}
                    className="flex-shrink-0 text-sm font-semibold bg-navy text-white rounded-xl px-3 min-h-[40px]">
                    {tx('Sign up')}
                  </button>
                ))}
                {full && !me && <span className="flex-shrink-0 text-xs font-bold uppercase tracking-wide text-gray-500 mt-1">{tx('Full')}</span>}
                {organizer && (
                  <button type="button" aria-label={tx('Remove {{item}}', { item: item.label })} disabled={busy === item.id}
                    onClick={() => (n ? setRemoving(item) : removeItem(item))}
                    className="flex-shrink-0 w-10 h-10 -mr-1 flex items-center justify-center text-gray-500 hover:text-red-700 disabled:opacity-50">
                    <TrashIcon className="w-5 h-5" aria-hidden="true" />
                  </button>
                )}
              </div>
              {joining === item.id && (
                <form className="mt-2 flex flex-col sm:flex-row gap-2" onSubmit={(e) => { e.preventDefault(); signUp(item) }}>
                  <input value={note} onChange={e => setNote(e.target.value)} maxLength={120} autoFocus
                    aria-label={tx("What you'll bring (optional)")} placeholder={tx("What you'll bring (optional)")}
                    className="flex-1 border border-gray-200 rounded-xl px-3 min-h-[44px] text-sm focus:outline-none focus:border-navy" />
                  <div className="flex gap-2">
                    <button type="submit" disabled={busy === item.id}
                      className="flex-1 sm:flex-none text-sm font-semibold bg-navy text-white rounded-xl px-4 min-h-[44px] disabled:opacity-50">
                      {tx('Sign me up')}
                    </button>
                    <button type="button" onClick={() => setJoining(null)}
                      className="text-sm font-semibold text-navy border border-gray-200 rounded-xl px-3 min-h-[44px]">{tx('Cancel')}</button>
                  </div>
                </form>
              )}
              {n > 0 && (
                <ul className="mt-2 space-y-0.5">
                  {item.signups.map(s => (
                    <li key={s.user_id} className="text-sm text-gray-800 flex items-center gap-1.5 min-w-0">
                      <CheckCircleIcon className="w-4 h-4 text-green-700 flex-shrink-0" aria-hidden="true" />
                      <span className="min-w-0 break-words">
                        <span className="font-medium">{s.user_id === user?.id ? tx('You') : s.profile?.full_name || tx('Someone')}</span>
                        {s.note && <span className="text-gray-600">{' · '}{s.note}</span>}
                      </span>
                      {organizer && s.user_id !== user?.id && !over && (
                        <button type="button" onClick={() => leave(item, s.user_id)} disabled={busy === item.id}
                          className="ml-auto flex-shrink-0 text-xs text-gray-500 underline min-h-[32px] px-1">{tx('Remove')}</button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>

      {organizer && !over && (
        <div className="mt-3 rounded-xl border border-dashed border-gray-300 p-3">
          <form onSubmit={addItem} className="flex flex-wrap items-end gap-2">
            <label className="flex-1 min-w-[10rem]">
              <span className="block text-xs font-semibold text-gray-600 mb-1">{tx('What do you need?')}</span>
              <input value={label} onChange={e => setLabel(e.target.value)} maxLength={80} placeholder={tx('e.g. Main dish')}
                className="w-full border border-gray-200 rounded-xl px-3 min-h-[44px] text-sm focus:outline-none focus:border-navy" />
            </label>
            <label className="w-20">
              <span className="block text-xs font-semibold text-gray-600 mb-1">{tx('Spots')}</span>
              <input type="number" inputMode="numeric" min={1} max={100} value={slots} onChange={e => setSlots(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 min-h-[44px] text-sm focus:outline-none focus:border-navy" />
            </label>
            <button type="submit" disabled={!label.trim() || busy === 'add'}
              className="inline-flex items-center gap-1.5 bg-navy text-white text-sm font-semibold px-4 min-h-[44px] rounded-xl disabled:opacity-50">
              <PlusIcon className="w-4 h-4" aria-hidden="true" />{tx('Add')}
            </button>
          </form>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {SUGGESTIONS.filter(s => !items.some(i => i.label.toLowerCase() === tx(s).toLowerCase())).map(s => (
              <button key={s} type="button" onClick={() => setLabel(tx(s))}
                className="text-xs font-semibold text-navy border border-gray-200 rounded-full px-3 min-h-[32px] hover:border-navy/40">
                {tx(s)}
              </button>
            ))}
          </div>
        </div>
      )}

      {organizer && !over && items.length > 0 && nudge && (
        <div className="mt-3">
          <button type="button" disabled={!nudge.can_nudge || nudge.waiting === 0 || nudge.open === 0} onClick={() => setAsking(true)}
            className="inline-flex items-center gap-2 border border-navy text-navy text-sm font-semibold px-4 min-h-[44px] rounded-xl disabled:opacity-50">
            <BellAlertIcon className="w-5 h-5" aria-hidden="true" />
            {tx('Ask for help')}
          </button>
          <p className="mt-1.5 text-xs text-gray-600">
            {nudge.open === 0 ? tx('Every spot is taken.')
              : nudge.waiting === 0 ? tx("Everyone who's coming has signed up for something.")
                : !nudge.can_nudge && nudgeLeft > 0 && nudge.nudged_at ? tx('Reminder sent. You can send another tomorrow.')
                  : nudgeLeft <= 0 ? tx("You've sent all 3 reminders for this event.")
                    : tx("Notifies people who are coming but haven't signed up, with what's still needed. Up to 3 times, once a day.")}
          </p>
        </div>
      )}

      <Modal isOpen={asking} onClose={() => setAsking(false)} title={tx('Ask for help?')}>
        <p className="text-sm text-gray-700">
          {nudge?.waiting === 1 ? tx("1 person who's coming will get a notification listing what's still needed.")
            : tx("{{n}} people who are coming will get a notification listing what's still needed.", { n: nudge?.waiting ?? 0 })}
        </p>
        <div className="mt-4 flex gap-2 justify-end">
          <button type="button" onClick={() => setAsking(false)} className="px-4 min-h-[44px] rounded-xl text-sm font-semibold text-navy border border-gray-200">{tx('Cancel')}</button>
          <button type="button" onClick={sendNudge} disabled={busy === 'nudge'} className="px-4 min-h-[44px] rounded-xl text-sm font-semibold bg-navy text-white disabled:opacity-60">{busy === 'nudge' ? tx('Sending…') : tx('Send reminder')}</button>
        </div>
      </Modal>
      <Modal isOpen={!!removing} onClose={() => setRemoving(null)} title={tx('Remove {{item}}?', { item: removing?.label ?? '' })}>
        <p className="text-sm text-gray-700">{tx('People who signed up for it will be taken off the sheet.')}</p>
        <div className="mt-4 flex gap-2 justify-end">
          <button type="button" onClick={() => setRemoving(null)} className="px-4 min-h-[44px] rounded-xl text-sm font-semibold text-navy border border-gray-200">{tx('Cancel')}</button>
          <button type="button" onClick={() => removeItem(removing)} className="px-4 min-h-[44px] rounded-xl text-sm font-semibold bg-red-700 text-white">{tx('Remove')}</button>
        </div>
      </Modal>
    </section>
  )
}
