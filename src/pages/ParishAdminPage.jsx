import useGoBack from '../hooks/useGoBack'
import { PICK_MAX_BYTES } from '../utils/imageResize'
import { uploadGroupPhoto } from '../utils/storage'
import ParishPicture from '../components/parish/ParishPicture'
import PicturePicker from '../components/shared/PicturePicker'
import { tx } from '../utils/tx'
import { friendlyError } from '../utils/errors'
import LinkedText from '../components/shared/LinkedText'
import { readAccess } from '../lib/membership'
import { useState, useEffect, useCallback, useRef } from 'react'
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom'
import {
  ChartBarIcon,
  MegaphoneIcon,
  CalendarDaysIcon,
  ClockIcon,
  UsersIcon,
  Cog6ToothIcon,
  PlusIcon,
  TrashIcon,
  PencilIcon,
  ArrowLeftIcon,
  CheckCircleIcon,
  XCircleIcon,
  EnvelopeIcon,
  CreditCardIcon,
  ArrowsRightLeftIcon,
  LockClosedIcon,
  ShieldCheckIcon,
  SignalIcon,
  SunIcon,
} from '@heroicons/react/24/outline'
import { useAuth } from '../hooks/useAuth.jsx'
import { READ_EVENT } from '../hooks/useNotifications'
import { supabase, authJsonHeaders } from '../lib/supabase'
import { apiUrl, isNative, openExternal, canPurchaseInApp, canEnterCard } from '../lib/platform'
import CardFromComputer, { PlanFromComputer } from '../components/shared/CardFromComputer'
import IosPlanNotice from '../components/shared/IosPlanNotice'
import { checkEmail, checkUrl } from '../utils/validate'
import { locateAddress } from '../lib/geocode'
import { toast } from '../components/shared/Toast'
import ConfirmDeleteButton from '../components/shared/ConfirmDeleteButton'
import { format, parseISO } from 'date-fns'
import LoadingSpinner from '../components/shared/LoadingSpinner'
import Parishioners from '../components/parish/Parishioners'
import EventsManager from '../components/events/EventsManager'
import IntegrationsTab from '../components/parish/IntegrationsTab'
import { FlagQueue } from '../components/parish/ParishModeration'
import { ReachTab, TrialSummary } from '../components/parish/ParishReach'
import ParishJoinCode from '../components/parish/ParishJoinCode'
import SetupChecklist from '../components/parish/SetupChecklist'
import { setupFinished } from '../utils/parishSetup'
import WeeklyChecklist from '../components/parish/WeeklyChecklist'
import { dayIndexes, parseTimes } from '../utils/massTimes'
import { markParishShared } from '../utils/parishSetup'
import { AdorationAdmin } from '../components/parish/Adoration'
import { MapPinIcon } from '@heroicons/react/24/outline'
import { HeartIcon } from '@heroicons/react/24/outline'
import { ChatBubbleOvalLeftIcon } from '@heroicons/react/24/outline'
import SectionTabs from '../components/shared/SectionTabs'
import { billingFetch } from '../lib/billingFetch'
import BulletinAdmin from '../components/parish/BulletinAdmin'
import { DocumentTextIcon } from '@heroicons/react/24/outline'

// Tabs a parish admin can use without an active subscription
// Moderation stays open without a plan too: reports must always be handled
const FREE_TABS = ['billing', 'messages', 'moderation']
// What a provisional pastor (role 'pending', awaiting verification) can open.
// The database enforces the rest (migration 095).
const PENDING_TABS = ['dashboard', 'masstimes', 'billing', 'settings']

// Days until a no-card trial ends; null when the reminder doesn't apply
function trialDaysLeft(subscription) {
  // No "add a card" nudges for a cancelled plan either
  if (subscription?.status !== 'trialing' || subscription.has_payment_method || subscription.cancels_at || !subscription.trial_ends_at) return null
  return Math.max(0, Math.ceil((parseISO(subscription.trial_ends_at) - Date.now()) / 86400000))
}

