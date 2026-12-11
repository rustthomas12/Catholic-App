import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { BuildingLibraryIcon, UserGroupIcon, BellIcon } from '@heroicons/react/24/outline'
import { useAuth } from '../hooks/useAuth.jsx'
import { queueTour } from '../lib/tour'
import { usePushNotifications } from '../hooks/usePushNotifications'
import { useTranslation } from '../utils/i18n'
import { supabase } from '../lib/supabase'
import Button from '../components/shared/Button'
import LoadingSpinner from '../components/shared/LoadingSpinner'
import { toast } from '../components/shared/Toast'
import { LogoMark } from '../components/shared/Logo'
import { greetingName } from '../utils/text'
import ParishNotOnInfold from '../components/parish/ParishNotOnInfold'
import PushStep from '../components/onboarding/PushStep'
import FindParish from '../components/onboarding/FindParish'
import { invalidateFollowedParishesCache } from '../hooks/useParish'

const PARISH_COLS = 'id, name, city, state'

// Marks each parish with onInfold (plan, trial, sponsorship, diocese plan or
// a claimed team: migration 112). On error, assume it is, so nobody is told
// their active parish is missing.
async function withInfoldFlag(list) {
  if (!list?.length) return list ?? []
  const { data, error } = await supabase.rpc('parishes_on_infold', { p_ids: list.map(p => p.id) })
  const on = new Set(error ? list.map(p => p.id) : (data ?? []))
  return list.map(p => ({ ...p, onInfold: on.has(p.id) }))
}
const onInfold = (p) => !!p?.onInfold

