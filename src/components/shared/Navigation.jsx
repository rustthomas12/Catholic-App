import { tx } from '../../utils/tx'
import { memo, useState, useEffect, useCallback, useRef } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  HomeIcon, UserGroupIcon, MapIcon,
  BellIcon, Cog6ToothIcon, BuildingLibraryIcon,
  BuildingOffice2Icon, ChatBubbleLeftRightIcon,
  ShieldExclamationIcon,
  QuestionMarkCircleIcon,
} from '@heroicons/react/24/outline'
import {
  HomeIcon as HomeIconSolid,
  UserGroupIcon as UserGroupIconSolid,
  BellIcon as BellIconSolid,
  ChatBubbleLeftRightIcon as ChatBubbleLeftRightIconSolid,
  MapIcon as MapIconSolid,
} from '@heroicons/react/24/solid'
import { useAuth } from '../../hooks/useAuth.jsx'
import { useNotifications } from '../../hooks/useNotifications'
import { useAdminAccess } from '../../hooks/useAdminAccess'
import { getLiturgicalSeason } from '../../utils/liturgical'
import Avatar from './Avatar'
import LanguageSwitcher from './LanguageSwitcher'
import { setUnreadDMCount } from '../../lib/dmBadge'
import { supabase } from '../../lib/supabase'
import { LogoLockup } from './Logo'

const PUBLIC_PATHS = [
  '/login', '/signup', '/onboarding',
  '/forgot-password', '/reset-password',
  '/terms', '/privacy', '/policy', '/pitch',
]

function CrossIcon({ solid = false, className = '' }) {
  return (
    <svg viewBox="0 0 24 24" className={`w-6 h-6 ${className}`} fill={solid ? 'currentColor' : 'none'} stroke={solid ? 'none' : 'currentColor'} strokeWidth="1.5">
      {solid
        ? <path d="M10.5 3h3v6h4.5v3H13.5v11h-3V12H6V9h4.5z" />
        : <><path d="M12 4v16M8 8h8" strokeLinecap="round"/></>
      }
    </svg>
  )
}

// ── Desktop sidebar tabs ───────────────────────────────────
const desktopTabs = [
  {
    label: 'nav.home',
    Icon: HomeIcon,
    IconSolid: HomeIconSolid,
    active: (p) => p === '/',
    to: '/',
  },
  {
    label: 'nav.groups',
    Icon: UserGroupIcon,
    IconSolid: UserGroupIconSolid,
    active: (p) => p.startsWith('/groups') || p.startsWith('/group/'),
    to: '/groups',
  },
  {
    label: 'nav.faith',
    Icon: CrossIcon,
    IconSolid: (props) => <CrossIcon solid {...props} />,
    active: (p) => p.startsWith('/faith') || p.startsWith('/saints'),
    to: '/faith',
    isFaith: true,
  },
  {
    label: 'nav.directory',
    Icon: MapIcon,
    IconSolid: MapIconSolid,
    active: (p) => p.startsWith('/directory') || p.startsWith('/parish/'),
    to: '/directory',
  },
  {
    label: 'nav.profile',
    Icon: null,
    IconSolid: null,
    active: (p) => p.startsWith('/profile') || p === '/settings/profile',
    to: '/profile',
    isProfile: true,
  },
]

// ── Mobile bottom tabs ─────────────────────────────────────
// Home · Groups · Faith · Messages · Alerts · Me
// (Messages used to be reachable only from Home's top bar and the Me menu)
const mobileTabs = [
  {
    label: 'nav.home',
    Icon: HomeIcon,
    IconSolid: HomeIconSolid,
    active: (p) => p === '/',
    to: '/',
  },
  {
    label: 'nav.groups',
    Icon: UserGroupIcon,
    IconSolid: UserGroupIconSolid,
    active: (p) => p.startsWith('/groups') || p.startsWith('/group/'),
    to: '/groups',
  },
  {
    label: 'nav.faith',
    Icon: CrossIcon,
    IconSolid: (props) => <CrossIcon solid {...props} />,
    active: (p) => p.startsWith('/faith') || p.startsWith('/saints'),
    to: '/faith',
    isFaith: true,
  },
  {
    label: 'nav.messages',
    Icon: ChatBubbleLeftRightIcon,
    IconSolid: ChatBubbleLeftRightIconSolid,
    active: (p) => p.startsWith('/messages'),
    to: '/messages',
    isMessages: true,
  },
  {
    label: 'nav.alerts',
    Icon: BellIcon,
    IconSolid: BellIconSolid,
    active: (p) => p === '/notifications',
    to: '/notifications',
    isBell: true,
  },
]

