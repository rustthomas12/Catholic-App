import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { markAppReady } from './lib/appReady'

// Side-effect: initialize i18n
import './utils/i18n'


import { AuthProvider, useAuth } from './hooks/useAuth.jsx'
import ErrorBoundary from './components/shared/ErrorBoundary'
import ProtectedRoute from './components/shared/ProtectedRoute'
import Navigation from './components/shared/Navigation'
import TourHost from './components/tour/TourHost'
import { Toaster, toast } from './components/shared/Toast'
import InstallPrompt from './components/shared/InstallPrompt'
import ConnectionBanner from './components/shared/ConnectionBanner'
import PushPrompt from './components/shared/PushPrompt'
import RouteErrorBoundary from './components/shared/RouteErrorBoundary'
import { supabase } from './lib/supabase'
import { isNative } from './lib/platform'
import i18n from './utils/i18n'

// iOS / Android only — deep links, push taps, back button
const NativeBridge = isNative ? lazy(() => import('./components/shared/NativeBridge')) : null

// ── Lazy page imports ──────────────────────────────────────
const HomePage                 = lazy(() => import('./pages/HomePage'))
const LoginPage                = lazy(() => import('./pages/LoginPage'))
const SignupPage               = lazy(() => import('./pages/SignupPage'))
const OnboardingPage           = lazy(() => import('./pages/OnboardingPage'))
const ProfilePage              = lazy(() => import('./pages/ProfilePage'))
const EditProfilePage          = lazy(() => import('./pages/EditProfilePage'))
const GroupsPage               = lazy(() => import('./pages/GroupsPage'))
const GroupPage                = lazy(() => import('./pages/GroupPage'))
const CreateGroupPage          = lazy(() => import('./pages/CreateGroupPage'))
const GroupSettingsPage        = lazy(() => import('./pages/GroupSettingsPage'))
const DirectoryPage            = lazy(() => import('./pages/DirectoryPage'))
const ParishPage               = lazy(() => import('./pages/ParishPage'))
const FaithPage                = lazy(() => import('./pages/FaithPage'))
const PrayerRequestsPage       = lazy(() => import('./pages/PrayerRequestsPage'))
const ExaminationPage          = lazy(() => import('./pages/ExaminationPage'))
const ConfessionTrackerPage    = lazy(() => import('./pages/ConfessionTrackerPage'))
const EventPage                = lazy(() => import('./pages/EventPage'))
const BulletinPage             = lazy(() => import('./pages/BulletinPage'))
const SaintsPage               = lazy(() => import('./pages/SaintsPage'))
const SaintPage                = lazy(() => import('./pages/SaintPage'))
const NotificationsPage        = lazy(() => import('./pages/NotificationsPage'))
const SettingsPage             = lazy(() => import('./pages/SettingsPage'))
const GuidePage                = lazy(() => import('./pages/GuidePage'))
const NotificationSettingsPage = lazy(() => import('./pages/NotificationSettingsPage'))
const CheckEmailPage           = lazy(() => import('./pages/CheckEmailPage'))
const ForgotPasswordPage       = lazy(() => import('./pages/ForgotPasswordPage'))
const ResetPasswordPage        = lazy(() => import('./pages/ResetPasswordPage'))
const AdminPage                = lazy(() => import('./pages/AdminPage'))
const ParishAdminPage          = lazy(() => import('./pages/ParishAdminPage'))
const DioceseAdminPage         = lazy(() => import('./pages/DioceseAdminPage'))
const OrganizationsPage        = lazy(() => import('./pages/OrganizationsPage'))
const MyCommunitiesPage        = lazy(() => import('./pages/MyCommunitiesPage'))
const OrganizationPage         = lazy(() => import('./pages/OrganizationPage'))
const CreateOrganizationPage   = lazy(() => import('./pages/CreateOrganizationPage'))
const OrgAdminPage             = lazy(() => import('./pages/OrgAdminPage'))
const JoinPage                 = lazy(() => import('./pages/JoinPage'))
const AddParishPage            = lazy(() => import('./pages/AddParishPage'))
const ParishJoinPage           = lazy(() => import('./pages/ParishJoinPage'))
const MessagesPage             = lazy(() => import('./pages/MessagesPage'))
const TermsPage                = lazy(() => import('./pages/TermsPage'))
const PrivacyPage              = lazy(() => import('./pages/PrivacyPage'))
const PolicyPage               = lazy(() => import('./pages/PolicyPage'))
const NotFoundPage             = lazy(() => import('./pages/NotFoundPage'))
const PitchDeckPage            = lazy(() => import('./pages/PitchDeckPage'))
const RosaryTrackerPage        = lazy(() => import('./pages/RosaryTrackerPage'))
const PrayerJournalPage        = lazy(() => import('./pages/PrayerJournalPage'))
const LiturgyOfHoursPage       = lazy(() => import('./pages/LiturgyOfHoursPage'))
const FormationPage            = lazy(() => import('./pages/FormationPage'))
const MorningOfferingPage      = lazy(() => import('./pages/MorningOfferingPage'))
const PrivateIntentionsPage    = lazy(() => import('./pages/PrivateIntentionsPage'))
const PastorOnboardingPage              = lazy(() => import('./pages/PastorOnboardingPage'))
const PastorInvitePage                  = lazy(() => import('./pages/PastorInvitePage'))
const HighlightRedirect                 = lazy(() => import('./pages/HighlightRedirect'))
const ParishModerationPage              = lazy(() => import('./pages/ParishModerationPage'))
const PastorVerificationPendingPage     = lazy(() => import('./pages/PastorVerificationPendingPage'))
const AppContactPage                    = lazy(() => import('./pages/AppContactPage'))
const BlockedUsersPage                  = lazy(() => import('./pages/BlockedUsersPage'))
const PostPage                          = lazy(() => import('./pages/PostPage'))
const DeleteAccountInfoPage             = lazy(() => import('./pages/DeleteAccountInfoPage'))

