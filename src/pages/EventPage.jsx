import { useCallback, useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { format, isSameDay } from 'date-fns'
import { es } from 'date-fns/locale'
import { useTranslation } from 'react-i18next'
import { ClockIcon, MapPinIcon } from '@heroicons/react/24/outline'
import { supabase } from '../lib/supabase'
import { sourceOf } from '../hooks/useMyUpcomingEvents'
import { isEventOver } from '../utils/events'
import TopBar from '../components/shared/TopBar'
import LinkedText from '../components/shared/LinkedText'
import LoadingSpinner from '../components/shared/LoadingSpinner'
import EventRsvpButtons from '../components/shared/EventRsvpButtons'
import EventOrganizerCard from '../components/events/EventOrganizerCard'
import EventSignupSheet from '../components/events/EventSignupSheet'

// /event/:id: everything about one event. Cards, reminders and alerts open it.
export default function EventPage() {
  const { t, i18n } = useTranslation()
  const { id } = useParams()
  const [event, setEvent] = useState(undefined) // undefined: loading, null: not there
  const [failed, setFailed] = useState(false)

  const load = useCallback(() => {
    setFailed(false)
    return supabase.from('events')
      .select(`id, title, description, start_time, end_time, location,
        parish:parishes!parish_id(id, name), group:groups!group_id(id, name), org:organizations!org_id(id, name)`)
      .eq('id', id).maybeSingle()
      // 22P02: the link isn't a real event id
      .then(({ data, error }) => { if (error && error.code !== '22P02') setFailed(true); else setEvent(data ?? null) })
  }, [id])
  useEffect(() => { setEvent(undefined); load() }, [load])
  useEffect(() => { document.title = `${event?.title ?? t('common:eventpage.event')} | inFold` }, [event?.title, t])

  if (event === undefined || event === null) {
    return (
      <div className="min-h-screen bg-cream md:pl-60">
        <TopBar title={t('common:eventpage.event')} back />
        {event === undefined && !failed ? <div className="py-16 flex justify-center"><LoadingSpinner /></div> : (
          <div className="flex flex-col items-center gap-3 px-4 py-16 text-center">
            {failed ? (
              <>
                <p className="text-sm text-gray-600">{t('common:eventpage.load_failed')}</p>
                <button type="button" onClick={load} className="bg-navy text-white text-sm font-semibold px-4 min-h-[44px] rounded-xl">{t('common:eventpage.retry')}</button>
              </>
            ) : (
              <>
                <h2 className="text-lg font-bold text-navy">{t('common:eventredirect.this_event_isn_t_available', "This event isn't available")}</h2>
                <p className="text-sm text-gray-600">{t('common:eventredirect.it_may_have_been_cancelled_or', 'It may have been cancelled or deleted.')}</p>
                <Link to="/" className="text-sm font-semibold text-navy underline">{t('common:eventredirect.go_to_your_feed', 'Go to your feed')}</Link>
              </>
            )}
          </div>
        )}
      </div>
    )
  }

  const start = new Date(event.start_time)
  const end = event.end_time ? new Date(event.end_time) : null
  const locale = i18n.language === 'es' ? es : undefined
  const day = (d) => format(d, i18n.language === 'es' ? "EEEE, d 'de' MMMM yyyy" : 'EEEE, MMMM d, yyyy', { locale })
  const source = sourceOf(event)
  const over = isEventOver(event)

  return (
    <div className="min-h-screen bg-cream md:pl-60">
      <TopBar title={t('common:eventpage.event')} titleAs="p" back />
      <article className="max-w-2xl mx-auto md:py-6">
        <div className="bg-white md:rounded-2xl border-b md:border border-gray-100 shadow-sm p-4 sm:p-6">
          {source && (
            <Link to={source.to} className="text-sm text-gray-600 hover:text-navy hover:underline inline-flex items-center min-h-[32px]">{source.label}</Link>
          )}
          <h1 className="text-xl font-bold text-navy leading-snug break-words">{event.title}</h1>
          <div className="mt-3 space-y-2 text-sm text-gray-800">
            <p className="flex items-start gap-2">
              <ClockIcon className="w-5 h-5 text-gray-500 flex-shrink-0" aria-hidden="true" />
              <span>
                <span className="block first-letter:uppercase">{day(start)}</span>
                {format(start, 'h:mm a')}
                {end && (isSameDay(start, end) ? ` – ${format(end, 'h:mm a')}` : ` – ${day(end)}, ${format(end, 'h:mm a')}`)}
              </span>
            </p>
            {event.location && (
              <p className="flex items-start gap-2">
                <MapPinIcon className="w-5 h-5 text-gray-500 flex-shrink-0" aria-hidden="true" />
                <span className="min-w-0 break-words"><LinkedText>{event.location}</LinkedText></span>
              </p>
            )}
          </div>
          {over
            ? <p className="mt-4 text-sm font-semibold text-gray-600">{t('common:eventpage.over')}</p>
            : <EventRsvpButtons eventId={event.id} />}
          <EventOrganizerCard eventId={event.id} over={over} />
          <EventSignupSheet eventId={event.id} over={over} />
          {event.description && (
            <p className="mt-5 pt-4 border-t border-gray-100 text-base text-gray-800 leading-relaxed whitespace-pre-wrap break-words">
              <LinkedText>{event.description}</LinkedText>
            </p>
          )}
        </div>
      </article>
    </div>
  )
}