// ── Main Navigation ────────────────────────────────────────
function Navigation() {
  const location = useLocation()
  const navigate = useNavigate()
  const { isAuthenticated, profile, user, signOut } = useAuth()
  const { unreadCount, loading: alertsLoading } = useNotifications()
  const { isPlatformAdmin, parishAdminRecords, orgAdminRecords, dioceseAdminRecords } = useAdminAccess()
  const season = getLiturgicalSeason()
  const { t } = useTranslation('common')
  const [unreadDMs, setUnreadDMs] = useState(0)

  // Unread DM badge: recount on navigation, when a thread is read,
  // and when a new message arrives.
  const recountDMs = useCallback(() => {
    if (!user) { setUnreadDMs(0); setUnreadDMCount(0); return }
    supabase
      .from('direct_messages')
      .select('id', { count: 'exact', head: true })
      .eq('recipient_id', user.id)
      .eq('is_read', false)
      .then(({ count }) => { setUnreadDMs(count ?? 0); setUnreadDMCount(count ?? 0) })
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { recountDMs() }, [recountDMs, location.pathname])
  // Also on a new alert (every message brings one) — the direct_messages
  // channel below can go quiet in a tab left open for hours. Only when the
  // count goes up after the first load: the alerts arriving at startup used
  // to recount a second time.
  const lastAlerts = useRef(null)
  useEffect(() => {
    if (alertsLoading) return
    if (lastAlerts.current !== null && unreadCount > lastAlerts.current) recountDMs()
    lastAlerts.current = unreadCount
  }, [alertsLoading, unreadCount, recountDMs])

  // One realtime channel per mount (unique name — re-using a name returns the
  // already-subscribed channel and .on() then throws).
  useEffect(() => {
    if (!user) return
    const suffix = Math.random().toString(36).slice(2)
    window.addEventListener('infold:dms-read', recountDMs)
    const onVisible = () => { if (document.visibilityState === 'visible') recountDMs() }
    document.addEventListener('visibilitychange', onVisible)
    const channel = supabase
      .channel(`dm_badge_${user.id}_${suffix}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'direct_messages',
        filter: `recipient_id=eq.${user.id}`,
      }, recountDMs)
      .subscribe()
    return () => {
      window.removeEventListener('infold:dms-read', recountDMs)
      document.removeEventListener('visibilitychange', onVisible)
      supabase.removeChannel(channel)
    }
  }, [user?.id, recountDMs]) // eslint-disable-line react-hooks/exhaustive-deps

  const isPublic = PUBLIC_PATHS.some(p =>
    location.pathname === p || location.pathname.startsWith(p + '/')
  )
  if (!isAuthenticated || isPublic) return null

  // "Me" is active on your own profile and the places reached from it
  const meActive = (
    location.pathname === '/profile' ||
    (user && location.pathname === `/profile/${user.id}`) ||
    location.pathname.startsWith('/settings') ||
    location.pathname.startsWith('/directory') ||
    location.pathname.startsWith('/parish/') ||
    location.pathname.startsWith('/organizations') ||
    location.pathname.startsWith('/organization/') ||
    location.pathname.startsWith('/org-admin/') ||
    location.pathname.startsWith('/parish-admin/') ||
    location.pathname.startsWith('/admin')
  )

  async function handleSignOut() {
    await signOut()
    navigate('/login', { replace: true })
  }

  return (
    <>
      {/* ── Mobile bottom tab bar ── */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-navy border-t border-white/10 safe-bottom" aria-label={tx('Main')}>
        <div className="flex items-center justify-around h-[64px]">
          {mobileTabs.map((tab) => {
            const active = tab.active(location.pathname)
            const { Icon, IconSolid, label, to, isFaith, isBell, isMessages } = tab
            const badge = isBell ? unreadCount : isMessages ? unreadDMs : 0

            return (
              <Link
                key={to}
                to={to}
                data-tour={`nav-${label.slice(4)}`}
                aria-current={active ? 'page' : undefined}
                className="relative flex flex-col items-center justify-center flex-1 h-full gap-0.5 group"
              >
                <div className="relative flex items-center justify-center">
                  {active ? (
                    <IconSolid className="w-[24px] h-[24px] text-gold" />
                  ) : (
                    <Icon className="w-[24px] h-[24px] text-gray-300 group-hover:text-gray-200 transition-colors" />
                  )}

                  {isFaith && (
                    <span
                      className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full border border-navy"
                      style={{ backgroundColor: season.color }}
                    />
                  )}

                  {badge > 0 && (
                    <span aria-hidden="true" className="absolute -top-1 -right-2 min-w-[18px] h-[18px] px-1 bg-red-600 rounded-full flex items-center justify-center text-white text-[10px] font-bold leading-none">
                      {badge > 9 ? '9+' : badge}
                    </span>
                  )}
                </div>
                <span className={`text-[11px] font-medium ${active ? 'text-gold' : 'text-gray-300'}`}>
                  {t(label)}
                </span>
                {isBell && unreadCount > 0 && <span className="sr-only">, {t('a11y.unread', { count: unreadCount })}</span>}
                {isMessages && unreadDMs > 0 && <span className="sr-only">, {t('a11y.unread_messages', { count: unreadDMs })}</span>}
              </Link>
            )
          })}

          {/* Me: your profile, with Settings behind its gear */}
          <Link
            to="/profile"
            data-tour="nav-me"
            aria-current={meActive ? 'page' : undefined}
            className="relative flex flex-col items-center justify-center flex-1 h-full gap-0.5 group"
          >
            <div className={`relative rounded-full ${meActive ? 'ring-2 ring-gold' : ''}`}>
              <Avatar
                src={profile?.avatar_url}
                name={profile?.full_name || 'Me'}
                size="xs"
                isVerifiedClergy={profile?.is_verified_clergy}
              />
            </div>
            <span className={`text-[11px] font-medium ${meActive ? 'text-gold' : 'text-gray-300'}`}>
              {t('nav.me')}
            </span>
          </Link>
        </div>
      </nav>


      {/* ── Desktop left sidebar ── */}
      <nav className="hidden md:flex fixed left-0 top-0 bottom-0 z-40 w-60 bg-navy flex-col py-6 px-3 overflow-y-auto overscroll-contain" aria-label={tx('Main')}>
        {/* Logo */}
        <Link to="/" className="flex items-center gap-2 px-3 mb-8">
          <LogoLockup onDark className="h-9 w-auto" />
        </Link>

        {/* Main navigation */}
        <div className="flex flex-col gap-1 flex-1">
          {desktopTabs.map((tab) => {
            const active = tab.active(location.pathname)
            const { Icon, IconSolid, label, to, isFaith, isProfile } = tab

            return (
              <Link key={to} to={to} data-tour={isProfile ? 'nav-me' : `nav-${label.slice(4)}`}
                className={`relative flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors ${
                  active ? 'bg-white/10 text-gold' : 'text-gray-300 hover:bg-white/5 hover:text-white'
                }`}>
                <div className="relative w-5 flex items-center justify-center">
                  {isProfile ? (
                    <Avatar src={profile?.avatar_url} name={profile?.full_name || 'Me'} size="xs"
                      isVerifiedClergy={profile?.is_verified_clergy} />
                  ) : active ? (
                    <IconSolid className="w-5 h-5" />
                  ) : (
                    <Icon className="w-5 h-5" />
                  )}
                  {isFaith && (
                    <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full border border-navy"
                      style={{ backgroundColor: season.color }} />
                  )}
                </div>
                <span className="text-sm font-medium">{t(label)}</span>
              </Link>
            )
          })}

          {/* Notifications */}
          <Link to="/notifications" data-tour="nav-alerts"
            className={`relative flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors ${
              location.pathname === '/notifications' ? 'bg-white/10 text-gold' : 'text-gray-300 hover:bg-white/5 hover:text-white'
            }`}>
            <div className="relative w-5">
              {location.pathname === '/notifications'
                ? <BellIconSolid className="w-5 h-5" />
                : <BellIcon className="w-5 h-5" />}
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-2 min-w-[18px] h-[18px] px-1 bg-red-600 rounded-full flex items-center justify-center text-white text-[10px] font-bold leading-none">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </div>
            <span className="text-sm font-medium">{t('nav.notifications')}</span>
          </Link>

          {/* Organizations */}
          <Link to="/organizations"
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors ${
              location.pathname.startsWith('/organizations') || location.pathname.startsWith('/organization/') || location.pathname.startsWith('/org-admin/')
                ? 'bg-white/10 text-gold' : 'text-gray-300 hover:bg-white/5 hover:text-white'
            }`}>
            <BuildingOffice2Icon className="w-5 h-5" />
            <span className="text-sm font-medium">{t('nav.organizations')}</span>
          </Link>

          {/* Messages */}
          <Link to="/messages" data-tour="nav-messages"
            className={`relative flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors ${
              location.pathname === '/messages' ? 'bg-white/10 text-gold' : 'text-gray-300 hover:bg-white/5 hover:text-white'
            }`}>
            <div className="relative w-5">
              {location.pathname === '/messages'
                ? <ChatBubbleLeftRightIconSolid className="w-5 h-5" />
                : <ChatBubbleLeftRightIcon className="w-5 h-5" />}
              {unreadDMs > 0 && (
                <span className="absolute -top-1 -right-2 min-w-[18px] h-[18px] px-1 bg-red-600 rounded-full flex items-center justify-center text-white text-[10px] font-bold leading-none">
                  {unreadDMs > 9 ? '9+' : unreadDMs}
                </span>
              )}
            </div>
            <span className="text-sm font-medium">{t('nav.messages')}</span>
          </Link>

          {/* Admin section */}
          {(isPlatformAdmin || parishAdminRecords.length > 0 || orgAdminRecords.length > 0 || dioceseAdminRecords.length > 0) && (
            <>
              <div className="mx-3 border-t border-white/10 my-1" />
              <p className="px-3 pt-1 pb-0.5 text-[10px] font-semibold text-white/70 uppercase tracking-widest">
                {t('nav.admin')}
              </p>

              {isPlatformAdmin && (
                <Link to="/admin"
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors ${
                    location.pathname.startsWith('/admin') ? 'bg-red-900/40 text-red-300' : 'text-red-400 hover:bg-red-900/20 hover:text-red-300'
                  }`}>
                  <ShieldExclamationIcon className="w-5 h-5" />
                  <span className="text-sm font-medium">{t('nav.platform_admin')}</span>
                </Link>
              )}

              {dioceseAdminRecords.map(record => (
                <Link key={record.diocese_id} to={`/diocese-admin/${record.diocese_id}`}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors ${
                    location.pathname === `/diocese-admin/${record.diocese_id}` ? 'bg-white/10 text-gold' : 'text-gray-300 hover:bg-white/5 hover:text-white'
                  }`}>
                  <BuildingLibraryIcon className="w-5 h-5 flex-shrink-0" />
                  <span className="text-sm font-medium truncate">
                    {record.dioceses?.name || 'My diocese'}
                  </span>
                </Link>
              ))}

              {parishAdminRecords.map((record, n) => (
                <Link key={record.parish_id} to={`/parish-admin/${record.parish_id}`} data-tour={n === 0 ? 'manage-parish' : undefined}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors ${
                    location.pathname === `/parish-admin/${record.parish_id}` ? 'bg-white/10 text-gold' : 'text-gray-300 hover:bg-white/5 hover:text-white'
                  }`}>
                  <BuildingLibraryIcon className="w-5 h-5 flex-shrink-0" />
                  <span className="text-sm font-medium truncate">
                    {record.parishes?.name || t('nav.my_parish')}
                  </span>
                </Link>
              ))}

              {orgAdminRecords.map((record, n) => (
                <Link key={record.org_id} to={`/org-admin/${record.org_id}`} data-tour={n === 0 ? 'manage-org' : undefined}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors ${
                    location.pathname === `/org-admin/${record.org_id}` ? 'bg-white/10 text-gold' : 'text-gray-300 hover:bg-white/5 hover:text-white'
                  }`}>
                  <BuildingOffice2Icon className="w-5 h-5 flex-shrink-0" />
                  <span className="text-sm font-medium truncate">
                    {record.organizations?.name || t('nav.my_organization')}
                  </span>
                </Link>
              ))}
            </>
          )}
        </div>

        {/* User info + sign out */}
        <div className="border-t border-white/10 pt-4 mt-2">
          <div className="flex items-center gap-1 px-1 mb-3">
            <Link to="/profile" className="flex-1 min-w-0 flex items-center gap-3 px-2 py-1.5 rounded-lg hover:bg-white/5 transition-colors">
            <Avatar src={profile?.avatar_url} name={profile?.full_name || 'Me'} size="sm"
              isVerifiedClergy={profile?.is_verified_clergy} />
            <div className="flex-1 min-w-0">
              <p className="text-white text-sm font-medium truncate">{profile?.full_name || tx('Parish Member')}</p>
              <p className="text-gray-300 text-xs truncate">
                {t(isPlatformAdmin ? 'nav.role_platform_admin'
                  : profile?.is_verified_clergy ? 'nav.role_clergy'
                  : parishAdminRecords.length > 0 ? 'nav.role_parish_admin'
                  : orgAdminRecords.length > 0 ? 'nav.role_org_admin'
                  : profile?.parish_id ? 'nav.role_parish_member'
                  : 'nav.role_member')}
              </p>
            </div>
            </Link>
            <Link to="/settings" aria-label={t('nav.settings')}
              aria-current={location.pathname.startsWith('/settings') ? 'page' : undefined}
              className={`w-10 h-10 flex items-center justify-center rounded-lg transition-colors flex-shrink-0 ${
                location.pathname.startsWith('/settings') ? 'bg-white/10 text-gold' : 'text-gray-300 hover:bg-white/5 hover:text-white'
              }`}>
              <Cog6ToothIcon className="w-5 h-5" />
            </Link>
            <Link to="/guide" aria-label={t('guide.title', 'How inFold works')} title={t('guide.title', 'How inFold works')}
              aria-current={location.pathname === '/guide' ? 'page' : undefined}
              className={`w-10 h-10 flex items-center justify-center rounded-lg transition-colors flex-shrink-0 ${
                location.pathname === '/guide' ? 'bg-white/10 text-gold' : 'text-gray-300 hover:bg-white/5 hover:text-white'
              }`}>
              <QuestionMarkCircleIcon className="w-5 h-5" />
            </Link>
          </div>
          <div className="px-1 py-1 mb-1">
            <LanguageSwitcher variant="compact" />
          </div>
          <button onClick={handleSignOut}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-gray-300 hover:text-white hover:bg-white/5 transition-colors text-sm">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6A2.25 2.25 0 005.25 5.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M12 9l-3 3m0 0l3 3m-3-3h12.75" />
            </svg>
            {t('nav.sign_out')}
          </button>
        </div>
      </nav>
    </>
  )
}

export default memo(Navigation)
