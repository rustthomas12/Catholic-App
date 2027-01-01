import { tx } from '../../utils/tx'
import { useState, useEffect, useCallback } from 'react'
import { format, parseISO } from 'date-fns'
import { SunIcon, MapPinIcon, TrashIcon, PlusIcon, MegaphoneIcon } from '@heroicons/react/24/outline'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth.jsx'
import { toast } from '../shared/Toast'
import ConfirmDeleteButton from '../shared/ConfirmDeleteButton'
import { adorationDates, adorationSlots, formatClock, isMonthly, normalizeEnd, validWindow, WEEKDAYS, WEEKS_OF_MONTH } from '../../utils/adoration'
import { when, announcement } from './adorationText'

// Eucharistic adoration with holy hour sign-ups (migrations 114, 137, 145).
// Sign-ups are date by date: this week or next for a weekly schedule, this
// month's or next month's date for a monthly one.
// AdorationSignup: parishioners claim slots (parish page, Events tab).
// AdorationAdmin:  the parish team creates schedules and sees who's coming.

const today = () => format(new Date(), 'yyyy-MM-dd')


// Upcoming schedules for a parish, how full each slot is, and the viewer's
// own sign-ups. With `withNames`, every sign-up with the person's name (the
// parish team can read them all).
function useAdoration(parishId, { withNames = false } = {}) {
  const { user } = useAuth()
  const [state, setState] = useState({ loading: true, schedules: [], counts: {}, mine: new Set(), people: {} })

  const load = useCallback(async () => {
    if (!parishId) return
    const { data: schedules } = await supabase.from('adoration_schedules')
      .select('*').eq('parish_id', parishId)
      .order('on_date', { ascending: true, nullsFirst: true })
      .order('weekday', { ascending: true }).order('start_time', { ascending: true })
    const list = (schedules ?? []).filter(s => !s.on_date || s.on_date >= today())
    const ids = list.map(s => s.id)
    const key = (sid, date, i) => `${sid}:${date}:${i}`
    let counts = {}, mine = new Set(), people = {}
    if (ids.length) {
      const [{ data: c }, { data: rows }] = await Promise.all([
        supabase.rpc('adoration_slot_counts', { p_schedule_ids: ids }),
        // RLS returns only the viewer's rows, or all of them for the parish team
        supabase.from('adoration_signups').select('schedule_id, on_date, slot_index, user_id').in('schedule_id', ids).gte('on_date', today()),
      ])
      counts = Object.fromEntries((c ?? []).map(r => [key(r.schedule_id, r.on_date, r.slot_index), r.taken]))
      mine = new Set((rows ?? []).filter(r => r.user_id === user?.id).map(r => key(r.schedule_id, r.on_date, r.slot_index)))
      if (withNames && rows?.length) {
        const { data: profs } = await supabase.from('profiles').select('id, full_name').in('id', [...new Set(rows.map(r => r.user_id))])
        const names = Object.fromEntries((profs ?? []).map(p => [p.id, p.full_name]))
        for (const r of rows) (people[key(r.schedule_id, r.on_date, r.slot_index)] ??= []).push(names[r.user_id] ?? 'Parishioner')
      }
    }
    setState({ loading: false, schedules: list, counts, mine, people })
  }, [parishId, user?.id, withNames])

  useEffect(() => { load().catch(() => setState(s => ({ ...s, loading: false }))) }, [load])
  return { ...state, reload: load, key: (sid, date, i) => `${sid}:${date}:${i}` }
}

const dayLabel = (date) => format(parseISO(date), 'EEE, MMM d')

// "This week · Fri, Dec 11" | "Next week · Fri, Dec 18"; monthly schedules
// show the month: "December · Fri, Dec 4" | "January · Fri, Jan 1"
function WeekPicker({ s, value, onChange, dark = false }) {
  const dates = adorationDates(s, today())
  if (dates.length < 2) return null
  const monthly = isMonthly(s)
  return (
    <div role="radiogroup" aria-label={monthly ? tx('Which date') : tx('Which week')} className="grid grid-cols-2 gap-2 mb-3">
      {dates.map((d, i) => (
        <button key={d} type="button" role="radio" aria-checked={value === d} onClick={() => onChange(d)}
          className={`rounded-xl border px-3 py-2 text-left min-h-[48px] ${value === d
            ? 'border-navy bg-navy text-white' : dark ? 'border-gray-200 bg-white text-navy' : 'border-gray-200 text-navy hover:border-navy/40'}`}>
          <span className="block text-xs font-semibold uppercase tracking-wide opacity-80">{monthly ? format(parseISO(d), 'MMMM') : i === 0 ? tx('This week') : tx('Next week')}</span>
          <span className="block text-sm font-bold">{dayLabel(d)}</span>
        </button>
      ))}
    </div>
  )
}