// ── Last-active updater ────────────────────────────────────
// Fires once on mount (app opened) then every 10 minutes.
// Previously triggered on every route change which was unnecessary.
const ACTIVE_INTERVAL_MS = 10 * 60 * 1000
// Background writes wait until the first screen has loaded
const STARTUP_DEFER_MS = 4000

function LastActiveUpdater() {
  const { user } = useAuth()

  useEffect(() => {
    if (!user) return

    const update = () => {
      supabase
        .from('profiles')
        .update({ last_active_at: new Date().toISOString() })
        .eq('id', user.id)
        .then(() => {})
    }

    // First write a few seconds after startup: it isn't urgent and shouldn't
    // compete with the requests that put the first screen up
    const first = setTimeout(update, STARTUP_DEFER_MS)
    const interval = setInterval(update, ACTIVE_INTERVAL_MS)
    return () => { clearTimeout(first); clearInterval(interval) }
  }, [user])

  return null
}

// ── Time zone for reminders ───────────────────────────────
// Morning Offering, Daily Readings and Confession reminders are sent at the
// person's local time (migration 082), so keep their zone up to date —
// written only when it changes (new device, travel, first run).
function TimezoneSync() {
  const { user } = useAuth()
  const userId = user?.id

  useEffect(() => {
    if (!userId) return
    let tz
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone } catch { return }
    if (!tz) return
    const key = `infold-tz-${userId}`
    try { if (localStorage.getItem(key) === tz) return } catch { /* storage unavailable */ }
    const t = setTimeout(() => {
      supabase
        .from('notification_preferences')
        .upsert({ user_id: userId, timezone: tz }, { onConflict: 'user_id' })
        .then(({ error }) => {
          if (!error) { try { localStorage.setItem(key, tz) } catch { /* ignore */ } }
        })
    }, STARTUP_DEFER_MS)
    return () => clearTimeout(t)
  }, [userId])

  return null
}

// ── Back-online notice ─────────────────────────────────────
// While offline, ConnectionBanner says so; this only confirms reconnection.
// (An offline toast duplicated the banner and promised that changes would
// sync later, which they don't: nothing is queued.)
function OfflineDetector() {
  useEffect(() => {
    const handleOnline = () => toast.online()
    window.addEventListener('online', handleOnline)
    return () => window.removeEventListener('online', handleOnline)
  }, [])
  return null
}

// ── Suspended user banner ─────────────────────────────────
function SuspendedBanner() {
  const { profile } = useAuth()
  if (!profile?.suspended_at) return null
  return (
    <div className="fixed top-0 left-0 right-0 z-[9998] bg-amber-500 text-white text-sm font-medium text-center px-4 py-2.5 shadow-md">
      Your account is currently under review. Some features are temporarily limited.
    </div>
  )
}

// Lift the logo screen once the first screen can draw. The signed-in Home
// feed lifts it itself when its posts arrive (Feed.jsx).
function BootGate() {
  const { pathname } = useLocation()
  const { user, loading } = useAuth()
  useEffect(() => {
    if (loading || (pathname === '/' && user)) return
    requestAnimationFrame(() => markAppReady())
  }, [pathname, user, loading])
  return null
}

