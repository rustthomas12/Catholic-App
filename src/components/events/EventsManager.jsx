import { useCallback, useEffect, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CalendarDaysIcon, MapPinIcon, PlusIcon } from '@heroicons/react/24/outline'
import { supabase } from '../../lib/supabase'
import { toast } from '../shared/Toast'
import LoadingSpinner from '../shared/LoadingSpinner'
import EventRsvpButtons from '../shared/EventRsvpButtons'
import EventForm from './EventForm'
import EventAdminActions from './EventAdminActions'

function AttendeeList({ eventId }) {
  const { t } = useTranslation('common')
  const [attendees, setAttendees] = useState(null)
  useEffect(() => {
    supabase.from('event_rsvps').select('response, profiles(id, full_name)').eq('event_id', eventId)
      .then(({ data }) => setAttendees((data ?? []).filter(a => a.profiles)))
  }, [eventId])

  if (!attendees) return <p className="text-xs text-gray-500 mt-2">{t('status.loading')}</p>
  if (!attendees.length) return <p className="text-xs text-gray-500 mt-2">{t('rsvp.none')}</p>
  return (
    <div className="mt-3 border-t border-gray-100 pt-3 space-y-2">
      {[['yes', 'rsvp.going', 'text-green-700'], ['maybe', 'rsvp.maybe', 'text-yellow-800'], ['no', 'rsvp.cant', 'text-gray-600']].map(([value, label, color]) => {
        const people = attendees.filter(a => a.response === value)
        return people.length > 0 && (
          <div key={value}>
            <p className={`text-xs font-semibold mb-1 ${color}`}>{t(label)} ({people.length})</p>
            {people.map(a => <p key={a.profiles.id} className="text-xs text-gray-700 pl-2">{a.profiles.full_name}</p>)}
          </div>
        )
      })}
    </div>
  )
}

// The Events tab of the parish and organization dashboards.
// target: { parish_id } or { org_id }
export default function EventsManager({ target }) {
  const { t } = useTranslation(['groups', 'common'])
  const [column, id] = Object.entries(target)[0]
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(null) // 'new' | event id
  const [openRsvpId, setOpenRsvpId] = useState(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('events')
      .select('id, title, description, start_time, end_time, location, rsvp_count')
      .eq(column, id)
      .order('start_time', { ascending: false })
      .limit(100)
    if (error) toast.error(t('common:status.error'))
    else setEvents(data ?? [])
    setLoading(false)
  }, [column, id, t])
  useEffect(() => { load() }, [load])

  const done = () => { setEditing(null); load() }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-navy">{t('groups:tab_events')}</h2>
        <button type="button" onClick={() => setEditing('new')}
          className="flex items-center gap-1.5 bg-navy text-white text-sm font-semibold px-4 min-h-[44px] rounded-xl hover:bg-navy/90 transition-colors">
          <PlusIcon className="w-4 h-4" />
          {t('groups:new_event')}
        </button>
      </div>

      {editing === 'new' && <EventForm target={target} onSaved={done} onCancel={() => setEditing(null)} />}

      {loading ? <LoadingSpinner /> : events.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center">
          <CalendarDaysIcon className="w-8 h-8 text-gray-200 mx-auto mb-2" />
          <p className="text-gray-500 text-sm">{t('groups:no_events')}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {events.map(ev => editing === ev.id ? (
            <EventForm key={ev.id} event={ev} onSaved={done} onCancel={() => setEditing(null)} />
          ) : (
            <div key={ev.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
              <div className="flex items-start justify-between gap-3">
                <Link to={`/event/${ev.id}`} className="flex-1 min-w-0 block">
                  <p className="font-semibold text-navy text-sm hover:underline break-words">{ev.title}</p>
                  <p className="text-xs text-gray-600 mt-0.5">
                    {format(parseISO(ev.start_time), 'EEE, MMM d · h:mm a')}
                    {ev.end_time ? ` – ${format(parseISO(ev.end_time), 'h:mm a')}` : ''}
                  </p>
                  {ev.location && <p className="text-xs text-gray-600 mt-0.5 flex items-center gap-1"><MapPinIcon className="w-3.5 h-3.5 flex-shrink-0" />{ev.location}</p>}
                </Link>
                <EventAdminActions event={ev} onEdit={() => setEditing(ev.id)} onDeleted={load} />
              </div>
              <EventRsvpButtons eventId={ev.id} />
              <button type="button" aria-expanded={openRsvpId === ev.id}
                onClick={() => setOpenRsvpId(openRsvpId === ev.id ? null : ev.id)}
                className="mt-1 min-h-[44px] text-sm font-medium text-gray-600 hover:text-navy transition-colors">
                {openRsvpId === ev.id ? t('common:rsvp.hide') : `${t('common:rsvp.see')}${ev.rsvp_count > 0 ? ` (${ev.rsvp_count})` : ''}`}
              </button>
              {openRsvpId === ev.id && <AttendeeList eventId={ev.id} />}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
