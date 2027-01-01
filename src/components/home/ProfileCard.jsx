import { useState } from 'react'
import { Link } from 'react-router-dom'
import { XMarkIcon, UserCircleIcon } from '@heroicons/react/24/outline'
import { useAuth } from '../../hooks/useAuth.jsx'
import { useTranslation } from '../../utils/i18n'
import PushReminder from '../shared/PushReminder'
import { useTourActive } from '../../lib/tour'

// After onboarding (kept short on purpose): what's still missing from your
// profile. Gone once it's filled in, or for good when dismissed. Not on a
// new member's first day, nor during the tour: the first visit already has
// the tour and the parish's welcome.
const storageKey = (uid) => `infold-profile-card-dismissed:${uid}`

export default function ProfileCard({ className = '' }) {
  const { t } = useTranslation('common')
  const { user, profile } = useAuth()
  const [dismissedFor, setDismissedFor] = useState(null)
  const touring = useTourActive()
  const [now] = useState(() => Date.now())
  if (!user || !profile || touring) return null
  const firstDay = profile.created_at && now - new Date(profile.created_at).getTime() < 86400e3
  if (firstDay) return null

  let dismissed = dismissedFor === user.id
  try { dismissed = dismissed || localStorage.getItem(storageKey(user.id)) === '1' } catch { /* private mode */ }

  const missing = [
    !profile.avatar_url && t('home.profile_photo', 'a photo'),
    !profile.full_name?.trim() && t('home.profile_name', 'your name'),
    !profile.username && t('home.profile_username', 'a username'),
    !profile.bio?.trim() && t('home.profile_bio', 'a short bio'),
  ].filter(Boolean)
  // Notifications still off: its own line, under the card or on its own
  const reminder = (
    <PushReminder source="home" className={`rounded-2xl bg-white border border-gray-100 shadow-sm px-4 py-3 ${className}`} />
  )
  if (dismissed) return null
  if (!missing.length) return reminder

  function dismiss() {
    try { localStorage.setItem(storageKey(user.id), '1') } catch { /* private mode */ }
    setDismissedFor(user.id)
  }

  return (<>
    <div className={`flex items-center gap-3 rounded-2xl bg-white border border-gray-100 shadow-sm pl-4 pr-1 py-2 ${className}`}>
      <UserCircleIcon className="w-7 h-7 text-gold-deep flex-shrink-0" aria-hidden="true" />
      <Link to="/settings/profile" className="flex-1 min-w-0 py-1">
        <span className="block text-sm font-bold text-navy">{t('home.profile_title', 'Finish your profile')} →</span>
        <span className="block text-xs text-gray-600">
          {t('home.profile_body', 'Help your parish know you. Still to add: {{list}}.', { list: missing.join(', ') })}
        </span>
      </Link>
      <button type="button" onClick={dismiss} aria-label={t('home.profile_dismiss', 'Hide the profile reminder')}
        className="min-w-[44px] min-h-[44px] flex items-center justify-center text-gray-500 hover:text-navy flex-shrink-0">
        <XMarkIcon className="w-5 h-5" />
      </button>
    </div>
    {reminder}
  </>)
}