function useWeek() {
  const [picked, setPicked] = useState({})
  const dateFor = (s) => picked[s.id] ?? adorationDates(s, today())[0]
  return [dateFor, (s, d) => setPicked(p => ({ ...p, [s.id]: d }))]
}

// ── Parishioners ────────────────────────────────────────────
export function AdorationSignup({ parishId }) {
  const { user } = useAuth()
  const { loading, schedules, counts, mine, reload, key } = useAdoration(parishId)
  const [busy, setBusy] = useState(null)
  const [dateFor, pickDate] = useWeek()

  if (loading || !schedules.length) return null

  async function toggle(s, date, slot) {
    const k = key(s.id, date, slot.index)
    setBusy(k)
    const res = mine.has(k)
      ? await supabase.from('adoration_signups').delete().match({ schedule_id: s.id, on_date: date, slot_index: slot.index, user_id: user.id })
      : await supabase.from('adoration_signups').insert({ schedule_id: s.id, on_date: date, slot_index: slot.index, user_id: user.id })
    if (res.error) {
      toast.error(/full/i.test(res.error.message) ? tx('Sorry, that hour just filled up.') : tx('Could not update your sign-up. Please try again.'))
    } else if (!mine.has(k)) {
      toast.success(tx("You're signed up for {{time}} on {{day}}.", { time: formatClock(slot.start), day: format(parseISO(date), 'EEEE, MMMM d') }))
    }
    await reload()
    setBusy(null)
  }

  return (
    <div className="px-4 pt-4 space-y-3">
      {schedules.map(s => {
        const slots = adorationSlots(s)
        const date = dateFor(s)
        return (
          <section key={s.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="bg-navy px-4 py-3 flex items-start gap-3">
              <SunIcon className="w-5 h-5 text-gold flex-shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0">
                <h2 className="text-white font-bold text-sm">{s.title}</h2>
                <p className="text-white/70 text-xs mt-0.5">{when(s)}</p>
                {s.location && (
                  <p className="text-white/60 text-xs mt-0.5 flex items-center gap-1">
                    <MapPinIcon className="w-3.5 h-3.5" aria-hidden="true" />{s.location}
                  </p>
                )}
              </div>
            </div>
            <div className="p-4">
              {s.notes && <p className="text-sm text-gray-600 mb-3 whitespace-pre-wrap">{s.notes}</p>}
              <WeekPicker s={s} value={date} onChange={(d) => pickDate(s, d)} />
              <p className="text-xs text-gray-500 mb-2">
                {s.on_date ? tx('Pick a time to keep watch.') : isMonthly(s) ? tx('Sign up one month at a time: pick an hour for this date.') : tx('Sign up one week at a time: pick an hour for this date.')}{' '}{tx('Tap again to cancel.')}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {slots.map(slot => {
                  const k = key(s.id, date, slot.index)
                  const taken = counts[k] ?? 0
                  const isMine = mine.has(k)
                  const full = !isMine && taken >= s.capacity
                  return (
                    <button key={slot.index} type="button" disabled={full || busy === k} onClick={() => toggle(s, date, slot)}
                      aria-pressed={isMine}
                      aria-label={`${formatClock(slot.start)} – ${formatClock(slot.end)}, ${tx('{{taken}} of {{capacity}} signed up', { taken, capacity: s.capacity })}${isMine ? tx(', including you') : ''}`}
                      className={`min-h-[52px] rounded-xl border px-2 py-1.5 text-left transition-colors disabled:cursor-not-allowed ${
                        isMine ? 'bg-gold/15 border-gold text-navy'
                          : full ? 'bg-gray-50 border-gray-100 text-gray-400'
                          : 'bg-white border-gray-200 text-navy hover:border-navy/40'}`}>
                      <span className="block text-sm font-semibold">{formatClock(slot.start)}</span>
                      <span className="block text-[11px] mt-0.5">
                        {isMine ? tx('You’re signed up ✓') : full ? tx('Full') : taken === 0 ? tx('Open') : `${taken} / ${s.capacity}`}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </section>
        )
      })}
    </div>
  )
}


// ── Parish team ─────────────────────────────────────────────
const EMPTY = { kind: 'weekly', month_mode: 'weekday', week_of_month: '1', day_of_month: '1', title: 'Eucharistic Adoration', weekday: '5', on_date: '', start_time: '09:00', end_time: '17:00', slot_minutes: '60', capacity: '2', location: '', notes: '' }

export function AdorationAdmin({ parishId, onAnnounce }) {
  const { user } = useAuth()
  const { loading, schedules, counts, people, reload, key } = useAdoration(parishId, { withNames: true })
  const [dateFor, pickDate] = useWeek()
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))

  async function save(e) {
    e.preventDefault()
    if (!validWindow(form.start_time, form.end_time)) { toast.error(tx("The start and end times can't be the same.")); return }
    if (form.kind === 'once' && (!form.on_date || form.on_date < today())) { toast.error(tx('Pick a date from today on.')); return }
    setSaving(true)
    const { data: added, error } = await supabase.from('adoration_schedules').insert({
      parish_id: parishId,
      title: form.title.trim() || 'Eucharistic Adoration',
      weekday: form.kind === 'weekly' || (form.kind === 'monthly' && form.month_mode === 'weekday') ? Number(form.weekday) : null,
      week_of_month: form.kind === 'monthly' && form.month_mode === 'weekday' ? Number(form.week_of_month) : null,
      day_of_month: form.kind === 'monthly' && form.month_mode === 'date' ? Number(form.day_of_month) : null,
      on_date: form.kind === 'once' ? form.on_date : null,
      start_time: form.start_time,
      end_time: normalizeEnd(form.end_time),
      slot_minutes: Number(form.slot_minutes),
      capacity: Number(form.capacity),
      location: form.location.trim() || null,
      notes: form.notes.trim() || null,
      created_by: user?.id,
    }).select().single()
    setSaving(false)
    if (error) { toast.error(tx('Could not save the schedule. Please try again.')); return }
    setForm(null)
    reload()
    // Straight to the announcement, filled in: one tap on Send notifies
    // everyone (testers set up adoration and expected the parish to hear)
    if (onAnnounce && added) {
      toast.success(tx('Schedule added. Check the announcement and tap Send to notify the parish.'))
      onAnnounce(announcement(added))
    } else toast.success(tx('Adoration schedule added.'))
  }

  async function remove(s) {
    const { error } = await supabase.from('adoration_schedules').delete().eq('id', s.id)
    if (error) { toast.error(tx('Could not delete. Please try again.')); return }
    toast.success(tx('Schedule deleted.'))
    reload()
  }

  const input = 'w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-navy'
  const label = 'block text-xs font-semibold text-gray-600 mb-1'

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-navy">{tx('Adoration')}</h2>
          <p className="text-xs text-gray-500 mt-0.5">{tx('Set up holy hours, weekly, monthly or one time. Parishioners sign up on the parish page under Events, and "Notify the parish" sends everyone a notification.')}</p>
        </div>
        {!form && (
          <button type="button" onClick={() => setForm(EMPTY)}
            className="flex items-center gap-1.5 bg-navy text-white text-sm font-semibold px-4 py-2 rounded-xl hover:bg-navy/90 min-h-[40px] flex-shrink-0">
            <PlusIcon className="w-4 h-4" aria-hidden="true" />{' '}{tx('New schedule')}
          </button>
        )}
      </div>

      {form && (
        <form onSubmit={save} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-4">
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={tx('Schedule type')}>
            {[['weekly', 'Weekly', 'Same hours every week'], ['monthly', 'Monthly', 'e.g. First Friday, or the 15th'], ['once', 'One time', 'A single date']].map(([v, t, d]) => (
              <button key={v} type="button" role="radio" aria-checked={form.kind === v} onClick={() => setForm(f => ({ ...f, kind: v }))}
                className={`text-left rounded-xl border px-3 py-2.5 ${form.kind === v ? 'border-navy bg-navy/5' : 'border-gray-200'}`}>
                <span className="block text-sm font-semibold text-navy">{tx(t)}</span>
                <span className="block text-xs text-gray-500">{tx(d)}</span>
              </button>
            ))}
          </div>
          {form.kind === 'monthly' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={tx('Repeats by')}>
                {[['weekday', 'By weekday', 'e.g. First Friday'], ['date', 'By date', 'e.g. the 15th']].map(([v, t, d]) => (
                  <button key={v} type="button" role="radio" aria-checked={form.month_mode === v} onClick={() => setForm(f => ({ ...f, month_mode: v }))}
                    className={`text-left rounded-xl border px-3 py-2 ${form.month_mode === v ? 'border-navy bg-navy/5' : 'border-gray-200'}`}>
                    <span className="block text-sm font-semibold text-navy">{tx(t)}</span>
                    <span className="block text-xs text-gray-500">{tx(d)}</span>
                  </button>
                ))}
              </div>
              {form.month_mode === 'weekday' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={label} htmlFor="ad-wom">{tx('Which')}</label>
                    <select id="ad-wom" className={input} value={form.week_of_month} onChange={set('week_of_month')}>
                      {WEEKS_OF_MONTH.map(([n, t]) => <option key={n} value={n}>{tx(t)}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={label} htmlFor="ad-mday">{tx('Day')}</label>
                    <select id="ad-mday" className={input} value={form.weekday} onChange={set('weekday')}>
                      {WEEKDAYS.map((d, i) => <option key={d} value={i}>{tx(d)}</option>)}
                    </select>
                  </div>
                </div>
              ) : (
                <div>
                  <label className={label} htmlFor="ad-dom">{tx('Day of the month')}</label>
                  <select id="ad-dom" className={input} value={form.day_of_month} onChange={set('day_of_month')}>
                    {Array.from({ length: 31 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}
                  </select>
                  {Number(form.day_of_month) > 28 && <p className="text-xs text-gray-500 mt-1">{tx('In shorter months, it falls on the last day of the month.')}</p>}
                </div>
              )}
            </div>
          )}
          <div>
            <label className={label} htmlFor="ad-title">{tx('Title')}</label>
            <input id="ad-title" className={input} maxLength={80} value={form.title} onChange={set('title')} />
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(6rem,1fr))] gap-3">
            {form.kind !== 'monthly' && <div>
              {form.kind === 'weekly' ? (<>
                <label className={label} htmlFor="ad-day">{tx('Day')}</label>
                <select id="ad-day" className={input} value={form.weekday} onChange={set('weekday')}>
                  {WEEKDAYS.map((d, i) => <option key={d} value={i}>{tx(d)}</option>)}
                </select>
              </>) : (<>
                <label className={label} htmlFor="ad-date">{tx('Date')}</label>
                <input id="ad-date" type="date" className={input} min={today()} value={form.on_date} onChange={set('on_date')} required />
              </>)}
            </div>}
            <div>
              <label className={label} htmlFor="ad-start">{tx('Starts')}</label>
              <input id="ad-start" type="time" step="900" className={input} value={form.start_time} onChange={set('start_time')} required />
            </div>
            <div>
              <label className={label} htmlFor="ad-end">{tx('Ends')}</label>
              <input id="ad-end" type="time" step="900" className={input} value={form.end_time} onChange={set('end_time')} required />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label} htmlFor="ad-slot">{tx('Sign-up slots')}</label>
              <select id="ad-slot" className={input} value={form.slot_minutes} onChange={set('slot_minutes')}>
                <option value="60">{tx('1 hour')}</option>
                <option value="30">{tx('30 minutes')}</option>
                <option value="15">{tx('15 minutes')}</option>
              </select>
            </div>
            <div>
              <label className={label} htmlFor="ad-cap">{tx('Adorers per slot')}</label>
              <input id="ad-cap" type="number" min="1" max="20" className={input} value={form.capacity} onChange={set('capacity')} required />
            </div>
          </div>
          <div>
            <label className={label} htmlFor="ad-loc">{tx('Where (optional)')}</label>
            <input id="ad-loc" className={input} maxLength={120} placeholder={tx('e.g. Adoration chapel')} value={form.location} onChange={set('location')} />
          </div>
          <div>
            <label className={label} htmlFor="ad-notes">{tx('Notes for adorers (optional)')}</label>
            <textarea id="ad-notes" rows={2} className={input} maxLength={500} placeholder={tx('e.g. Use the side door after 6pm')} value={form.notes} onChange={set('notes')} />
          </div>
          <p className="text-xs text-gray-500">{tx('An end time of 12:00 AM means until midnight.')}</p>
          <div className="flex gap-3">
            <button type="button" onClick={() => setForm(null)} className="flex-1 min-h-[44px] border border-gray-200 rounded-xl text-sm font-semibold text-gray-600">{tx('Cancel')}</button>
            <button type="submit" disabled={saving} className="flex-1 min-h-[44px] bg-gold text-navy rounded-xl text-sm font-bold disabled:opacity-60">
              {saving ? tx('Saving…') : tx('Add schedule')}
            </button>
          </div>
        </form>
      )}

      {loading ? null : !schedules.length && !form ? (
        <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center">
          <SunIcon className="w-10 h-10 text-gold/60 mx-auto mb-3" aria-hidden="true" />
          <p className="text-sm text-navy font-semibold">{tx('No adoration scheduled')}</p>
          <p className="text-xs text-gray-500 mt-1">{tx('Add a weekly or monthly holy hour schedule, or a one-time adoration, and parishioners can sign up for slots.')}</p>
        </div>
      ) : schedules.map(s => {
        const slots = adorationSlots(s)
        const date = dateFor(s)
        const empty = slots.filter(sl => !(counts[key(s.id, date, sl.index)] > 0)).length
        return (
          <section key={s.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-50 flex items-start gap-3">
              <div className="flex-1 min-w-0">
                <h3 className="font-bold text-navy text-sm">{s.title}</h3>
                <p className="text-xs text-gray-500 mt-0.5">{when(s)}{s.location ? ` · ${s.location}` : ''}</p>
                <p className={`text-xs mt-1 font-semibold ${empty ? 'text-amber-700' : 'text-green-700'}`}>
                  {dayLabel(date)}: {empty ? tx('{{empty}} of {{total}} slots have nobody yet', { empty, total: slots.length }) : tx('Every slot is covered')}
                </p>
              </div>
              {onAnnounce && (
                <button
                  type="button"
                  onClick={() => onAnnounce(announcement(s))}
                  className="flex items-center gap-1.5 text-xs font-bold bg-gold text-navy rounded-lg px-3 min-h-[40px] hover:bg-gold/90 flex-shrink-0"
                >
                  <MegaphoneIcon className="w-4 h-4" aria-hidden="true" />
                  {tx('Notify the parish')}
                </button>
              )}
              <ConfirmDeleteButton
                title={tx('Delete this schedule?')}
                message={tx("Everyone's sign-ups for it will be removed. This can't be undone.")}
                aria-label={`Delete ${s.title}`}
                onConfirm={() => remove(s)}
                className="text-gray-400 hover:text-red-600 p-1"
              >
                <TrashIcon className="w-5 h-5" aria-hidden="true" />
              </ConfirmDeleteButton>
            </div>
            {!s.on_date && <div className="px-4 pt-3"><WeekPicker s={s} value={date} onChange={(d) => pickDate(s, d)} /></div>}
            <ul className="divide-y divide-gray-50">
              {slots.map(sl => {
                const names = people[key(s.id, date, sl.index)] ?? []
                return (
                  <li key={sl.index} className="px-4 py-2 flex items-center gap-3 text-sm">
                    <span className="w-36 flex-shrink-0 text-gray-600">{formatClock(sl.start)} – {formatClock(sl.end)}</span>
                    <span className={`flex-1 min-w-0 truncate ${names.length ? 'text-navy' : 'text-amber-700'}`}>
                      {names.length ? names.join(', ') : tx('Nobody yet')}
                    </span>
                    <span className="text-xs text-gray-500 flex-shrink-0">{names.length}/{s.capacity}</span>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
