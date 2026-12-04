import { useRsvp } from '../../hooks/useRsvp'
import { useAuth } from '../../hooks/useAuth.jsx'
import { useTranslation } from 'react-i18next'

const BUTTONS = [
  { value: 'yes',   label: 'rsvp.going', activeClass: 'bg-green-700 text-white border-green-700' },
  { value: 'maybe', label: 'rsvp.maybe', activeClass: 'bg-yellow-400 text-navy border-yellow-400' },
  { value: 'no',    label: 'rsvp.cant',  activeClass: 'bg-gray-600 text-white border-gray-600' },
]

export default function EventRsvpButtons({ eventId, showCount = true }) {
  const { t } = useTranslation('common')
  const { user } = useAuth()
  const { myRsvp, rsvpCount, loading, respond } = useRsvp(eventId)

  if (!user || !eventId) return null

  return (
    <div className="flex items-center gap-2 mt-3 flex-wrap">
      {BUTTONS.map(btn => (
        <button
          key={btn.value}
          onClick={() => respond(btn.value)}
          disabled={loading}
          aria-pressed={myRsvp === btn.value}
          className={`
            text-sm font-medium px-3.5 min-h-[40px] rounded-full border transition-colors
            ${myRsvp === btn.value
              ? btn.activeClass
              : 'bg-white text-gray-600 border-gray-300 hover:border-navy hover:text-navy'
            }
          `}
        >
          {t(btn.label)}
        </button>
      ))}
      {showCount && rsvpCount > 0 && (
        <span className="text-xs text-gray-500">
          {t('rsvp.count', { count: rsvpCount })}
        </span>
      )}
    </div>
  )
}
