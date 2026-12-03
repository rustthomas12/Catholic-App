import { useState } from 'react'
import { Link } from 'react-router-dom'
import { XMarkIcon, BuildingLibraryIcon } from '@heroicons/react/24/outline'
import { useAuth } from '../../hooks/useAuth.jsx'
import { useTranslation } from '../../utils/i18n'
import { supabase } from '../../lib/supabase'
import { useAdminAccess } from '../../hooks/useAdminAccess'
import { toast } from '../shared/Toast'
import FindParish from '../onboarding/FindParish'
import { invalidateFollowedParishesCache } from '../../hooks/useParish'

// Home banner (replaced the "Welcome, name!" card). Onboarding now covers the
// home parish, so this nudges people to follow more parishes; anyone who
// skipped choosing a parish can find it right here by code or ZIP.
const KEY = 'home_follow_more_dismissed'

export default function FollowMoreBanner({ hasParish, className = '' }) {
  const { t } = useTranslation('common')
  const { user, profile, updateProfile } = useAuth()
  const [dismissed, setDismissed] = useState(() => { try { return localStorage.getItem(KEY) === '1' } catch { return false } })
  const [finding, setFinding] = useState(false)
  const { parishAdminRecords } = useAdminAccess()

  if (dismissed || !user) return null

  function dismiss() {
    try { localStorage.setItem(KEY, '1') } catch { /* private mode */ }
    setDismissed(true)
  }

  async function choose(p) {
    if (!profile?.parish_id) await updateProfile({ parish_id: p.id })
    const { error } = await supabase.from('parish_follows').upsert({ parish_id: p.id, user_id: user.id }, { onConflict: 'parish_id,user_id' })
    if (error) { toast.error(t('auth:pj.failed', "Couldn't join that parish. Please try again.")); return }
    setFinding(false)
    invalidateFollowedParishesCache()
  }

  return (
    <div className={`bg-navy relative overflow-hidden px-4 py-4 ${className}`}>
      <button type="button" aria-label={t('actions.close', 'Close')} onClick={dismiss}
        className="absolute top-1 right-1 text-white/50 hover:text-white min-h-[44px] min-w-[44px] flex items-center justify-center">
        <XMarkIcon className="w-5 h-5" />
      </button>
      <div className="flex items-start gap-3 pr-8">
        <BuildingLibraryIcon className="w-6 h-6 text-gold flex-shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-white font-bold">
            {hasParish ? t('home.follow_more_title', 'Follow more parishes') : t('home.find_parish_title', 'Find your parish')}
          </p>
          <p className="text-white/75 text-sm mt-0.5">
            {hasParish
              ? t('home.follow_more_body', "A parish near work, a shrine you love, where your family goes: follow it and its announcements and events show up here.")
              : t('home.add_parish_body', 'Enter your parish code or ZIP code to see its announcements, events and Mass times here.')}
          </p>
        </div>
      </div>
      {finding ? (
        <div className="mt-3"><FindParish onSelect={choose} /></div>
      ) : (
        <div className="flex gap-2 flex-wrap mt-3">
          {hasParish ? (
            <Link to="/directory" className="bg-gold text-navy text-sm font-semibold px-4 rounded-lg min-h-[40px] flex items-center">
              {t('home.find_parishes', 'Find parishes')}
            </Link>
          ) : (
            <button type="button" onClick={() => setFinding(true)} className="bg-gold text-navy text-sm font-semibold px-4 rounded-lg min-h-[40px]">
              {t('home.find_my_parish', 'Find my parish')}
            </button>
          )}
          {!parishAdminRecords.length && (
            <Link to="/add-parish" className="bg-white/10 border border-white/30 text-white text-sm font-semibold px-4 rounded-lg min-h-[40px] flex items-center hover:bg-white/20">
              {t('home.i_run_a_parish', 'I run a parish')}
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
