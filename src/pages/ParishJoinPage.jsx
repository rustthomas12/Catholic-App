import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { BuildingLibraryIcon, CheckCircleIcon } from '@heroicons/react/24/outline'
import { useAuth } from '../hooks/useAuth.jsx'
import { useTranslation } from '../utils/i18n'
import { supabase } from '../lib/supabase'
import { needsOnboarding } from '../lib/onboarding'
import { invalidateFollowedParishesCache } from '../hooks/useParish'
import { cleanCode, OAUTH_JOIN_KEY } from '../utils/parishCode'
import { toast } from '../components/shared/Toast'
import LoadingSpinner from '../components/shared/LoadingSpinner'
import { LogoMark } from '../components/shared/Logo'

// /p/:code — the parish's join link and QR code (migration 121 join codes).
// Opens the app when it's installed (app links). Signed in: one tap joins.
// New here: sign-up with the code filled in, so the parish becomes home.
export default function ParishJoinPage() {
  const { code: raw } = useParams()
  const code = cleanCode(raw || '')
  const { t } = useTranslation('auth')
  const { user, profile, updateProfile, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const [parish, setParish] = useState(undefined) // undefined loading, null not found
  const [following, setFollowing] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    supabase.from('parishes').select('id, name, city, state').eq('join_code', code).maybeSingle()
      .then(({ data }) => { if (live) setParish(data ?? null) })
    return () => { live = false }
  }, [code])

  useEffect(() => {
    document.title = parish?.name ? `Join ${parish.name} | inFold` : 'Join your parish | inFold'
  }, [parish?.name])

  useEffect(() => {
    if (!user || !parish) return
    supabase.from('parish_follows').select('parish_id').eq('user_id', user.id).eq('parish_id', parish.id).maybeSingle()
      .then(({ data }) => setFollowing(!!data))
  }, [user, parish])

  async function join() {
    // Without the profile we can't tell if they already have a home parish,
    // and would replace it
    if (!profile) return
    setBusy(true)
    const { error } = await supabase.from('parish_follows').upsert({ parish_id: parish.id, user_id: user.id }, { onConflict: 'parish_id,user_id' })
    if (error) { setBusy(false); toast.error(t('auth:pj.failed', "Couldn't join that parish. Please try again.")); return }
    if (!profile.parish_id) await updateProfile({ parish_id: parish.id })
    invalidateFollowedParishesCache()
    setBusy(false)
    // New here: onboarding shows the parish and offers its notifications
    navigate(needsOnboarding(profile) ? '/onboarding' : `/parish/${parish.id}`, { replace: true })
  }

  // Back from Apple / Google after choosing this parish on the sign-up form:
  // join without asking again
  const autoJoined = useRef(false)
  useEffect(() => {
    if (autoJoined.current || !user || !profile || !parish) return
    let chosen = null
    try { chosen = sessionStorage.getItem(OAUTH_JOIN_KEY); sessionStorage.removeItem(OAUTH_JOIN_KEY) } catch { /* storage blocked */ }
    if (chosen !== code) return
    autoJoined.current = true
    join()
  }, [user, profile, parish, code]) // eslint-disable-line react-hooks/exhaustive-deps

  if (parish === undefined || authLoading) return <LoadingSpinner fullPage />

  return (
    <div className="min-h-screen bg-cream flex flex-col items-center justify-center px-4 py-12">
      <LogoMark className="w-14 h-14 rounded-2xl shadow-md mb-6" />
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-md p-6 text-center">
        {!parish ? (
          <>
            <h1 className="text-xl font-bold text-navy">{t('auth:pj.not_found', "That parish link doesn't work")}</h1>
            <p className="text-sm text-gray-500 mt-2">{t('auth:pj.not_found_body', 'Check the code with your parish office, or find your parish by ZIP code after you sign in.')}</p>
            <Link to={user ? '/' : '/signup'} className="mt-5 inline-flex items-center justify-center w-full min-h-[48px] rounded-xl bg-navy text-white font-bold">
              {user ? t('auth:pj.go_home', 'Go to inFold') : t('auth:pj.sign_up', 'Create your account')}
            </Link>
          </>
        ) : (
          <>
            <div className="w-14 h-14 mx-auto rounded-2xl bg-lightbg flex items-center justify-center">
              <BuildingLibraryIcon className="w-7 h-7 text-navy" aria-hidden="true" />
            </div>
            <p className="text-xs font-semibold uppercase tracking-widest text-gold-deep mt-4">{t('auth:pj.join_on', 'Join your parish on inFold')}</p>
            <h1 className="text-2xl font-bold text-navy mt-1">{parish.name}</h1>
            {parish.city && <p className="text-sm text-gray-500">{[parish.city, parish.state].filter(Boolean).join(', ')}</p>}
            <p className="text-sm text-gray-600 mt-3">{t('auth:pj.why', 'Announcements, events, Mass times and your parish community, in one place.')}</p>
            {user ? (
              following ? (
                <>
                  <p className="mt-5 text-sm text-green-800 flex items-center justify-center gap-1"><CheckCircleIcon className="w-5 h-5" aria-hidden="true" /> {t('auth:pj.already', "You're already following this parish.")}</p>
                  <Link to={`/parish/${parish.id}`} className="mt-3 inline-flex items-center justify-center w-full min-h-[48px] rounded-xl bg-navy text-white font-bold">
                    {t('auth:pj.open', 'Open the parish')}
                  </Link>
                </>
              ) : (
                <button type="button" onClick={join} disabled={busy || !profile}
                  className="mt-5 w-full min-h-[48px] rounded-xl bg-gold text-navy font-bold disabled:opacity-60">
                  {busy ? t('auth:pj.joining', 'Joining…') : t('auth:pj.join', 'Join {{name}}', { name: parish.name })}
                </button>
              )
            ) : (
              <>
                <Link to={`/signup?code=${code}`} className="mt-5 inline-flex items-center justify-center w-full min-h-[48px] rounded-xl bg-gold text-navy font-bold">
                  {t('auth:pj.create', 'Create your free account')}
                </Link>
                <Link to={`/login?returnUrl=${encodeURIComponent(`/p/${code}`)}`} className="mt-2 inline-flex items-center justify-center w-full min-h-[44px] text-sm font-semibold text-navy">
                  {t('auth:pj.have_account', 'I already have an account')}
                </Link>
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