export default function OnboardingPage() {
  useEffect(() => { document.title = 'Welcome | inFold' }, [])
  const { t } = useTranslation('auth')
  const { profile, updateProfile, user } = useAuth()
  const navigate = useNavigate()

  // Short on purpose: pick your parish, turn on notifications, then the
  // parish's groups if it has any. Readings live on Home; pastors get a link.
  const firstName = greetingName(profile?.full_name) || 'Friend'
  const push = usePushNotifications(user?.id)
  const canAskPush = push.isSupported && push.ready && push.permission === 'default' && !push.isSubscribed
  const [pushOffered, setPushOffered] = useState(false) // its step stays counted once shown

  const [step, setStep] = useState('parish')
  const [parish, setParish] = useState(null)
  const [suggestedGroups, setSuggestedGroups] = useState([])
  const [groupsLoading, setGroupsLoading] = useState(false)
  const [joinedGroups, setJoinedGroups] = useState(new Set())
  const [joiningGroup, setJoiningGroup] = useState(null)

  // Load parish if user has one
  useEffect(() => {
    if (profile?.parish_id) {
      supabase.from('parishes').select(PARISH_COLS)
        .eq('id', profile.parish_id).single()
        .then(async ({ data }) => { if (data) setParish((await withInfoldFlag([data]))[0]) })
    }
  }, [profile?.parish_id])

  async function selectParish(p) {
    setParish((await withInfoldFlag([p]))[0])
    // Save to profile and follow
    const { error } = await updateProfile({ parish_id: p.id })
    const { error: followError } = error ? { error } : await supabase.from('parish_follows').upsert(
      { parish_id: p.id, user_id: user.id },
      { onConflict: 'parish_id,user_id' }
    )
    if (followError) { setParish(null); toast.error(t('auth:pj.failed', "Couldn't join that parish. Please try again.")); return }
    invalidateFollowedParishesCache()
    // Not on inFold yet: the card below asks before contacting the parish
  }

  // The home parish's open groups; the groups step shows only if there are some
  useEffect(() => {
    if (!profile?.parish_id) { setSuggestedGroups([]); return }
    setGroupsLoading(true)
    supabase.from('groups')
      .select('id, name, category, member_count, parish_id')
      .eq('parish_id', profile.parish_id)
      // Private groups need a join request, which this one-tap list can't make
      .eq('is_private', false)
      .limit(6)
      .then(({ data }) => { setSuggestedGroups(data || []); setGroupsLoading(false) })
  }, [profile?.parish_id])
  const steps = ['parish', ...(canAskPush || pushOffered ? ['push'] : []), ...(suggestedGroups.length ? ['groups'] : [])]
  const totalSteps = steps.length
  const stepNumber = steps.indexOf(step) + 1

  function next() {
    if (step === 'parish' && canAskPush && !pushOffered) { setPushOffered(true); setStep('push') }
    else if (step !== 'groups' && suggestedGroups.length) setStep('groups')
    else finish()
  }
  // Skipping the parish still offers notifications once; Skip there leaves
  function skip() {
    if (step === 'parish' && canAskPush && !pushOffered) { setPushOffered(true); setStep('push') }
    else finish()
  }

  async function joinGroup(groupId) {
    if (!profile?.id || joinedGroups.has(groupId)) return
    setJoiningGroup(groupId)
    const { error } = await supabase.from('group_members').insert({ group_id: groupId, user_id: profile.id, role: 'member' })
    if (!error || error.code === '23505') setJoinedGroups(prev => new Set([...prev, groupId]))
    else toast.error(t('auth:onb.couldn_t_join_that_group_please', "Couldn't join that group. Please try again."))
    setJoiningGroup(null)
  }

  // Saved first: Home sends anyone who hasn't finished onboarding back here,
  // so leaving before the save made Skip need two taps
  const [leaving, setLeaving] = useState(false)
  async function finish() {
    setLeaving(true)
    const { error } = await updateProfile({ onboarding_completed: true })
    setLeaving(false)
    if (error) { toast.error(t('common:status.error', 'Something went wrong')); return }
    // Home opens the guided tour once they land
    queueTour(user?.id || profile?.id)
    navigate('/', { replace: true })
  }

  if (!profile) return <LoadingSpinner fullPage />

  return (
    <div className="min-h-screen bg-cream flex flex-col">
      {/* Skip */}
      <div className="flex justify-end p-4">
        <button onClick={skip} disabled={leaving} className="text-sm text-gray-500 hover:text-navy transition-colors min-h-[44px] px-2 disabled:opacity-50">
          {t('auth:onb.skip', 'Skip')}
        </button>
      </div>

      {/* Progress bar: only when there's more than one step */}
      {totalSteps > 1 && (
        <div className="px-6 pt-1 pb-3">
          <div className="flex items-center gap-2">
            {Array.from({ length: totalSteps }, (_, i) => i + 1).map(n => (
              <div key={n} className={`h-1 flex-1 rounded-full transition-all duration-300 ${n <= stepNumber ? 'bg-gold' : 'bg-gray-200'}`} />
            ))}
          </div>
          <p className="text-xs text-gray-500 mt-1.5 text-right">{t('groups:creategroup.step_of', 'Step {{step}} of {{total}}', { step: stepNumber, total: totalSteps })}</p>
        </div>
      )}

      {/* Content */}
      <div className="flex-1 flex flex-col items-center justify-center px-4 pb-16">
        <div className="w-full max-w-sm">

          {/* ── Welcome + parish ── */}
          {step === 'parish' && (
            <div className="flex flex-col items-center text-center gap-5">
              <LogoMark className="w-16 h-16 rounded-2xl shadow-md" />
              <div>
                <h1 className="text-2xl font-bold text-navy">{t('onboarding.step1_title', { name: firstName })}</h1>
                <p className="text-gray-500 mt-1 text-sm">{t('onboarding.step1_body')}</p>
              </div>

              {parish ? (
                <div className="w-full bg-white rounded-xl shadow-sm border border-gray-100 p-4 text-left">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 bg-lightbg rounded-lg flex items-center justify-center flex-shrink-0">
                      <BuildingLibraryIcon className="w-5 h-5 text-navy" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-navy text-sm truncate">{parish.name}</p>
                      <p className="text-gray-500 text-xs">{[parish.city, parish.state].filter(Boolean).join(', ')}</p>
                      <p className="text-navy text-xs mt-1 font-medium">{t('auth:onb.your_parish', 'Your parish ✓')}</p>
                    </div>
                    <button onClick={() => { setParish(null); updateProfile({ parish_id: null }) }}
                      className="text-xs text-gray-500 hover:text-navy transition-colors px-1 min-h-[44px]">
                      {t('auth:onb.change', 'Change')}
                    </button>
                  </div>
                  {!onInfold(parish) && <ParishNotOnInfold parish={parish} className="mt-3 text-left" />}

                  {push.isSubscribed && (
                    <p className="mt-3 text-xs text-green-800 flex items-center gap-1"><BellIcon className="w-4 h-4" aria-hidden="true" /> {t('auth:onb.push_on', "Notifications are on. You'll hear from your parish.")}</p>
                  )}
                </div>
              ) : (
                <>
                  <FindParish onSelect={selectParish} />
                  <p className="text-xs text-gray-500 text-center -mt-2">{t('auth:onb.optional_you_can_add_this_later', 'Optional — you can add this later')}</p>
                </>
              )}

              <Button variant="gold" fullWidth className="min-h-[52px] text-base font-semibold"
                disabled={groupsLoading || leaving}
                onClick={next}>
                {totalSteps > 1 ? t('onboarding.continue') : t('auth:onb.done', 'Go to inFold')}
              </Button>
            </div>
          )}

          {/* ── Notifications ── */}
          {step === 'push' && <PushStep t={t} parish={parish} push={push} onDone={next} />}

          {/* ── Groups (only when the parish has some) ── */}
          {step === 'groups' && (
            <div className="flex flex-col gap-5">
              <div className="text-center">
                <h1 className="text-2xl font-bold text-navy">{t('onboarding.step2_title')}</h1>
                <p className="text-gray-500 mt-1 text-sm">{t('onboarding.step2_subtitle')}</p>
              </div>
              <div className="flex flex-col gap-3">
                {suggestedGroups.map(g => (
                  <div key={g.id} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 flex items-center gap-3">
                    <div className="w-10 h-10 bg-lightbg rounded-lg flex items-center justify-center flex-shrink-0">
                      <UserGroupIcon className="w-5 h-5 text-navy" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-navy text-sm truncate">{g.name}</p>
                      <p className="text-xs text-gray-500 capitalize">{t(`groups:category_${g.category}`, g.category?.replace('_',' '))} · {g.member_count === 1 ? t('parish:org.members_one', '{{count}} member', { count: 1 }) : t('parish:org.members_other', '{{count}} members', { count: g.member_count || 0 })}</p>
                    </div>
                    <button
                      onClick={() => joinGroup(g.id)}
                      disabled={joinedGroups.has(g.id) || joiningGroup === g.id}
                      className={`text-xs font-semibold px-3 py-1.5 rounded-lg min-h-[36px] transition-colors ${
                        joinedGroups.has(g.id) ? 'bg-gold text-navy cursor-default' : 'bg-navy text-white hover:bg-opacity-90'
                      }`}>
                      {joiningGroup === g.id ? <LoadingSpinner size="sm" /> : joinedGroups.has(g.id) ? t('auth:onb.joined', 'Joined ✓') : t('auth:onb.join', 'Join')}
                    </button>
                  </div>
                ))}
              </div>
              <Button variant="gold" fullWidth className="min-h-[52px] text-base font-semibold" onClick={finish}>
                {t('auth:onb.done', 'Go to inFold')}
              </Button>
              <button onClick={() => setStep('parish')} className="text-sm text-gray-500 hover:text-navy transition-colors text-center py-1 min-h-[44px]">← {t('auth:onb.back', 'Back')}</button>
            </div>
          )}

        </div>
      </div>
    </div>
  )
}