// Opened from a push: send-push adds ?pn=<notification id> to the link.
// Record the open (aggregate counts for the parish Reach tab, migration
// 107) and drop the parameter from the address.
function PushOpenTracker() {
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  useEffect(() => {
    if (!user) return
    const params = new URLSearchParams(location.search)
    const pn = params.get('pn')
    if (!pn) return
    params.delete('pn')
    if (/^[0-9a-f-]{36}$/i.test(pn)) supabase.rpc('mark_notification_opened', { p_id: pn }).then(() => {})
    const search = params.toString()
    navigate({ pathname: location.pathname, search: search ? `?${search}` : '', hash: location.hash }, { replace: true })
  }, [location, navigate, user])
  return null
}

// ── Routes (needs Router context) ─────────────────────────
function AppInner() {
  return (
    <>
      <BootGate />
      <PushOpenTracker />
      <OfflineDetector />
      <LastActiveUpdater />
      <TimezoneSync />
      <SuspendedBanner />
      {/* "Add to Home Screen" makes no sense inside the installed app */}
      {!isNative && <InstallPrompt />}
      {NativeBridge && <Suspense fallback={null}><NativeBridge /></Suspense>}
      <PushPrompt />
      {/* Keyboard / screen-reader users can jump past the navigation */}
      <a href="#main" className="skip-link">{i18n.t('common:a11y.skip', 'Skip to content')}</a>
      <ConnectionBanner />
      <Navigation />
      <TourHost />
      <main id="main" tabIndex={-1} className="outline-none">
      <Suspense fallback={<div className="min-h-screen bg-cream" />}>
        <Routes>
          {/* Public */}
          <Route path="/login"           element={<LoginPage />} />
          <Route path="/signup"          element={<SignupPage />} />
          <Route path="/onboarding"      element={<ProtectedRoute><OnboardingPage /></ProtectedRoute>} />
          <Route path="/check-email"      element={<CheckEmailPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password"  element={<ResetPasswordPage />} />
          <Route path="/terms"           element={<TermsPage />} />
          <Route path="/privacy"         element={<PrivacyPage />} />
          <Route path="/policy"          element={<PolicyPage />} />
          {/* Investor deck lists plan prices; not part of the store apps */}
          {!isNative && <Route path="/pitch"           element={<PitchDeckPage />} />}
          <Route path="/delete-account"  element={<DeleteAccountInfoPage />} />

          {/* Protected */}
          <Route path="/"                          element={<ProtectedRoute><RouteErrorBoundary><HomePage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/post/:id"                  element={<ProtectedRoute><RouteErrorBoundary><PostPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/groups"                    element={<ProtectedRoute><RouteErrorBoundary><GroupsPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/groups/new"                element={<ProtectedRoute><RouteErrorBoundary><CreateGroupPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/group/:id"                 element={<ProtectedRoute><RouteErrorBoundary><GroupPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/group/:id/settings"        element={<ProtectedRoute><RouteErrorBoundary><GroupSettingsPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/directory"                 element={<ProtectedRoute><RouteErrorBoundary><DirectoryPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/parish/:id"                element={<ProtectedRoute><RouteErrorBoundary><ParishPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/faith"                         element={<ProtectedRoute><RouteErrorBoundary><FaithPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/faith/prayer"                  element={<ProtectedRoute><RouteErrorBoundary><PrayerRequestsPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/faith/journal"                 element={<ProtectedRoute><RouteErrorBoundary><PrayerJournalPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/faith/rosary"                  element={<ProtectedRoute><RouteErrorBoundary><RosaryTrackerPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/faith/hours"                   element={<ProtectedRoute><RouteErrorBoundary><LiturgyOfHoursPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/faith/formation/:program"      element={<ProtectedRoute><RouteErrorBoundary><FormationPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/faith/morning-offering"        element={<ProtectedRoute><RouteErrorBoundary><MorningOfferingPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/pastor-setup"                  element={<ProtectedRoute><RouteErrorBoundary><PastorOnboardingPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/pastor-invite/:token"         element={<ProtectedRoute><RouteErrorBoundary><PastorInvitePage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/highlight/:id"                element={<ProtectedRoute><RouteErrorBoundary><HighlightRedirect /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/parish/:id/moderation"        element={<ProtectedRoute><RouteErrorBoundary><ParishModerationPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/pastor-verification-pending"   element={<ProtectedRoute><RouteErrorBoundary><PastorVerificationPendingPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/contact"                       element={<ProtectedRoute><RouteErrorBoundary><AppContactPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/faith/intentions"              element={<ProtectedRoute><RouteErrorBoundary><PrivateIntentionsPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/faith/examination"             element={<ProtectedRoute><RouteErrorBoundary><ExaminationPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/profile"                   element={<ProtectedRoute><RouteErrorBoundary><ProfilePage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/profile/:id"               element={<ProtectedRoute><RouteErrorBoundary><ProfilePage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/settings"                  element={<ProtectedRoute><RouteErrorBoundary><SettingsPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/guide"                     element={<ProtectedRoute><RouteErrorBoundary><GuidePage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/settings/profile"          element={<ProtectedRoute><RouteErrorBoundary><EditProfilePage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/settings/notifications"    element={<ProtectedRoute><RouteErrorBoundary><NotificationSettingsPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/settings/blocked"          element={<ProtectedRoute><RouteErrorBoundary><BlockedUsersPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/notifications"             element={<ProtectedRoute><RouteErrorBoundary><NotificationsPage /></RouteErrorBoundary></ProtectedRoute>} />
          {/* Old "Support the Mission" links */}
          <Route path="/premium"                   element={<Navigate to="/" replace />} />
          <Route path="/premium/success"           element={<Navigate to="/" replace />} />
          {/* Old paths from the retired Premium tier: kept as redirects because
              earlier push notifications and installed apps still link to them */}
          <Route path="/premium/examination"       element={<Navigate to="/faith/examination" replace />} />
          <Route path="/bulletin/:id"              element={<ProtectedRoute><RouteErrorBoundary><BulletinPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/event/:id"                 element={<ProtectedRoute><RouteErrorBoundary><EventPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/premium/confession-tracker" element={<Navigate to="/faith/confession-tracker" replace />} />
          <Route path="/faith/confession-tracker"  element={<ProtectedRoute><RouteErrorBoundary><ConfessionTrackerPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/saints"                    element={<ProtectedRoute><RouteErrorBoundary><SaintsPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/saints/:id"                element={<ProtectedRoute><RouteErrorBoundary><SaintPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/admin"                     element={<ProtectedRoute><RouteErrorBoundary><AdminPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/diocese-admin/:id"        element={<ProtectedRoute><RouteErrorBoundary><DioceseAdminPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/parish-admin/:parishId"    element={<ProtectedRoute><RouteErrorBoundary><ParishAdminPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/organizations"             element={<ProtectedRoute><RouteErrorBoundary><OrganizationsPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/add-parish"                element={<ProtectedRoute><RouteErrorBoundary><AddParishPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/communities"               element={<ProtectedRoute><RouteErrorBoundary><MyCommunitiesPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/organizations/new"         element={<ProtectedRoute><RouteErrorBoundary><CreateOrganizationPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/organization/:id"          element={<ProtectedRoute><RouteErrorBoundary><OrganizationPage /></RouteErrorBoundary></ProtectedRoute>} />
          {/* Chapter, parent and post links used to point here (a 404); keep them working */}
          <Route path="/organizations/:id"         element={<OrganizationLinkRedirect />} />
          <Route path="/org-admin/:orgId"          element={<ProtectedRoute><RouteErrorBoundary><OrgAdminPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/messages"                  element={<ProtectedRoute><RouteErrorBoundary><MessagesPage /></RouteErrorBoundary></ProtectedRoute>} />
          <Route path="/join/:inviteCode"          element={<JoinPage />} />
          {/* Parish join link / QR code (open to everyone) */}
          <Route path="/p/:code"                   element={<ParishJoinPage />} />

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
      </main>
    </>
  )
}

function OrganizationLinkRedirect() {
  const { id } = useParams()
  return <Navigate to={`/organization/${id}`} replace />
}

// getinfold.app is the marketing site, a separate page (marketing.html,
// routed by vercel.json). This app only reaches that domain when an old
// offline copy installed there serves it: remove that copy and reload once.
const isMarketingDomain =
  window.location.hostname === 'getinfold.app' ||
  window.location.hostname === 'www.getinfold.app'

// Fallback if the reload still lands here: draw the marketing site in-app
const MarketingRouter = lazy(() => import('./marketing/MarketingRouter'))

function LeaveForMarketingSite() {
  const [fallback] = useState(() => {
    try { return sessionStorage.getItem('infold-marketing-reload') === '1' } catch { return true }
  })
  useEffect(() => {
    markAppReady()
    if (fallback) return
    try { sessionStorage.setItem('infold-marketing-reload', '1') } catch { /* private mode */ }
    Promise.all([
      navigator.serviceWorker?.getRegistrations().then((rs) => Promise.all(rs.map((r) => r.unregister()))),
      window.caches?.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))),
    ]).catch(() => {}).finally(() => window.location.reload())
  }, [fallback])
  if (!fallback) return <div style={{ minHeight: '100vh', background: '#0E1830' }} />
  return (
    <BrowserRouter>
      <Suspense fallback={<div style={{ minHeight: '100vh', background: '#0E1830' }} />}>
        <MarketingRouter />
      </Suspense>
    </BrowserRouter>
  )
}

export default function App() {
  if (isMarketingDomain) return <LeaveForMarketingSite />

  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Toaster />
          <AppInner />
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  )
}