// Opens Stripe to save a card for autopay; the webhook resumes a paused plan
async function openAddCard(parishId) {
  const res = await fetch(apiUrl('/api/create-parish-checkout-session'), {
    method: 'POST',
    headers: await authJsonHeaders(),
    body: JSON.stringify({ parishId, action: 'add-card' }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || tx('Could not open Stripe'))
  await openExternal(data.url)
}

function AddCardButton({ parishId, label, className }) {
  const [busy, setBusy] = useState(false)
  // Cards are only entered on a computer; trials never need one
  if (!canEnterCard()) return <CardFromComputer className="mt-2" />
  async function go() {
    setBusy(true)
    try {
      await openAddCard(parishId)
      if (isNative) setBusy(false)
    } catch (err) {
      toast.error(err.message || 'Something went wrong.')
      setBusy(false)
    }
  }
  return (
    <button onClick={go} disabled={busy} className={className}>
      {busy ? 'Opening…' : label}
    </button>
  )
}

// Cross-posting (Facebook, Flocknote, website) is on hold: Flocknote has no
// public API and the Facebook connector needs updating. Keep the tab hidden
// until it really works. Flip this to bring it back.
const INTEGRATIONS_ENABLED = false

const ALL_TABS = [
  { id: 'dashboard',     label: 'Dashboard',    Icon: ChartBarIcon },
  { id: 'reach',         label: 'Reach',         Icon: SignalIcon },
  { id: 'announcements', label: 'Announcements', Icon: MegaphoneIcon },
  { id: 'events',        label: 'Events',        Icon: CalendarDaysIcon },
  { id: 'adoration',     label: 'Adoration',     Icon: SunIcon },
  { id: 'masstimes',     label: 'Mass & Confession', Icon: ClockIcon },
  { id: 'bulletin',      label: 'Bulletin',      Icon: DocumentTextIcon },
  { id: 'parishioners',  label: 'Parishioners',  Icon: UsersIcon },
  { id: 'messages',      label: 'Messages',      Icon: EnvelopeIcon },
  { id: 'moderation',    label: 'Community',     Icon: ShieldCheckIcon },
  { id: 'billing',       label: 'Billing',       Icon: CreditCardIcon },
  { id: 'integrations',  label: 'Integrations',  Icon: ArrowsRightLeftIcon },
  { id: 'settings',      label: 'Settings',      Icon: Cog6ToothIcon },
]
const TABS = ALL_TABS.filter(t => INTEGRATIONS_ENABLED || t.id !== 'integrations')

// ── Access guard ────────────────────────────────────────────
function checkAccess(parishId, userId) {
  return readAccess(() => supabase
    .from('parish_admins')
    .select('role')
    .eq('parish_id', parishId)
    .eq('user_id', userId)
    .maybeSingle())
}

function LoadFailed({ onRetry }) {
  return (
    <div className="min-h-screen bg-cream md:pl-60 flex items-center justify-center p-8">
      <div className="text-center">
        <p className="font-bold text-navy mb-1">{tx("Couldn't load this dashboard")}</p>
        <p className="text-gray-500 text-sm mb-4">{tx('Check your connection and try again.')}</p>
        <button onClick={onRetry} className="bg-navy text-white text-sm font-semibold px-4 min-h-[44px] rounded-xl">{tx('Try again')}</button>
      </div>
    </div>
  )
}

// datetime-local wants local wall time; toISOString() is UTC, which put the
// earliest allowed time 5-8 hours ahead for US users
function localDateTimeInput(d) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function ParishAdminPage() {
  const { parishId } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  // Back returns where you came from; jumping to the parish page made a loop
  const goBack = useGoBack(`/parish/${parishId}`)
  const { user, profile, isAdmin, loading: authLoading } = useAuth()
  const [loadFailed, setLoadFailed] = useState(false)
  // On a fresh load the session is ready before the profile; checking access
  // then sent platform admins to Home. Wait for the profile (8s at most).
  const [profileWaitOver, setProfileWaitOver] = useState(false)
  useEffect(() => {
    if (profile) return
    const id = setTimeout(() => setProfileWaitOver(true), 8000)
    return () => clearTimeout(id)
  }, [profile])
  const profileReady = !!profile || profileWaitOver
  const [retryKey, setRetryKey] = useState(0)
  // A link to a hidden or unknown tab opens the dashboard instead
  const [activeTab, setActiveTab] = useState(() => {
    const tab = searchParams.get('tab')
    return TABS.some(t => t.id === tab) ? tab : 'dashboard'
  })
  const [parish, setParish] = useState(null)
  // A draft handed to the Announcements tab (e.g. "announce this adoration schedule")
  const [annPrefill, setAnnPrefill] = useState(null)
  const [adminRole, setAdminRole] = useState(null)
  const [loading, setLoading] = useState(true)
  const [subscription, setSubscription] = useState(null)
  const [subLoading, setSubLoading] = useState(true)
  // Covered by a diocese plan (migration 108): counts as having a plan
  const [dioceseCover, setDioceseCover] = useState(null)

  useEffect(() => { document.title = 'Parish Admin | inFold' }, [])

  // Start the parish and your role at once, without waiting for the profile
  // (they used to run one after the other, after it). Only the decision
  // below waits for the profile, so platform admins are recognized.
  const requests = useRef(null)
  const userId = user?.id
  useEffect(() => {
    if (!userId) return
    requests.current = {
      key: `${parishId}:${userId}:${retryKey}`,
      access: checkAccess(parishId, userId),
      parish: readAccess(() => supabase.from('parishes').select('*').eq('id', parishId).maybeSingle()),
    }
  }, [parishId, userId, retryKey])

  useEffect(() => {
    if (!userId || authLoading || !profileReady) return
    const r = requests.current
    if (!r || r.key !== `${parishId}:${userId}:${retryKey}`) return
    let live = true
    async function init() {
      setLoadFailed(false)
      if (!isAdmin) {
        const access = await r.access
        if (!live) return
        if (access.error) { setLoadFailed(true); setLoading(false); return }
        if (!access.row) { navigate('/', { replace: true }); return }
        setAdminRole(access.row.role)
      } else {
        setAdminRole('admin')
      }
      const { row: data, error } = await r.parish
      if (!live) return
      if (error) { setLoadFailed(true); setLoading(false); return }
      if (!data) { navigate('/', { replace: true }); return }
      setParish(data)
      setLoading(false)
    }
    init()
    return () => { live = false }
  }, [parishId, userId, isAdmin, authLoading, profileReady, navigate, retryKey])

  const loadSubscription = useCallback(() => Promise.all([
    supabase
      .from('parish_subscriptions')
      .select('status, trial_ends_at, current_period_end, stripe_customer_id, has_payment_method, cancels_at')
      .eq('parish_id', parishId)
      .maybeSingle(),
    supabase.rpc('parish_plan_status', { p_parish_id: parishId }),
  ])
    .then(([{ data }, { data: plan }]) => {
      setSubscription(data)
      // Free for life (migration 143) works like a diocese paying: all
      // unlocked, no billing and no card nudges
      setDioceseCover(plan?.comp ? { comp: true } : plan?.covered ? { id: plan.diocese_id, name: plan.diocese_name } : null)
      setSubLoading(false)
    })
    .catch(() => setSubLoading(false)), [parishId])

  useEffect(() => { loadSubscription() }, [loadSubscription])

  // Back from Stripe after saving a card: the webhook may land a few seconds later
  const cardAdded = searchParams.get('card') === 'added'
  useEffect(() => {
    if (!cardAdded) return
    toast.success(tx('Card saved. Your parish plan is on monthly autopay.'))
    const timer = setTimeout(loadSubscription, 4000)
    return () => clearTimeout(timer)
  }, [cardAdded, loadSubscription])

  if (loading) {
    return (
      <div className="min-h-screen bg-cream md:pl-60 flex items-center justify-center">
        <LoadingSpinner />
      </div>
    )
  }
  if (loadFailed) return <LoadFailed onRetry={() => { setLoading(true); setRetryKey((k) => k + 1) }} />

  const hasActiveSub = ['trialing', 'active'].includes(subscription?.status) || !!dioceseCover
  // No "add a card" nudges for a parish its diocese pays for
  const daysLeft = dioceseCover ? null : trialDaysLeft(subscription)
  const isPending = adminRole === 'pending'
  const lockedForPending = isPending && !PENDING_TABS.includes(activeTab)

  const ActivePanel = {
    dashboard:     DashboardTab,
    reach:         ReachTab,
    announcements: AnnouncementsTab,
    events:        EventsTab,
    adoration:     AdorationAdmin,
    masstimes:     MassAndConfessionTab,
    bulletin:      BulletinAdmin,
    parishioners:  ParishionersTab,
    messages:      MessagesTab,
    settings:      SettingsTab,
    billing:       BillingTab,
    integrations:  IntegrationsTab,
    moderation:    ModerationTab,
  }[activeTab]

  return (
    <div className="min-h-screen bg-cream md:pl-60">
      {/* ── Header ── */}
      <div className="bg-navy px-4 pt-5 pb-4">
        <div className="max-w-4xl mx-auto">
          <div className="flex items-center gap-3 mb-1">
            <button type="button" aria-label={tx('Back')} onClick={goBack} className="-ml-3 w-11 h-11 flex items-center justify-center text-white/75 hover:text-white transition-colors">
              <ArrowLeftIcon className="w-5 h-5" />
            </button>
            <div>
              <p className="text-gold text-xs font-semibold uppercase tracking-widest">{tx('Parish Admin')}</p>
              <h1 className="text-white font-bold text-lg leading-tight">{parish?.name}</h1>
            </div>
          </div>
        </div>
      </div>

      {/* ── Sections ── */}
      <SectionTabs
        tabs={TABS.map(x => ({ ...x, label: tx(x.label) }))}
        active={activeTab}
        onChange={setActiveTab}
        isLocked={(id) => isPending && !PENDING_TABS.includes(id)}
        primary={isPending ? null : ['dashboard', 'announcements', 'events', 'bulletin', 'messages']}
        label={tx('Parish dashboard sections')}
      />

      {/* ── Content ── */}
      <div className="max-w-4xl mx-auto px-4 py-6 pb-24">
        {/* Billing and parishioner messages stay open without a subscription,
            so a pastor never misses a message sent to the parish */}
        {/* Platform admins can run any parish's dashboard (migration 120),
            with or without a plan, to set it up or help the parish */}
        {isAdmin && (
          <div className="mb-4">
            <p role="note" className="text-sm bg-navy/5 border border-navy/15 text-navy rounded-xl px-3 py-2">
              <span className="font-bold">Platform admin.</span> You can edit everything here for {parish?.name || 'this parish'}.
              {!subLoading && !hasActiveSub && ' It has no plan yet: you can set it up now, and the parish team starts a trial to use it themselves.'}
            </p>
          </div>
        )}
        {isPending && (
          <div className="mb-5 bg-blue-50 border border-blue-200 rounded-2xl p-4">
            <p className="text-sm font-bold text-navy">{tx("We're verifying your role")}</p>
            <p className="text-sm text-gray-600 mt-0.5">
              {tx('Your parish page is live. Set up Mass times and parish details now. Announcements, events, notifications, parishioners and messages unlock once we confirm you serve this parish, usually within 1–2 business days.')}
            </p>
          </div>
        )}
        {/* No-card trial ending soon: nudge toward autopay (reminders from day 75) */}
        {daysLeft !== null && daysLeft <= 15 && canPurchaseInApp && (
          <div className="mb-5 bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-wrap items-center gap-3">
            <p className="flex-1 min-w-[12rem] text-sm text-amber-900">
              <span className="font-bold">{tx('Your free trial ends')}{' '}{daysLeft === 0 ? tx('today') : daysLeft === 1 ? tx('tomorrow') : tx('in {{n}} days', { n: daysLeft })}.</span>{' '}
              {tx("Add a card so announcements and notifications keep running on autopay. You won't be charged before the trial ends.")}
            </p>
            <AddCardButton parishId={parishId} label={tx('Add a card')}
              className="bg-navy text-white text-sm font-bold px-4 py-2 rounded-xl hover:bg-navy/90 disabled:opacity-60" />
          </div>
        )}
        {lockedForPending ? (
          <div className="text-center py-16 px-4">
            <LockClosedIcon className="w-12 h-12 text-gray-200 mx-auto mb-4" />
            <h3 className="font-bold text-navy text-lg mb-2">{tx('Unlocks after verification')}</h3>
            <p className="text-gray-500 text-sm mb-6 max-w-sm mx-auto">
              {tx("To protect parishioners, this opens once we've confirmed your role at the parish. We'll notify you as soon as you're verified.")}
            </p>
            <button onClick={() => setActiveTab('masstimes')}
              className="bg-navy text-white font-bold px-6 py-3 rounded-xl hover:bg-navy/90 transition-colors">
              {tx('Set up Mass times →')}
            </button>
          </div>
        ) : !FREE_TABS.includes(activeTab) && !subLoading && !hasActiveSub && !isAdmin ? (
          !canPurchaseInApp ? <IosPlanNotice kind="parish" /> :
          subscription?.status === 'paused' ? (
            <div className="text-center py-16 px-4">
              <CreditCardIcon className="w-12 h-12 text-gray-200 mx-auto mb-4" />
              <h3 className="font-bold text-navy text-lg mb-2">{tx('Your free trial has ended')}</h3>
              <p className="text-gray-500 text-sm mb-6 max-w-sm mx-auto">
                {tx('Your parish page and everything your parishioners posted are still here. Add a card to turn announcements, events and notifications back on. Billing starts today on monthly autopay.')}
              </p>
              <AddCardButton parishId={parishId} label={tx('Add a card to resume →')}
                className="bg-gold text-navy font-bold px-6 py-3 rounded-xl hover:bg-gold/90 disabled:opacity-60 transition-colors" />
            </div>
          ) :
          <div className="text-center py-16 px-4">
            <CreditCardIcon className="w-12 h-12 text-gray-200 mx-auto mb-4" />
            <h3 className="font-bold text-navy text-lg mb-2">{tx('Activate your parish dashboard')}</h3>
            <p className="text-gray-500 text-sm mb-6 max-w-sm mx-auto">
              {tx('Start your free 90-day trial to access announcements, events, mass times, and more.')}
            </p>
            <button
              onClick={() => setActiveTab('billing')}
              className="bg-gold text-navy font-bold px-6 py-3 rounded-xl hover:bg-gold/90 transition-colors"
            >
              {tx('Start Free Trial →')}
            </button>
          </div>
        ) : (
          <ActivePanel
            parishId={parishId}
            parish={parish}
            setParish={setParish}
            adminRole={adminRole}
            subscription={subscription}
            setSubscription={setSubscription}
            setActiveTab={setActiveTab}
            dioceseCover={dioceseCover}
            announcePrefill={annPrefill}
            clearAnnouncePrefill={() => setAnnPrefill(null)}
            onAnnounce={(prefill) => { setAnnPrefill(prefill); setActiveTab('announcements') }}
          />
        )}
      </div>
    </div>
  )
}

// ── Dashboard Tab ───────────────────────────────────────────
function DashboardTab({ parishId, parish, subscription, adminRole, setActiveTab, onAnnounce }) {
  const [stats, setStats] = useState(null)
  const [, setSetupHidden] = useState(false) // re-render when the launch list is hidden
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      const [followRes, postRes, eventRes, msgRes, bulRes] = await Promise.all([
        // Same count as the parish page; leaves out deleted accounts (083)
        supabase.rpc('parish_follower_counts', { p_parish_ids: [parishId] }),
        supabase.from('posts').select('id', { count: 'exact', head: true }).eq('parish_id', parishId).is('deleted_at', null).eq('is_removed', false),
        supabase.from('events').select('id', { count: 'exact', head: true }).eq('parish_id', parishId),
        supabase.from('parish_messages').select('id', { count: 'exact', head: true }).eq('parish_id', parishId).eq('is_read', false),
        supabase.from('parish_bulletins').select('id', { count: 'exact', head: true }).eq('parish_id', parishId),
      ])
      setStats({
        followers: Number(followRes.data?.[0]?.followers ?? 0),
        posts: postRes.count ?? 0,
        events: eventRes.count ?? 0,
        unreadMessages: msgRes.count ?? 0,
        bulletins: bulRes.count ?? 0,
      })
      setLoading(false)
    }
    load().catch(() => setLoading(false))
  }, [parishId])

  // Recent posts with engagement
  const [recentPosts, setRecentPosts] = useState([])
  useEffect(() => {
    supabase.from('posts')
      .select('id, content, created_at, like_count, comment_count, is_announcement')
      .eq('parish_id', parishId)
      .is('deleted_at', null)
      .eq('is_removed', false)
      .order('created_at', { ascending: false })
      .limit(5)
      .then(({ data }) => setRecentPosts(data ?? []))
  }, [parishId])

  if (loading) return <LoadingSpinner />

  const statCards = [
    { label: tx('Parishioners'), value: stats.followers, color: 'bg-navy' },
    { label: tx('Posts'), value: stats.posts, color: 'bg-gold' },
    { label: tx('Events'), value: stats.events, color: 'bg-green-600' },
    { label: tx('Unread Messages'), value: stats.unreadMessages, color: 'bg-red-500' },
  ]

  return (
    <div className="space-y-6">
      {/* Day-75 trial summary: what inFold did during the trial */}
      {adminRole !== 'pending' && (
        <TrialSummary parishId={parishId} subscription={subscription}
          addCard={trialDaysLeft(subscription) !== null && canPurchaseInApp
            ? <AddCardButton parishId={parishId} label={tx('Keep it running: add a card')}
                className="bg-navy text-white text-sm font-bold px-4 py-2 rounded-xl hover:bg-navy/90 disabled:opacity-60" />
            : null} />
      )}

      {/* New parish: the few things that make it worth joining. After
          that, what to tell the parish each week. */}
      {adminRole !== 'pending' && (setupFinished({ parishId, parish, stats })
        ? <WeeklyChecklist parishId={parishId} parish={parish} stats={stats} setActiveTab={setActiveTab} onAnnounce={onAnnounce} />
        : <SetupChecklist parishId={parishId} parish={parish} stats={stats} setActiveTab={setActiveTab}
            onDismiss={() => setSetupHidden(true)}
            onInvite={() => document.getElementById('parish-invite')?.scrollIntoView({ behavior: 'smooth', block: 'center' })} />)}

      {/* Stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {statCards.map(({ label, value, color }) => (
          <div key={label} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
            <p className="text-2xl font-bold text-navy">{value.toLocaleString()}</p>
            <p className="text-xs text-gray-500 mt-0.5">{label}</p>
            <div className={`h-1 ${color} rounded-full mt-3 opacity-70`} style={{ width: '40%' }} />
          </div>
        ))}
      </div>

      <div id="parish-invite" className="scroll-mt-24">
        <ParishJoinCode parishId={parishId} parishName={parish?.name} knownCode={parish?.join_code} onShared={() => markParishShared(parishId)} />
      </div>

      {/* Recent posts */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-50 flex items-center justify-between">
          <h2 className="font-bold text-navy text-sm">{tx('Recent Posts')}</h2>
          <Link to={`/parish/${parishId}`} className="text-xs text-gold font-semibold hover:underline inline-flex items-center min-h-[24px]">{tx('View feed →')}</Link>
        </div>
        {recentPosts.length === 0 ? (
          <p className="text-gray-500 text-sm p-4">{tx('No posts yet.')}</p>
        ) : (
          <div className="divide-y divide-gray-50">
            {recentPosts.map(post => (
              <div key={post.id} className="px-4 py-3">
                {(() => {
                  // Announcements are stored as "Title\n\nBody"
                  const i = post.is_announcement ? post.content.indexOf('\n\n') : -1
                  return i > 0 ? (
                    <>
                      <p className="text-sm font-semibold text-navy line-clamp-1">{post.content.slice(0, i)}</p>
                      <p className="text-sm text-gray-600 line-clamp-2">{post.content.slice(i + 2)}</p>
                    </>
                  ) : (
                    <p className="text-sm text-navy line-clamp-2 whitespace-pre-line">{post.content}</p>
                  )
                })()}
                <div className="flex items-center gap-4 mt-1.5">
                  <span className="text-xs text-gray-500">{format(parseISO(post.created_at), 'MMM d, yyyy')}</span>
                  <span className="text-xs text-gray-500 inline-flex items-center gap-1"><HeartIcon className="w-3.5 h-3.5" />{post.like_count ?? 0}</span>
                  <span className="text-xs text-gray-500 inline-flex items-center gap-1"><ChatBubbleOvalLeftIcon className="w-3.5 h-3.5" />{post.comment_count ?? 0}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ── Announcements Tab ───────────────────────────────────────
function AnnouncementsTab({ parishId, announcePrefill, clearAnnouncePrefill }) {
  const { user } = useAuth()
  const [posts, setPosts] = useState([])
  const [loading, setLoading] = useState(true)
  const [composing, setComposing] = useState(!!announcePrefill)
  const [title, setTitle] = useState(announcePrefill?.title ?? '')
  const [draft, setDraft] = useState(announcePrefill?.body ?? '')
  // The prefill is used once
  useEffect(() => { if (announcePrefill) clearAnnouncePrefill?.() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const [scheduleFor, setScheduleFor] = useState('')
  const [showSchedule, setShowSchedule] = useState(false)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    // Load published announcements from posts table
    const [publishedRes, scheduledRes] = await Promise.all([
      supabase
        .from('posts')
        .select('id, content, created_at, is_announcement')
        .eq('parish_id', parishId)
        .eq('is_announcement', true)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(20),
      supabase
        .from('scheduled_posts')
        .select('id, content, scheduled_for, published, created_at')
        .eq('parish_id', parishId)
        .eq('published', false)
        .order('scheduled_for', { ascending: false })
        .limit(20),
    ])
    // Merge: published posts first, then pending scheduled
    const published = (publishedRes.data ?? []).map(p => ({ ...p, published: true, scheduled_for: p.created_at }))
    const scheduled = (scheduledRes.data ?? [])
    setPosts([...published, ...scheduled])
    setLoading(false)
  }, [parishId])

  useEffect(() => { load() }, [load])

  function buildContent() {
    const body = draft.trim()
    return title.trim() ? `${title.trim()}\n\n${body}` : body
  }

  async function handlePublish() {
    if (!draft.trim() || !user) return
    setSaving(true)
    const content = buildContent()

    if (showSchedule && scheduleFor) {
      const { error } = await supabase.from('scheduled_posts').insert({
        parish_id: parishId,
        author_id: user.id,
        content,
        published: false,
        scheduled_for: new Date(scheduleFor).toISOString(),
      })
      if (error) { toast.error(tx('Could not schedule announcement.')) }
      else { toast.success(tx('Announcement scheduled.')); setTitle(''); setDraft(''); setScheduleFor(''); setShowSchedule(false); setComposing(false); load() }
    } else {
      const { error } = await supabase.from('posts').insert({
        parish_id: parishId,
        author_id: user.id,
        content,
        is_announcement: true,
      })
      if (error) { toast.error(tx('Could not publish announcement.')) }
      else { toast.success(tx('Announcement published.')); setTitle(''); setDraft(''); setScheduleFor(''); setShowSchedule(false); setComposing(false); load() }
    }
    setSaving(false)
  }

  async function handleDelete(id, isPublished) {
    const table = isPublished ? 'posts' : 'scheduled_posts'
    // RLS turns a refused delete into 0 rows rather than an error
    const { data, error } = await supabase.from(table).delete().eq('id', id).select('id')
    if (error || !data?.length) { toast.error(tx('Could not delete.')); return }
    setPosts(prev => prev.filter(p => p.id !== id))
    toast.success(tx('Deleted.'))
  }

  async function handleSendNow(scheduledPost) {
    const { error: insertError } = await supabase.from('posts').insert({
      parish_id:       parishId,
      author_id:       scheduledPost.author_id || user.id,
      content:         scheduledPost.content,
      image_url:       scheduledPost.image_url || null,
      is_announcement: true,
    })
    if (insertError) { toast.error(tx('Could not send announcement.')); return }
    // Remove the scheduled copy so the scheduler doesn't send it again.
    // (Marking it published was silently refused by RLS, which only lets
    // authors edit unpublished rows, so every "Send now" went out twice.)
    const { data: removed } = await supabase
      .from('scheduled_posts')
      .delete()
      .eq('id', scheduledPost.id)
      .select('id')
    if (!removed?.length) toast.error(tx('Sent, but the scheduled copy could not be removed. Delete it so it is not sent again.'))
    else toast.success(tx('Announcement sent to parish feed.'))
    load()
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="font-bold text-navy">{tx('Announcements')}</h2>
        <button
          onClick={() => setComposing(true)}
          className="flex items-center gap-1.5 bg-navy text-white text-sm font-semibold px-4 py-2 rounded-xl hover:bg-navy/90 transition-colors"
        >
          <PlusIcon className="w-4 h-4" />
          {tx('New')}
        </button>
      </div>

      {composing && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3">
          <input
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder={tx('Title (optional)')}
            maxLength={120}
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm font-semibold text-navy focus:outline-none focus:border-navy"
          />
          <textarea
            value={draft}
            onChange={e => setDraft(e.target.value)}
            placeholder={tx('Write your announcement…')}
            rows={4}
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm text-navy resize-none focus:outline-none focus:border-navy"
          />
          <div className="flex items-center gap-3 flex-wrap">
            {/* Scheduling is opt-in: the date box used to be always there,
                and one tap on a phone filled it in, so "Publish Now" quietly
                became "Schedule" and the announcement never went out. */}
            <div className="flex items-center gap-2 flex-1 min-w-0">
              {showSchedule ? (
                <>
                  <label className="text-xs text-gray-500 font-medium whitespace-nowrap">{tx('Schedule for:')}</label>
                  <input aria-label={tx('Schedule for:')}
                    type="datetime-local"
                    value={scheduleFor}
                    min={localDateTimeInput(new Date(Date.now() + 60000))}
                    onChange={e => setScheduleFor(e.target.value)}
                    className="flex-1 min-w-0 border border-gray-200 rounded-lg px-2 py-1.5 text-xs text-navy focus:outline-none focus:border-navy"
                  />
                  <button type="button" onClick={() => { setScheduleFor(''); setShowSchedule(false) }}
                    className="text-xs font-semibold text-gray-500 hover:text-navy whitespace-nowrap min-h-[32px] px-1">
                    {tx('Post now instead')}
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => setShowSchedule(true)}
                  className="flex items-center gap-1 text-xs font-semibold text-gray-500 hover:text-navy min-h-[32px]">
                  <ClockIcon className="w-3.5 h-3.5" />{' '}{tx('Schedule for later')}
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => { setComposing(false); setTitle(''); setDraft(''); setScheduleFor(''); setShowSchedule(false) }}
                className="px-3 py-1.5 text-sm text-gray-500 hover:text-gray-700 transition-colors"
              >
                {tx('Cancel')}
              </button>
              <button
                onClick={handlePublish}
                disabled={saving || !draft.trim()}
                className="px-4 py-1.5 bg-gold text-navy text-sm font-bold rounded-xl hover:bg-gold/90 disabled:opacity-50 transition-colors"
              >
                {saving ? tx('Saving…') : showSchedule && scheduleFor ? tx('Schedule for {{when}}', { when: format(new Date(scheduleFor), 'MMM d, h:mm a') }) : tx('Publish Now')}
              </button>
            </div>
          </div>
        </div>
      )}

      {loading ? <LoadingSpinner /> : posts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center">
          <p className="text-gray-500 text-sm">{tx('No announcements yet.')}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {posts.map(post => (
            <div key={post.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm text-navy flex-1 whitespace-pre-line">{post.content}</p>
                <ConfirmDeleteButton
                  aria-label={tx('Delete announcement')}
                  title={tx('Delete this announcement?')}
                  message={tx("It will be removed from the parish feed. This can't be undone.")}
                  onConfirm={() => handleDelete(post.id, post.published)}
                  className="-mr-2 -mt-2 w-11 h-11 flex items-center justify-center text-red-600 hover:text-red-700 transition-colors flex-shrink-0"
                >
                  <TrashIcon className="w-4 h-4" />
                </ConfirmDeleteButton>
              </div>
              <div className="flex items-center gap-3 mt-2 flex-wrap">
                {post.published ? (
                  <span className="flex items-center gap-1 text-xs text-green-700 font-semibold">
                    <CheckCircleIcon className="w-3.5 h-3.5" />{' '}{tx('Published')}
                  </span>
                ) : (
                  <>
                    <span className="flex items-center gap-1 text-xs text-orange-500 font-semibold">
                      <ClockIcon className="w-3.5 h-3.5" />
                      {tx('Scheduled')}{' '}{post.scheduled_for ? format(parseISO(post.scheduled_for), 'MMM d, h:mm a') : ''}
                    </span>
                    <button
                      onClick={() => handleSendNow(post)}
                      className="text-xs font-semibold text-navy border border-navy rounded-lg px-2.5 py-1 hover:bg-navy hover:text-white transition-colors"
                    >
                      {tx('Send now')}
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Events Tab ──────────────────────────────────────────────
function EventsTab({ parishId }) {
  return <EventsManager target={{ parish_id: parishId }} />
}

// ── Mass Times Tab ──────────────────────────────────────────
// Mass times and Confession times share one dashboard section
function MassAndConfessionTab(props) {
  return (
    <div className="space-y-6">
      <MassTimesTab {...props} />
      {/* Same rows as Mass times (migration 122 made confession_times jsonb) */}
      <MassTimesTab {...props} field="confession_times" title={tx('Confession Times')} noun="Confession times"
        defaults={['Saturday', 'Weekdays', 'By appointment']}
        timePlaceholder="e.g. 3:00–3:45 PM, or call the parish office" />
    </div>
  )
}

function MassTimesTab({ parishId, parish, setParish, field = 'mass_times', title = tx('Mass Times'), noun = tx('Mass times'),
  defaults = ['Sunday', 'Saturday', 'Weekdays', 'Holy Day'], timePlaceholder = 'e.g. 7:00 AM, 10:00 AM, 12:00 PM' }) {
  // Stored as a JSON object { day: times } (older rows: array or plain text)
  const value = parish?.[field]
  const [editMode, setEditMode] = useState(false)
  const [saving, setSaving] = useState(false)

  // Editable as structured rows
  const defaultRows = defaults.map(day => ({ day, time: '' }))

  function parseExisting() {
    if (!value) return defaultRows
    const mt = value
    // Object format: { Sunday: '8:00 AM, 10:00 AM', ... }
    if (typeof mt === 'object' && !Array.isArray(mt)) {
      return Object.entries(mt).map(([day, time]) => ({ day, time: String(time) }))
    }
    // Array format: ['Sunday 8:00 AM', 'Saturday 5:00 PM', ...]
    if (Array.isArray(mt)) {
      return mt.map(item => {
        const str = String(item)
        const spaceIdx = str.indexOf(' ')
        if (spaceIdx === -1) return { day: str, time: '' }
        return { day: str.slice(0, spaceIdx), time: str.slice(spaceIdx + 1) }
      })
    }
    // Plain string: show as single row
    if (typeof mt === 'string') {
      return [{ day: field === 'mass_times' ? 'All Masses' : 'Times', time: mt }]
    }
    return defaultRows
  }

  const [rows, setRows] = useState(parseExisting)

  function updateRow(i, field, value) {
    setRows(prev => prev.map((r, idx) => idx === i ? { ...r, [field]: value } : r))
  }

  function addRow() {
    setRows(prev => [...prev, { day: '', time: '' }])
  }

  function removeRow(i) {
    setRows(prev => prev.filter((_, idx) => idx !== i))
  }

  async function handleSave() {
    // A time without a day used to be thrown away silently
    if (rows.some(r => r.time.trim() && !r.day.trim())) { toast.error(tx('Choose a day for each time, or remove the row.')); return }
    setSaving(true)
    // Two rows for the same day are combined (one used to overwrite the
    // other), and an empty list is saved as "not listed" rather than {},
    // which showed an empty Mass Times box on the parish page
    const massTimesObj = {}
    for (const r of rows) {
      const day = r.day.trim(), time = r.time.trim()
      if (!day || !time) continue
      massTimesObj[day] = massTimesObj[day] ? `${massTimesObj[day]}, ${time}` : time
    }
    const { data, error } = await supabase
      .from('parishes')
      .update({ [field]: Object.keys(massTimesObj).length ? massTimesObj : null })
      .eq('id', parishId)
      .select()
      .single()

    if (error) {
      toast.error(`Could not save ${noun}.`)
    } else {
      setParish(data)
      setEditMode(false)
      toast.success(`${noun} updated.`)
    }
    setSaving(false)
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-navy">{title}</h2>
        {!editMode && (
          <button
            onClick={() => { setRows(parseExisting()); setEditMode(true) }}
            className="flex items-center gap-1.5 bg-navy text-white text-sm font-semibold px-4 py-2 rounded-xl hover:bg-navy/90 transition-colors"
          >
            <PencilIcon className="w-4 h-4" />
            {tx('Edit')}
          </button>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        {editMode ? (
          <div className="p-4 space-y-3">
            <datalist id={`${field}-days`}>
              {['Sunday', 'Saturday Vigil', 'Saturday', 'Weekdays', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Daily', 'Holy Days', 'By appointment'].map(d => <option key={d} value={d} />)}
            </datalist>
            <p className="text-xs text-gray-500">{tx('Write times like')}{' '}<span className="font-semibold">{tx('8:00 AM, 10:30 AM')}</span>{' '}{tx('so inFold can show parishioners the next one.')}</p>
            {rows.map((row, i) => (
              <div key={i}>
              <div className="flex gap-2 items-center">
                <input
                  value={row.day}
                  list={`${field}-days`}
                  onChange={e => updateRow(i, 'day', e.target.value)}
                  placeholder={tx('Day')}
                  aria-label={`${title}: day, row ${i + 1}`}
                  className="w-24 sm:w-32 flex-shrink-0 border border-gray-200 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:border-navy"
                />
                <input
                  value={row.time}
                  onChange={e => updateRow(i, 'time', e.target.value)}
                  placeholder={timePlaceholder}
                  aria-label={`${title}: times, row ${i + 1}`}
                  className="flex-1 min-w-0 border border-gray-200 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:border-navy"
                />
                <button onClick={() => removeRow(i)} aria-label={tx('Remove this row')} className="text-red-600 hover:text-red-700 transition-colors flex-shrink-0 min-w-[40px] min-h-[40px] flex items-center justify-center">
                  <XCircleIcon className="w-5 h-5" />
                </button>
              </div>
              {/* A weekday row whose time inFold can't read won't show as "Next Mass" */}
              {row.time.trim() && dayIndexes(row.day).length > 0 && parseTimes(row.time).length === 0 && (
                <p className="text-xs text-amber-700 mt-1">{tx('Add AM or PM (like 9:00 AM) so this shows as the next Mass.')}</p>
              )}
              </div>
            ))}
            <button onClick={addRow} className="text-sm text-navy font-semibold hover:underline flex items-center gap-1">
              <PlusIcon className="w-4 h-4" />{' '}{tx('Add row')}
            </button>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setEditMode(false)} className="px-3 py-1.5 text-sm text-gray-500 hover:text-gray-700 transition-colors">{tx('Cancel')}</button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-1.5 bg-gold text-navy text-sm font-bold rounded-xl hover:bg-gold/90 disabled:opacity-50 transition-colors"
              >
                {saving ? tx('Saving…') : tx('Save')}
              </button>
            </div>
          </div>
        ) : value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length ? (
          <div className="divide-y divide-gray-50">
            {Object.entries(value).map(([day, time]) => (
              <div key={day} className="px-4 py-3 flex items-start gap-4">
                <span className="text-xs font-bold text-gray-500 uppercase w-24 flex-shrink-0 pt-0.5">{tx(day)}</span>
                <span className="text-sm text-navy">{String(time)}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-6 text-center">
            <p className="text-gray-500 text-sm">{tx('Nothing here yet. Tap Edit to add {{what}}.', { what: noun })}</p>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Parishioners Tab ────────────────────────────────────────
function ParishionersTab({ parishId, adminRole }) {
  return <Parishioners parishId={parishId} adminRole={adminRole} />
}

// ── Messages Tab ────────────────────────────────────────────
function parishReplyDraft(parishName, msg) {
  const quoted = (msg.body || '').trim().split('\n').slice(0, 4).join(' ').slice(0, 240)
  const about = msg.subject ? `about “${msg.subject}”` : ''
  return `From ${parishName || 'the parish office'}, replying to your message ${about}:\n“${quoted}${(msg.body || '').length > 240 ? '…' : ''}”\n\n`
    .replace('message :', 'message:')
}

function MessagesTab({ parishId, parish }) {
  const { user } = useAuth()
  const userId = user?.id
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    const { data } = await supabase
      .from('parish_messages')
      .select(`
        id, subject, body, is_read, created_at,
        sender:profiles!sender_id(id, full_name, avatar_url)
      `)
      .eq('parish_id', parishId)
      .order('created_at', { ascending: false })
      .limit(50)
    setMessages(data ?? [])
    setLoading(false)
    // You've now seen the inbox: clear its "sent your parish a message" alerts
    if (userId) {
      supabase.from('notifications')
        .update({ is_read: true })
        .eq('user_id', userId)
        .eq('type', 'parish_message')
        .eq('reference_id', parishId)
        .eq('is_read', false)
        .select('id')
        .then(({ data: cleared }) => {
          if (cleared?.length) window.dispatchEvent(new CustomEvent(READ_EVENT, { detail: 'parish-inbox' }))
        })
    }
  }, [parishId, userId])

  useEffect(() => { load() }, [load])

  async function markRead(id) {
    await supabase.from('parish_messages').update({ is_read: true }).eq('id', id)
    setMessages(prev => prev.map(m => m.id === id ? { ...m, is_read: true } : m))
  }

  async function markAllRead() {
    const unread = messages.filter(m => !m.is_read).map(m => m.id)
    if (unread.length === 0) return
    await supabase.from('parish_messages').update({ is_read: true }).in('id', unread)
    setMessages(prev => prev.map(m => ({ ...m, is_read: true })))
  }

  const unreadCount = messages.filter(m => !m.is_read).length

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-navy">
          {tx('Messages')}{' '}{unreadCount > 0 && <span className="ml-2 text-xs bg-red-600 text-white px-2 py-0.5 rounded-full font-semibold">{unreadCount}{' '}{tx('unread')}</span>}
        </h2>
        {unreadCount > 0 && (
          <button
            onClick={markAllRead}
            className="text-sm text-navy font-semibold hover:underline"
          >
            {tx('Mark all as read')}
          </button>
        )}
      </div>

      {loading ? <LoadingSpinner /> : messages.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center">
          <p className="text-gray-500 text-sm">{tx('No messages yet.')}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {messages.map(msg => (
            <div
              key={msg.id}
              className={`bg-white rounded-2xl border shadow-sm p-4 ${!msg.is_read ? 'border-navy/30 border-l-4 border-l-navy' : 'border-gray-100'}`}
            >
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-full bg-navy/10 flex items-center justify-center text-xs font-bold text-navy flex-shrink-0">
                  {msg.sender?.full_name?.[0] ?? '?'}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                    <p className={`text-sm font-semibold text-navy ${!msg.is_read ? 'font-bold' : ''}`}>
                      {msg.sender?.full_name ?? 'Unknown'}
                    </p>
                    <span className="text-xs text-gray-500 flex-shrink-0">
                      {format(parseISO(msg.created_at), 'MMM d, h:mm a')}
                    </span>
                  </div>
                  {msg.subject && (
                    <p className="text-xs font-semibold text-gray-500 mb-1">{msg.subject}</p>
                  )}
                  <p className="text-sm text-gray-700 whitespace-pre-wrap break-words"><LinkedText>{msg.body}</LinkedText></p>
                </div>
              </div>
              <div className="flex justify-end gap-4 mt-2">
                {msg.sender?.id && (
                  <Link
                    to={`/messages?to=${msg.sender.id}`}
                    // Start the reply as the parish, quoting what they asked, so it
                    // doesn't read like a stranger writing out of the blue
                    state={{ draft: parishReplyDraft(parish?.name, msg) }}
                    onClick={() => { if (!msg.is_read) markRead(msg.id) }}
                    className="text-xs text-navy font-semibold hover:underline min-h-[24px] inline-flex items-center"
                  >
                    {tx('Reply')}
                  </Link>
                )}
                {!msg.is_read && (
                  <button
                    onClick={() => markRead(msg.id)}
                    className="text-xs text-navy font-semibold hover:underline min-h-[24px]"
                  >
                    {tx('Mark as read')}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Parish pricing tiers ────────────────────────────────────
const PARISH_TIERS = [
  { key: 'small',    label: 'Small',    price: 59,  size: 'Under 200 parishioners',  suggested: false },
  { key: 'medium',   label: 'Medium',   price: 119, size: '200–500 parishioners',    suggested: true  },
  { key: 'large',    label: 'Large',    price: 229, size: '500–1,500 parishioners',  suggested: false },
  { key: 'cathedral',label: 'Cathedral',price: 389, size: '1,500+ parishioners',     suggested: false },
]

// ── Moderation Tab ──────────────────────────────────────────
function ModerationTab({ parishId }) {
  return (
    <div className="space-y-8">
      <h2 className="font-bold text-navy">{tx('Community')}</h2>
      <FlagQueue parishId={parishId} />
    </div>
  )
}

// ── Billing Tab ─────────────────────────────────────────────
function BillingTab({ parishId, parish, subscription, setSubscription, dioceseCover }) {
  const [billingError, setBillingError] = useState('')
  const { user } = useAuth()
  const [selectedTier, setSelectedTier] = useState('medium')
  const [checkoutLoading, setCheckoutLoading] = useState(false)
  const [portalLoading, setPortalLoading] = useState(false)
  const [billingEvents, setBillingEvents] = useState([])

  const hasActiveSub = ['trialing', 'active'].includes(subscription?.status)
  // A canceled / expired plan can't be restarted from Stripe's portal, so
  // offer a fresh checkout instead of leaving the parish locked out.
  const needsPlan = !subscription || ['canceled', 'incomplete_expired'].includes(subscription.status)

  // One free trial per parish (the server applies the same rule)
  const returning = subscription?.status === 'canceled'

  useEffect(() => {
    if (!hasActiveSub || !subscription?.stripe_customer_id) return
    supabase
      .from('billing_events')
      .select('event_type, status, created_at')
      .eq('stripe_customer_id', subscription.stripe_customer_id)
      .order('created_at', { ascending: false })
      .limit(10)
      .then(({ data }) => setBillingEvents(data ?? []))
  }, [hasActiveSub, subscription?.stripe_customer_id])

  async function handleStartTrial() {
    if (!user) return
    setCheckoutLoading(true)
    setBillingError('')
    try {
      await openExternal(await billingFetch('/api/create-parish-checkout-session', { parishId, tierKey: selectedTier }))
      if (isNative) setCheckoutLoading(false)
    } catch (err) {
      // The server's reason (expired session, parish managed by someone else…), under the button
      setBillingError(err.message)
      setCheckoutLoading(false)
    }
  }

  async function handleManage() {
    setBillingError('')
    if (!subscription?.stripe_customer_id) {
      setBillingError("This plan isn't connected to Stripe yet, so there's nothing to manage. Contact us at info@getinfold.app.")
      return
    }
    setPortalLoading(true)
    try {
      await openExternal(await billingFetch('/api/create-portal-session', { parishId }))
      if (isNative) setPortalLoading(false)
    } catch (err) {
      setBillingError(err.message)
      setPortalLoading(false)
    }
  }

  function statusBadge(status) {
    const map = {
      trialing: { label: tx('Trial'), cls: 'bg-blue-100 text-blue-700' },
      active:   { label: tx('Active'), cls: 'bg-green-100 text-green-700' },
      past_due: { label: tx('Past Due'), cls: 'bg-amber-100 text-amber-700' },
      canceled: { label: tx('Canceled'), cls: 'bg-red-100 text-red-600' },
      paused:   { label: tx('Paused'), cls: 'bg-amber-100 text-amber-700' },
    }
    const s = map[status] || { label: status, cls: 'bg-gray-100 text-gray-600' }
    return <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${s.cls}`}>{s.label}</span>
  }

  function humanizeEvent(type) {
    if (type.includes('checkout.session.completed')) return tx('Subscription started')
    if (type.includes('subscription.updated')) return tx('Subscription updated')
    if (type.includes('subscription.deleted')) return tx('Subscription canceled')
    if (type.includes('payment_failed')) return tx('Payment failed')
    return type
  }

  if (dioceseCover?.comp) {
    return (
      <div className="space-y-4">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <p className="text-gold text-xs font-bold tracking-widest uppercase mb-1">{tx('Your plan')}</p>
          <h2 className="font-bold text-navy text-lg">{tx('Free for life')}</h2>
          <p className="text-sm text-gray-600 mt-1">
            {tx("Your parish has inFold free for life, with everything unlocked. There's nothing to pay, now or ever.")}
          </p>
        </div>
      </div>
    )
  }

  if (dioceseCover) {
    return (
      <div className="space-y-4">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <p className="text-gold text-xs font-bold tracking-widest uppercase mb-1">{tx('Your plan')}</p>
          <h2 className="font-bold text-navy text-lg">{tx('Covered by the')}{' '}{dioceseCover.name} plan</h2>
          <p className="text-sm text-gray-600 mt-1">
            {tx("Your diocese pays for your parish's inFold plan, so everything is unlocked and there's nothing to pay here.")}
            {subscription && ['trialing', 'active', 'past_due'].includes(subscription.status)
              ? " Your parish's own subscription ends at the end of the period you already paid for, so you're never charged twice."
              : ''}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <h2 className="font-bold text-navy">{tx('Billing')}</h2>

      {/* ── Subscription status ── */}
      {needsPlan && !canPurchaseInApp ? (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm">
          <IosPlanNotice kind="parish" />
        </div>
      ) : needsPlan ? (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
          <p className="text-xs font-bold text-gold uppercase tracking-widest mb-3">{tx('Parish Plan')}</p>
          {subscription && (
            <p className="text-sm text-gray-500 mb-3">{tx('Your previous plan was canceled. Choose a plan to reactivate your parish dashboard.')}</p>
          )}
          {returning ? (
            <>
              <p className="font-bold text-navy text-lg mb-1">{tx('Restart your plan')}</p>
              <p className="text-sm text-gray-600 mb-5">{tx('Your parish already had its free trial, so monthly billing starts today.')}</p>
            </>
          ) : (
            <>
              <p className="font-bold text-navy text-lg mb-1">{tx('Start your free 90-day trial')}</p>
              <p className="text-sm text-gray-500 mb-5">{tx('No card needed to start. Add one any time before day 91 to keep things running on monthly autopay. Choose the plan that fits your parish.')}</p>
            </>
          )}

          {/* Tier selector */}
          <div className="grid grid-cols-2 gap-3 mb-5">
            {PARISH_TIERS.map(tier => (
              <button
                key={tier.key}
                onClick={() => setSelectedTier(tier.key)}
                className={`relative rounded-xl border-2 p-4 text-left transition-all ${
                  selectedTier === tier.key
                    ? 'border-gold bg-gold/5'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                {tier.suggested && (
                  <span className="absolute -top-2.5 left-3 bg-gold text-navy text-[10px] font-bold px-2 py-0.5 rounded-full">
                    {tx('Most common')}
                  </span>
                )}
                <p className="font-bold text-navy text-sm">{tx(tier.label)}</p>
                <p className="text-2xl font-black text-navy leading-tight">${tier.price}<span className="text-xs font-normal text-gray-500">{tx('/mo')}</span></p>
                <p className="text-xs text-gray-500 mt-1">{tx(tier.size)}</p>
                {selectedTier === tier.key && (
                  <span className="absolute top-2 right-2 w-4 h-4 bg-gold rounded-full flex items-center justify-center">
                    <svg viewBox="0 0 10 8" className="w-2.5 h-2 fill-navy"><path d="M1 4l3 3 5-5-1-1-4 4-2-2z"/></svg>
                  </span>
                )}
              </button>
            ))}
          </div>

          <ul className="space-y-2 mb-6">
            {['Announcements & events', 'Mass times editor', 'Parishioner directory', 'Messages inbox'].map(f => (
              <li key={f} className="flex items-center gap-2 text-sm text-navy">
                <CheckCircleIcon className="w-4 h-4 text-gold flex-shrink-0" />
                {tx(f)}
              </li>
            ))}
          </ul>
          <PlanFromComputer kind="parish" className="mb-4" />
          {/* Restarting needs a card, which is only entered on a computer */}
          {returning && !canEnterCard() ? <CardFromComputer /> : <button
            onClick={handleStartTrial}
            disabled={checkoutLoading}
            className="w-full bg-gold text-navy font-bold py-3.5 rounded-xl hover:bg-gold/90 disabled:opacity-60 transition-colors"
          >
            {checkoutLoading ? tx('Opening Stripe…') : returning
              ? `Restart — $${PARISH_TIERS.find(t => t.key === selectedTier)?.price}/mo →`
              : `Start Free Trial — $${PARISH_TIERS.find(t => t.key === selectedTier)?.price}/mo after →`}
          </button>}
          {billingError && (
            <p role="alert" className="mt-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{billingError}</p>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <div className="flex items-center justify-between mb-3">
            <p className="font-bold text-navy">
              {PARISH_TIERS.find(t => t.key === subscription.tier_key)
                ? `${PARISH_TIERS.find(t => t.key === subscription.tier_key).label} Plan${canPurchaseInApp ? ` — $${PARISH_TIERS.find(t => t.key === subscription.tier_key).price}/mo` : ''}`
                : tx('Parish Plan')}
            </p>
            {statusBadge(subscription.status)}
          </div>
          {subscription.status === 'trialing' && subscription.trial_ends_at && (
            <p className="text-sm text-gray-500">
              {tx('Trial ends')}{' '}{format(parseISO(subscription.trial_ends_at), 'MMMM d, yyyy')}
              {subscription.has_payment_method ? ' · Card on file for autopay' : ''}
            </p>
          )}
          {subscription.status === 'paused' && (
            <p className="text-sm text-gray-500">
              {tx('Your free trial ended without a card, so the plan is paused. Nothing has been deleted.')}
            </p>
          )}
          {subscription.cancels_at && ['trialing', 'active', 'past_due'].includes(subscription.status) && (
            <p className="mt-2 text-sm font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              {tx('Cancelled. Your plan ends on')}{' '}{format(parseISO(subscription.cancels_at), 'MMMM d, yyyy')}{' '}{tx("and won't renew.")}
              {canPurchaseInApp ? ' Changed your mind? Use Manage subscription to renew it.' : ''}
            </p>
          )}
          {canPurchaseInApp && !subscription.cancels_at && (subscription.status === 'paused'
            || (subscription.status === 'trialing' && !subscription.has_payment_method)) && (
            <div className="mt-4 bg-lightbg rounded-xl p-4">
              <p className="text-sm text-navy mb-3">
                {subscription.status === 'paused'
                  ? tx('Add a card to resume. Billing starts today on monthly autopay.')
                  : tx("Add a card now for autopay. You won't be charged until the trial ends.")}
              </p>
              <AddCardButton parishId={parishId}
                label={subscription.status === 'paused' ? tx('Add a card to resume →') : tx('Add a card for autopay →')}
                className="bg-navy text-white text-sm font-bold px-4 py-2.5 rounded-xl hover:bg-navy/90 disabled:opacity-60" />
            </div>
          )}
          {subscription.status === 'active' && subscription.current_period_end && (
            <p className="text-sm text-gray-500">
              {tx('Next billing date:')}{' '}{format(parseISO(subscription.current_period_end), 'MMMM d, yyyy')}
            </p>
          )}
          {subscription.stripe_customer_id && canPurchaseInApp && (canEnterCard() ? (
            <button
              onClick={handleManage}
              disabled={portalLoading}
              className="mt-3 text-sm font-semibold text-navy hover:underline disabled:opacity-60"
            >
              {portalLoading ? tx('Opening Stripe…') : tx('Manage subscription →')}
            </button>
          ) : <CardFromComputer action="manage billing or your card" className="mt-3" />)}
          {billingError && (
            <p role="alert" className="mt-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{billingError}</p>
          )}
        </div>
      )}

      {/* ── Billing history ── */}
      {billingEvents.length > 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-50">
            <p className="font-bold text-navy text-sm">{tx('Billing History')}</p>
          </div>
          <div className="divide-y divide-gray-50">
            {billingEvents.map((ev, i) => (
              <div key={i} className="px-4 py-3 flex items-center justify-between">
                <div>
                  <p className="text-sm text-navy">{humanizeEvent(ev.event_type)}</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {format(parseISO(ev.created_at), 'MMM d, yyyy · h:mm a')}
                  </p>
                </div>
                {ev.status && (
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                    ev.status === 'active' || ev.status === 'trialing'
                      ? 'bg-green-100 text-green-700'
                      : ev.status === 'past_due'
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-gray-100 text-gray-500'
                  }`}>
                    {ev.status}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ── Settings Tab ────────────────────────────────────────────
function SettingsTab({ parishId, parish, setParish, adminRole }) {
  const { user } = useAuth()
  // undefined: unchanged, null: removed, File: their own, text: one of ours
  const [picture, setPicture] = useState(undefined)
  const [preview, setPreview] = useState(parish?.avatar_url ?? null)
  function pickPicture(value) {
    setPicture(value)
    setPreview(value instanceof File ? URL.createObjectURL(value) : value)
  }
  function pickFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) { toast.error(tx('Please choose a JPEG, PNG, WebP or GIF image.')); return }
    if (file.size > (file.type === 'image/gif' ? 5 * 1024 * 1024 : PICK_MAX_BYTES)) { toast.error(tx('The image is too large. Please choose a smaller one.')); return }
    pickPicture(file)
  }
  const [form, setForm] = useState({
    name: parish?.name ?? '',
    address: parish?.address ?? '',
    city: parish?.city ?? '',
    state: parish?.state ?? '',
    zip: parish?.zip ?? '',
    phone: parish?.phone ?? '',
    email: parish?.email ?? '',
    website: parish?.website ?? '',
    description: parish?.description ?? '',
    welcome_message: parish?.welcome_message ?? '',
    giving_url: parish?.giving_url ?? '',
  })
  const [saving, setSaving] = useState(false)

  function handleChange(field, value) {
    setForm(prev => ({ ...prev, [field]: value }))
  }

  async function handleSave() {
    const email = checkEmail(form.email)
    const website = checkUrl(form.website, 'website')
    const giving = checkUrl(form.giving_url, 'giving link')
    const givingValue = giving.value ? giving.value.replace(/^http:\/\//i, 'https://') : null
    if (email.error || website.error || giving.error) { toast.error(email.error || website.error || giving.error); return }
    setSaving(true)
    const look = picture === undefined ? {} : { avatar_url: picture }
    if (picture instanceof File) {
      const { url, error: photoError } = await uploadGroupPhoto(user.id, picture)
      if (photoError) { toast.error(photoError); setSaving(false); return }
      look.avatar_url = url
    }
    // Keep the map position in step with the address ("Use my location")
    const moved = ['address', 'city', 'state', 'zip'].some(k => (form[k] || '').trim() !== (parish?.[k] || '').trim())
    const place = {}
    if (moved || parish?.latitude == null || parish?.longitude == null) {
      const { position, failed } = await locateAddress(form)
      if (position) Object.assign(place, position)
      else if (moved && !failed) Object.assign(place, { latitude: null, longitude: null })
    }
    const { data, error } = await supabase
      .from('parishes')
      .update({ ...form, ...place, ...look, email: email.value, website: website.value, welcome_message: form.welcome_message.trim() || null, giving_url: givingValue })
      .eq('id', parishId)
      .select()
      .single()
    if (error) {
      toast.error(friendlyError(error, tx('Could not save settings.')))
    } else {
      setParish(data)
      setPicture(undefined)
      toast.success(tx('Parish profile updated.'))
      if (data.latitude == null) toast.error(tx("We couldn't place this address on the map, so people can't find the parish by location. Please check the address and ZIP code."))
    }
    setSaving(false)
  }

  const fields = [
    { key: 'name', label: tx('Parish Name'), required: true },
    { key: 'address', label: tx('Street Address') },
    { key: 'city', label: tx('City') },
    { key: 'state', label: tx('State') },
    { key: 'zip', label: tx('ZIP Code') },
    { key: 'phone', label: tx('Phone') },
    { key: 'email', label: tx('Email') },
    { key: 'website', label: tx('Website') },
  ]

  return (
    <div className="space-y-4">
      <h2 className="font-bold text-navy">{tx('Parish Settings')}</h2>
      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3">
        <h3 className="text-sm font-bold text-navy">{tx('Parish picture')}</h3>
        <div className="flex items-center gap-4 flex-wrap">
          <ParishPicture src={preview} className="w-20 h-20 rounded-2xl bg-lightbg" iconClass="w-8 h-8 text-navy" />
          <div className="flex flex-col items-start">
            <label className="inline-flex items-center text-sm font-semibold text-navy border border-gray-200 rounded-xl px-3 min-h-[44px] cursor-pointer hover:border-navy focus-within:ring-2 focus-within:ring-gold">
              {tx('Use your own photo')}
              <input type="file" accept="image/*" onChange={pickFile} className="sr-only" />
            </label>
            {preview && <button type="button" onClick={() => pickPicture(null)} className="text-sm text-gray-600 hover:text-red-600 px-1 min-h-[44px]">{tx('Remove picture')}</button>}
          </div>
        </div>
        <p className="text-xs text-gray-600">{tx('Or choose one of these')}</p>
        <PicturePicker kind="parish" value={preview} onChange={pickPicture} />
        {picture !== undefined && <p role="status" className="text-sm text-navy font-semibold">{tx('Save your changes below to keep it.')}</p>}
      </section>
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {fields.map(({ key, label, required }) => (
            <div key={key} className={key === 'name' ? 'sm:col-span-2' : ''}>
              <label className="text-xs font-semibold text-gray-500 mb-1 block">
                {label}{required && ' *'}
              </label>
              <input aria-label={label}
                value={form[key]}
                onChange={e => handleChange(key, e.target.value)}
                disabled={key === 'website' && adminRole === 'pending'}
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-navy disabled:bg-gray-50 disabled:text-gray-500"
              />
              {key === 'website' && adminRole === 'pending' && (
                <p className="text-xs text-gray-600 mt-1">{tx("You can change this once we've verified your role.")}</p>
              )}
            </div>
          ))}
        </div>
        <div>
          <label className="text-xs font-semibold text-gray-500 mb-1 block">{tx('About / Description')}</label>
          <textarea aria-label={tx('About / Description')}
            value={form.description}
            onChange={e => handleChange('description', e.target.value)}
            rows={4}
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm resize-none focus:outline-none focus:border-navy"
          />
        </div>
        <div>
          <label htmlFor="parish-giving" className="text-xs font-semibold text-gray-500 mb-1 block">{tx('Online giving link')}</label>
          <input id="parish-giving" type="url" value={form.giving_url} onChange={e => handleChange('giving_url', e.target.value)}
            placeholder={tx('https://… (your WeShare, Pushpay, OSV or other giving page)')}
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-navy" />
          <p className="text-xs text-gray-500 mt-1">{tx('Adds a Give button to your parish page that opens this link. inFold never handles the money.')}</p>
        </div>
        <div>
          <label htmlFor="parish-welcome" className="text-xs font-semibold text-gray-500 mb-1 block">{tx('Welcome message for newcomers')}</label>
          <textarea id="parish-welcome"
            value={form.welcome_message}
            onChange={e => handleChange('welcome_message', e.target.value.slice(0, 1000))}
            rows={4}
            placeholder={tx("e.g. Welcome to St. Joseph! We're so glad you're here. Mass times are under About, and Father would love to meet you after Sunday Mass.")}
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm resize-none focus:outline-none focus:border-navy"
          />
          <p className="text-xs text-gray-500 mt-1">
            {tx("Shown at the top of a person's feed when they follow the parish, until they close it. Leave empty for none.")}{' '}{form.welcome_message.length}/1000
          </p>
        </div>
        <div className="flex justify-end">
          <button
            onClick={handleSave}
            disabled={saving || !form.name.trim()}
            className="px-6 py-2 bg-gold text-navy text-sm font-bold rounded-xl hover:bg-gold/90 disabled:opacity-50 transition-colors"
          >
            {saving ? tx('Saving…') : tx('Save Changes')}
          </button>
        </div>
      </div>

      <div className="bg-navy/5 border border-navy/10 rounded-2xl p-4">
        <p className="text-sm font-semibold text-navy mb-1">{tx('Parish Page')}</p>
        <p className="text-xs text-gray-600 mb-2">{tx('View how your parish appears to the community.')}</p>
        <Link
          to={`/parish/${parishId}`}
          className="text-sm font-semibold text-navy hover:underline"
        >
          {tx('View parish page →')}
        </Link>
      </div>
    </div>
  )
}
