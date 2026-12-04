import { tx } from '../utils/tx'
import MeShortcuts from '../components/profile/MeShortcuts'
import ReportModal from '../components/shared/ReportModal'
import { reportContent } from '../lib/reports'
import { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { BuildingLibraryIcon, PencilIcon, ArrowLeftIcon, Cog6ToothIcon, NoSymbolIcon,
  FlagIcon, ChatBubbleLeftRightIcon } from '@heroicons/react/24/outline'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../hooks/useAuth.jsx'
import { useBlockedUsers } from '../hooks/useBlockedUsers'
import { supabase } from '../lib/supabase'
import Avatar from '../components/shared/Avatar'
import Badge from '../components/shared/Badge'
import Button from '../components/shared/Button'
import Modal from '../components/shared/Modal'
import { toast } from '../components/shared/Toast'
import LoadingSpinner from '../components/shared/LoadingSpinner'
import { getCached, setCached } from '../lib/pageCache'
import Feed from '../components/feed/Feed'
import { format } from 'date-fns'
import useGoBack from '../hooks/useGoBack'
import { es as esLocale } from 'date-fns/locale'
import i18n from '../utils/i18n'
import { greetingName } from '../utils/text'
import { useCanPost } from '../hooks/useCanPost'


function ProfileSkeleton() {
  return (
    <div className="animate-pulse">
      <div className="h-32 bg-gray-200 rounded-b-2xl" />
      <div className="px-4 -mt-10 pb-4">
        <div className="w-20 h-20 bg-gray-300 rounded-full mb-3" />
        <div className="h-5 bg-gray-200 rounded w-40 mb-2" />
        <div className="h-4 bg-gray-200 rounded w-28 mb-4" />
        <div className="h-16 bg-gray-200 rounded-xl mb-4" />
        {[1, 2, 3].map(i => (
          <div key={i} className="h-20 bg-gray-200 rounded-xl mb-3" />
        ))}
      </div>
    </div>
  )
}

export default function ProfilePage() {
  const { id } = useParams()
  const { user, profile: currentProfile, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const goBack = useGoBack()

  const [profile, setProfile] = useState(null)
  const [parish, setParish] = useState(null)
  const [postCount, setPostCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  // Determine whose profile to show
  const targetId = id || user?.id

  useEffect(() => {
    // Wait for auth to finish before deciding what to load.
    // On own-profile route (/profile with no id param), targetId = user?.id
    // which starts undefined if the stored user hasn't resolved yet.
    if (authLoading) return

    if (!targetId) {
      // Auth is done and we still have no targetId — not logged in
      setNotFound(true)
      setLoading(false)
      return
    }

    document.title = 'Profile | inFold'
    let cancelled = false
    // Seen this profile before in this session: show it now, refresh quietly
    const cacheKey = `profile:${user?.id ?? 'anon'}:${targetId}`
    const cached = getCached(cacheKey)
    if (cached) {
      setProfile(cached.profile)
      setParish(cached.parish)
      setPostCount(cached.postCount)
      setNotFound(false)
      setLoading(false)
      document.title = `${cached.profile.full_name || 'Profile'} | inFold`
    } else {
      setLoading(true)
      // Clear the previous profile's details so nothing carries over
      // (e.g. a parish shown on a private profile)
      setParish(null)
      setPostCount(0)
    }

    const fetchParish = (parishId) => parishId
      ? supabase.from('parishes').select('id, name, city, state, diocese').eq('id', parishId).single()
      : Promise.resolve({ data: null })
    const fetchCount = () => supabase.from('posts').select('id', { count: 'exact', head: true })
      .eq('author_id', targetId).is('deleted_at', null).eq('is_removed', false)

    async function load() {
      try {
        // get_profile applies profile_visibility: bio and parish are omitted
        // (limited: true) unless the viewer shares a parish, group or org.
        // Your own profile is never limited and its parish is already known,
        // so everything loads in one round trip instead of two.
        const own = targetId === user?.id
        const [profRes, earlyParish, earlyCount] = await Promise.all([
          supabase.rpc('get_profile', { p_id: targetId }),
          own ? fetchParish(currentProfile?.parish_id) : null,
          own ? fetchCount() : null,
        ])
        const { data: p, error } = profRes
        if (cancelled) return

        if (error || !p) { if (!cached) setNotFound(true); return }

        setProfile(p)
        document.title = `${p.full_name || 'Profile'} | inFold`

        if (p.limited) {
          setCached(cacheKey, { profile: p, parish: null, postCount: 0 })
          return
        }

        const [parRes, countRes] = own && p.parish_id === currentProfile?.parish_id
          ? [earlyParish, earlyCount]
          : await Promise.all([fetchParish(p.parish_id), fetchCount()])
        if (cancelled) return

        setParish(parRes.data || null)
        setPostCount(countRes.count || 0)
        setCached(cacheKey, { profile: p, parish: parRes.data || null, postCount: countRes.count || 0 })
      } catch (err) {
        console.error('[ProfilePage] load error:', err)
        setNotFound(true)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => { cancelled = true }
  }, [targetId, authLoading]) // eslint-disable-line react-hooks/exhaustive-deps -- user/currentProfile are read once per profile

  const isOwnProfile = user?.id === targetId
  const canPost = useCanPost()
  // /profile with no id is the Me tab
  const isMeTab = !id
  const { t } = useTranslation(['feed', 'common'])
  const { isBlocked, block, unblock } = useBlockedUsers()
  const [showBlockModal, setShowBlockModal] = useState(false)
  const [showReportModal, setShowReportModal] = useState(false)
  const [blockLoading, setBlockLoading] = useState(false)
  const blocked = isBlocked(targetId)

  async function handleBlockToggle() {
    const name = profile?.full_name || tx('Parish Member')
    setBlockLoading(true)
    const { error } = blocked ? await unblock(targetId) : await block(targetId)
    setBlockLoading(false)
    setShowBlockModal(false)
    if (error) toast.error(t('common:status.error'))
    else if (!blocked) toast.success(t('feed:post.blocked', { name }))
  }

  if (loading) return (
    <div className="min-h-screen bg-cream md:pl-60">
      <div className="max-w-2xl mx-auto pb-20">
        <ProfileSkeleton />
      </div>
    </div>
  )

  if (notFound) return (
    <div className="min-h-screen bg-cream flex flex-col items-center justify-center gap-4 px-4 md:pl-60">
      <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center">
        <svg className="w-10 h-10 text-gray-300" fill="currentColor" viewBox="0 0 24 24">
          <path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z"/>
        </svg>
      </div>
      <h1 className="text-lg font-bold text-navy">{tx('Profile not found')}</h1>
      <p className="text-gray-500 text-sm text-center">{tx('This user does not exist or has been removed.')}</p>
      <Button variant="secondary" onClick={goBack}>
        <ArrowLeftIcon className="w-4 h-4" />{' '}{tx('Go back')}
      </Button>
    </div>
  )

  if (profile?.deleted_at) return (
    <div className="min-h-screen bg-cream flex flex-col items-center justify-center gap-3 px-4 md:pl-60">
      <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center">
        <svg className="w-10 h-10 text-gray-300" fill="currentColor" viewBox="0 0 24 24">
          <path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z"/>
        </svg>
      </div>
      <p className="text-navy font-semibold">{tx('[Account removed]')}</p>
      <p className="text-gray-500 text-sm">{tx('This account is no longer available.')}</p>
    </div>
  )

  const vocLabels = { single: 'Single', married: 'Married', religious: 'Religious', ordained: 'Ordained' }

  return (
    <div className="min-h-screen bg-cream md:pl-60">
      <div className="max-w-2xl mx-auto pb-24">

        {/* Header */}
        <div className="relative">
          {/* Back button (mobile) — not on the Me tab itself, which is a tab root */}
          {!isMeTab && (
            <button aria-label={tx('Back')} onClick={goBack}
              className="absolute top-3 left-3 z-10 w-11 h-11 bg-white/80 backdrop-blur rounded-full flex items-center justify-center shadow-sm md:hidden">
              <ArrowLeftIcon className="w-5 h-5 text-navy" />
            </button>
          )}

          {/* Edit + Settings buttons */}
          {isOwnProfile && (
            <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
              <Link to="/settings/profile"
                className="flex items-center gap-1.5 bg-white/90 backdrop-blur text-navy text-sm font-medium px-3.5 min-h-[44px] rounded-full shadow-sm hover:bg-white transition-colors">
                <PencilIcon className="w-4 h-4" />
                {tx('Edit profile')}
              </Link>
              <Link to="/settings"
                className="flex items-center justify-center w-11 h-11 bg-white/90 backdrop-blur text-navy rounded-full shadow-sm hover:bg-white transition-colors"
                aria-label={tx('Settings')}>
                <Cog6ToothIcon className="w-6 h-6" />
              </Link>
            </div>
          )}

          {/* Block / unblock (other people's profiles) */}
          {!isOwnProfile && user && (
            <div className="absolute top-4 right-4 z-10 flex gap-2">
              {!blocked && !profile?.deleted_at && (
                <Link
                  to={`/messages?to=${targetId}`}
                  className="flex items-center gap-1.5 bg-white/90 backdrop-blur text-sm font-medium px-3 py-1.5 min-h-[36px] rounded-full shadow-sm hover:bg-white transition-colors text-navy"
                >
                  <ChatBubbleLeftRightIcon className="w-4 h-4" aria-hidden="true" />
                  {tx('Message')}
                </Link>
              )}
              <button
                onClick={() => (blocked ? handleBlockToggle() : setShowBlockModal(true))}
                disabled={blockLoading}
                className="flex items-center gap-1.5 bg-white/90 backdrop-blur text-sm font-medium px-3 py-1.5 min-h-[36px] rounded-full shadow-sm hover:bg-white transition-colors disabled:opacity-50 text-red-600"
              >
                <NoSymbolIcon className="w-4 h-4" />
                {blocked ? 'Unblock' : 'Block'}
              </button>
              <button
                type="button"
                onClick={() => setShowReportModal(true)}
                aria-label={tx('Report this person')}
                className="flex items-center justify-center bg-white/90 backdrop-blur w-9 h-9 rounded-full shadow-sm hover:bg-white transition-colors text-navy"
              >
                <FlagIcon className="w-4 h-4" />
              </button>
              <ReportModal
                isOpen={showReportModal}
                onClose={() => setShowReportModal(false)}
                title={tx('Report this person')}
                onSubmit={(reason, notes) => reportContent('profile', targetId, reason, notes)}
              />
            </div>
          )}

          {/* Banner gradient */}
          <div className="h-28 bg-gradient-to-b from-navy to-navy/60 rounded-b-none" />

          {/* Avatar + info */}
          <div className="px-4 -mt-10 pb-4">
            <Avatar
              src={profile.avatar_url}
              name={profile.full_name}
              size="xl"
              isVerifiedClergy={profile.is_verified_clergy}
            />

            <div className="mt-2 flex flex-wrap items-center gap-2">
              {profile.is_verified_clergy && <Badge variant="clergy" />}
            </div>

            <h1 className="text-xl font-bold text-navy mt-1">{profile.full_name || tx('Parish Member')}</h1>
            {profile.username && (
              <p className="text-sm text-gray-500 font-medium">@{profile.username}</p>
            )}

            {parish && (
              <Link to={`/parish/${parish.id}`} className="flex items-center gap-1 mt-1 text-sm text-navy hover:underline">
                <BuildingLibraryIcon className="w-4 h-4 text-gray-500 flex-shrink-0" />
                <span>{parish.name}</span>
              </Link>
            )}

            <div className="flex flex-wrap items-center gap-3 mt-1">
              {profile.vocation_state && (
                <span className="text-sm text-gray-500">{vocLabels[profile.vocation_state]}</span>
              )}
              <span className="text-sm text-gray-500">
                {t('common:profile.member_since', 'Member since {{date}}', { date: format(new Date(profile.created_at), 'MMMM yyyy', i18n.language === 'es' ? { locale: esLocale } : undefined) })}
              </span>
            </div>
          </div>
        </div>

        <div className="px-4 flex flex-col gap-4">
          {profile.limited && (
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 text-center">
              <p className="text-sm font-semibold text-navy mb-1">{tx('This profile is private')}</p>
              <p className="text-xs text-gray-500 leading-relaxed">
                {greetingName(profile.full_name) || tx('This member')}{' '}{tx('shares their profile with people in the same parish, group or organization.')}
              </p>
            </div>
          )}

          {/* Bio */}
          {profile.limited ? null : profile.bio ? (
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
              <p className="text-navy text-sm leading-relaxed">{profile.bio}</p>
            </div>
          ) : isOwnProfile ? (
            <Link to="/settings/profile"
              className="block bg-white rounded-xl border border-dashed border-gray-200 p-4 text-center text-sm text-gray-500 hover:border-navy hover:text-navy transition-colors">
              {tx('+ Add a bio')}
            </Link>
          ) : null}

          {/* Stats row */}
          {!profile.limited && (
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 grid grid-cols-3 divide-x divide-gray-100">
            <div className="text-center px-2">
              <p className="text-lg font-bold text-navy">{postCount}</p>
              <p className="text-xs text-gray-500">{t('common:profile.posts', 'Posts')}</p>
            </div>
            <div className="text-center px-2">
              <p className="text-xs font-semibold text-navy truncate px-1">{parish?.name || '—'}</p>
              <p className="text-xs text-gray-500">{t('common:profile.parish', 'Parish')}</p>
            </div>
            <div className="text-center px-2">
              <p className="text-xs font-semibold text-navy">{format(new Date(profile.created_at), 'MMM yyyy', i18n.language === 'es' ? { locale: esLocale } : undefined)}</p>
              <p className="text-xs text-gray-500">{t('common:profile.since', 'Since')}</p>
            </div>
          </div>
          )}

          {isOwnProfile && <MeShortcuts />}

          {/* Posts feed */}
          {profile.limited ? null : blocked ? (
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center text-sm text-gray-500">
              {tx('You blocked this account. Their posts are hidden.')}
            </div>
          ) : (
          <div className="-mx-4">
            <h2 className="text-base font-bold text-navy px-4 mb-3">{t('common:profile.posts', 'Posts')}</h2>
            <Feed
              userId={targetId}
              showCreatePost={false}
              emptyMessage={
                isOwnProfile && canPost === false
                  ? t('feed:profile_empty.nowhere_title', 'Join a parish or group to post')
                  : isOwnProfile
                  ? t('feed:profile_empty.own_title', 'Share your first post')
                  : profile.full_name
                    ? t('feed:profile_empty.other_title', '{{name}} hasn\'t posted yet', { name: profile.full_name })
                    : t('feed:profile_empty.other_title_anon', 'No posts yet')
              }
              emptySubtext={
                isOwnProfile && canPost === false
                  ? t('feed:profile_empty.nowhere_body', "Posts go to a parish, group or organization, so you'll need to follow your parish or join a group first.")
                  : isOwnProfile
                  ? t('feed:profile_empty.own_body', 'Share a thought, reflection, or prayer with your community')
                  : ''
              }
              emptyAction={
                isOwnProfile && canPost === false
                  ? { label: t('feed:profile_empty.find_parish', 'Find my parish'), onClick: () => navigate('/directory') }
                  : isOwnProfile
                  ? { label: t('feed:profile_empty.own_action', 'Create a post'), onClick: () => navigate('/') }
                  : null
              }
            />
          </div>
          )}
        </div>
      </div>

      <Modal
        isOpen={showBlockModal}
        onClose={() => setShowBlockModal(false)}
        title={t('feed:post.block_title', { name: profile?.full_name || 'Parish Member' })}
      >
        <p className="text-sm text-gray-500 mb-4">{t('feed:post.block_body')}</p>
        <div className="flex gap-3">
          <button
            onClick={() => setShowBlockModal(false)}
            className="flex-1 border border-gray-200 text-navy rounded-lg py-2.5 text-sm font-medium min-h-[44px]"
          >
            {t('common:actions.cancel')}
          </button>
          <button
            onClick={handleBlockToggle}
            disabled={blockLoading}
            className="flex-1 bg-red-600 text-white rounded-lg py-2.5 text-sm font-semibold min-h-[44px] disabled:opacity-50"
          >
            {t('feed:post.block_confirm')}
          </button>
        </div>
      </Modal>
    </div>
  )
}
