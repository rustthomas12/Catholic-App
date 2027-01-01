import ParishPicture from '../components/parish/ParishPicture'
import { tx } from '../utils/tx'
import Modal from '../components/shared/Modal'
import { useState, useEffect } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeftIcon,
  BuildingLibraryIcon,
  MapPinIcon,
  PhoneIcon,
  GlobeAltIcon,
  EnvelopeIcon,
  HeartIcon,
  XMarkIcon,
  Cog6ToothIcon,
  ShieldCheckIcon,
  LinkIcon,
  ClockIcon, CheckIcon,
} from '@heroicons/react/24/outline'
import { CheckBadgeIcon } from '@heroicons/react/24/solid'
import { useAuth } from '../hooks/useAuth.jsx'
import { useAdminAccess } from '../hooks/useAdminAccess'
import { useParish } from '../hooks/useParish.js'
import { supabase } from '../lib/supabase'
import { toast } from '../components/shared/Toast'
import Feed from '../components/feed/Feed'
import ParishPageSkeleton from '../components/shared/skeletons/ParishPageSkeleton'
import ParishEvents from '../components/parish/ParishEvents'
import { AdorationSignup } from '../components/parish/Adoration'
import ParishGroups from '../components/parish/ParishGroups'
import useGoBack from '../hooks/useGoBack'
import { canPurchaseInApp } from '../lib/platform'
import { useTranslation } from 'react-i18next'
import ParishNotOnInfold from '../components/parish/ParishNotOnInfold'
import { ParishWelcomeCard } from '../components/parish/ParishWelcome'
import ParishBulletins, { BulletinButton } from '../components/parish/ParishBulletins'
import { useNextLabel } from '../hooks/useNextLabel'
import { openExternal } from '../lib/platform'

const TABS = [
  { id: 'feed', label: 'Feed' },
  { id: 'events', label: 'Events' },
  { id: 'groups', label: 'Groups' },
  { id: 'about', label: 'About' },
]

export default function ParishPage() {
  const { t } = useTranslation()
  const { id } = useParams()
  const navigate = useNavigate()
  const goBack = useGoBack('/directory')
  const { profile } = useAuth()
  const { parishAdminRecords, moderatorParishIds } = useAdminAccess()
  // ?tab=events etc. opens a tab directly (e.g. from an event reminder)
  const [activeTab, setActiveTab] = useState(() => new URLSearchParams(window.location.search).get('tab') || 'feed')
  const [showContact, setShowContact] = useState(false)
  const [confirmUnfollow, setConfirmUnfollow] = useState(false)

  // Check if the current user admins THIS specific parish
  const adminRecord = parishAdminRecords.find(r => r.parish_id === id)
  const adminRole = adminRecord?.role ?? null

  // Whether anyone manages this parish (hides the "claim it" prompts)
  const [isManaged, setIsManaged] = useState(null)
  useEffect(() => {
    let cancelled = false
    supabase.rpc('parish_is_managed', { p_parish_id: id })
      .then(({ data }) => { if (!cancelled) setIsManaged(!!data) })
    return () => { cancelled = true }
  }, [id])

  const {
    parish,
    loading,
    error,
    followerCount,
    isFollowing,
    isMyParish,
    followLoading,
    follow,
    setAsMyParish,
    unsetMyParish,
    cluster,
  } = useParish(id)

  // Must be before early returns — hooks cannot come after conditional returns
  useEffect(() => {
    if (parish?.name) document.title = `${parish.name} | inFold`
  }, [parish?.name])

  if (loading) return <ParishPageSkeleton />

  if (error || !parish) {
    return (
      <div className="min-h-screen bg-cream md:pl-60 flex items-center justify-center p-8">
        <div className="text-center">
          <BuildingLibraryIcon className="w-12 h-12 text-gray-200 mx-auto mb-3" />
          <p className="font-bold text-navy mb-1">{t('parish:page.parish_not_found', 'Parish not found')}</p>
          <p className="text-gray-500 text-sm mb-4">{t('parish:page.this_parish_may_have_been_removed', 'This parish may have been removed.')}</p>
          <Link to="/directory" className="text-navy text-sm font-semibold hover:underline">
            {tx('← Back to directory')}
          </Link>
        </div>
      </div>
    )
  }

  // Mass & Confession button: open About at the times
  const listed = (x) => !!x && Object.keys(x).length > 0
  const timesTarget = listed(parish.mass_times) ? 'mass-times' : listed(parish.confession_times) ? 'confession-times' : null
  function showTimes() {
    setActiveTab('about')
    setTimeout(() => {
      const el = document.getElementById(timesTarget)
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      el?.focus({ preventScroll: true })
    }, 80)
  }

  return (
    <div className="min-h-screen bg-cream md:pl-60">

      {/* ── Header ── */}
      <div className="bg-navy relative">
        {/* Back button */}
        <button
          onClick={goBack}
          aria-label={t('parish:page.back', 'Back')}
          className="absolute top-2 left-2 text-white/80 hover:text-white min-w-[44px] min-h-[44px] px-2 flex items-center gap-1 text-sm transition-colors"
        >
          <ArrowLeftIcon className="w-4 h-4" />
          <span className="hidden sm:inline" aria-hidden="true">{t('parish:page.back', 'Back')}</span>
        </button>

        <div className="px-4 pt-14 pb-5 max-w-3xl mx-auto">
          {/* Parish icon + name */}
          <div className="flex items-start gap-4">
            <ParishPicture src={parish.avatar_url} iconClass="w-7 h-7 text-white"
              className={`bg-white/10 rounded-2xl ring-1 ring-white/15 ${parish.avatar_url ? 'w-20 h-20' : 'w-14 h-14'}`} />
            <div className="flex-1 min-w-0">
              <div className="flex items-start gap-2 flex-wrap">
                <h1 className="text-white font-bold text-lg leading-snug">{parish.name}</h1>
                {parish.is_official && (
                  <CheckBadgeIcon className="w-5 h-5 text-gold flex-shrink-0 mt-0.5" title={t('parish:page.official_parish_page', 'Official Parish Page')} />
                )}
              </div>
              <p className="text-gray-500 text-sm mt-0.5">
                {[parish.city, parish.state].filter(Boolean).join(', ')}
                {parish.diocese ? ` · ${parish.diocese}` : ''}
              </p>
              <p className="text-gray-500 text-xs mt-1">
                {followerCount === 1
                  ? t('parish:page.parishioners_one', '{{count}} parishioner here', { count: followerCount.toLocaleString() })
                  : t('parish:page.parishioners_other', '{{count}} parishioners here', { count: followerCount.toLocaleString() })}
              </p>
              {cluster && (
                <p className="inline-flex items-center gap-1 text-gold/80 text-xs mt-1">
                  <LinkIcon className="w-3 h-3" />
                  {tx('Part of')}{' '}{cluster.name}
                </p>
              )}
            </div>
          </div>

          {/* Application under review banner */}
          {profile?.pending_pastor_parish_id === id && (!adminRole || adminRole === 'pending') && (
            <div className="mt-4 flex items-start gap-3 bg-amber-400/20 border border-amber-400/30 rounded-2xl px-4 py-3">
              <span className="text-amber-300 text-base flex-shrink-0 mt-0.5">⏳</span>
              <div>
                <p className="text-white font-semibold text-sm">{t('parish:page.application_under_review', 'Application under review')}</p>
                <p className="text-white/70 text-xs mt-0.5">{adminRole === 'pending'
                  ? t('parish:page.provisional_verifying', "Your parish page is live. You can set up Mass times and parish details now; announcements and notifications unlock once we verify your role, usually within 1–2 business days.")
                  : t('parish:page.our_team_is_verifying_your_pastoral', "Our team is verifying your pastoral role — typically within 1–2 business days. We'll email you once approved.")}</p>
              </div>
            </div>
          )}

          {/* Action buttons */}
          <div className="flex gap-2 mt-4 flex-wrap">
            {adminRole && (
              <Link
                to={`/parish-admin/${id}`}
                className="flex items-center gap-2 px-4 py-2.5 bg-gold text-navy rounded-xl text-sm font-semibold hover:bg-gold/90 transition-colors"
              >
                <Cog6ToothIcon className="w-4 h-4" />
                {t('parish:page.manage_parish', 'Manage Parish')}
              </Link>
            )}
            {/* Appointed moderators (migration 099) get the report queue only */}
            {!adminRole && moderatorParishIds.includes(id) && (
              <Link
                to={`/parish/${id}/moderation`}
                className="flex items-center gap-2 px-4 py-2.5 bg-white/15 text-white rounded-xl text-sm font-semibold hover:bg-white/25 transition-colors"
              >
                <ShieldCheckIcon className="w-4 h-4" />
                {t('parish:page.moderation', 'Moderation')}
              </Link>
            )}

            {isMyParish && (
              <div className="flex items-center gap-2 bg-black/20 rounded-xl px-3 py-2">
                <CheckBadgeIcon className="w-4 h-4 text-gold flex-shrink-0" />
                <span className="text-sm text-gold font-semibold">{t('parish:page.your_home_parish', 'Your home parish')}</span>
                <button
                  onClick={unsetMyParish}
                  className="-my-3 -mr-3 w-11 h-11 flex items-center justify-center text-white/75 hover:text-white transition-colors"
                  aria-label={t('parish:page.remove_as_my_home_parish', 'Remove as my home parish')}
                  title={t('parish:page.remove_as_my_home_parish', 'Remove as my home parish')}
                >
                  <XMarkIcon className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Following: a quiet button; unfollowing takes a second tap */}
            <button
              onClick={() => {
                if (!isFollowing || confirmUnfollow) { setConfirmUnfollow(false); follow(); return }
                setConfirmUnfollow(true)
                setTimeout(() => setConfirmUnfollow(false), 3500)
              }}
              disabled={followLoading}
              aria-pressed={isFollowing}
              className={`flex items-center justify-center gap-1.5 text-sm font-semibold px-5 py-2.5 rounded-xl transition-colors disabled:opacity-60 ${
                !isFollowing ? 'flex-1 sm:flex-none bg-gold text-navy hover:bg-gold/90'
                  : confirmUnfollow ? 'bg-red-600/80 text-white'
                  : 'bg-white/10 text-white/85 hover:bg-white/20'
              }`}
            >
              {followLoading ? '…'
                : !isFollowing ? t('parish:page.follow_parish', 'Follow Parish')
                : confirmUnfollow ? t('parish:page.tap_again_unfollow', 'Tap again to unfollow')
                : <><CheckIcon className="w-4 h-4" aria-hidden="true" />{t('parish:page.following', 'Following')}</>}
            </button>

            {!isMyParish && (
              <button
                onClick={setAsMyParish}
                className="flex-1 sm:flex-none text-sm font-semibold px-5 py-2.5 rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors"
              >
                {t('parish:page.set_as_my_parish', 'Set as my parish')}
              </button>
            )}

            {/* Straight to the times in About */}
            {timesTarget && (
              <button type="button" onClick={showTimes}
                className="flex items-center gap-1.5 text-sm font-semibold px-4 py-2.5 rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors"
              >
                <ClockIcon className="w-4 h-4" aria-hidden="true" />
                {t('parish:page.mass_confession', 'Mass & Confession')}
              </button>
            )}

            <button
              onClick={() => setShowContact(true)}
              className="flex items-center gap-1.5 text-sm font-semibold px-4 py-2.5 rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors"
            >
              <EnvelopeIcon className="w-4 h-4" />
              {t('parish:page.contact', 'Contact')}
            </button>

            <BulletinButton parishId={id}
              className="flex items-center gap-1.5 text-sm font-semibold px-4 py-2.5 rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors" />

            {/* Online giving: opens the parish's own giving page (migration 118) */}
            {parish.giving_url && (
              <button
                onClick={() => openExternal(parish.giving_url)}
                className="flex items-center gap-1.5 text-sm font-semibold px-4 py-2.5 rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors"
              >
                <HeartIcon className="w-4 h-4" aria-hidden="true" />
                {t('parish:page.give', 'Give')}
              </button>
            )}

            {/* Unmanaged parish: its pastor, clergy or staff can set it up
                (signup asks the role; the team verifies) */}
            {canPurchaseInApp && profile && !adminRole && !profile?.pending_pastor_parish_id && isManaged === false && (
              <button
                onClick={() => navigate(`/pastor-setup?parish_id=${id}`)}
                className="w-full sm:w-auto flex items-center gap-1.5 text-sm font-semibold px-4 py-2.5 rounded-xl bg-gold text-navy hover:bg-gold/90 transition-colors mt-1 sm:mt-0"
              >
                <BuildingLibraryIcon className="w-4 h-4" />
                {['ordained', 'religious'].includes(profile?.vocation_state)
                  ? t('parish:page.apply_to_manage_this_parish', 'Apply to manage this parish')
                  : t('parish:page.work_here_set_up', 'Work at this parish? Set it up')}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Tabs ── */}
      <div className="bg-white border-b border-gray-100 sticky sticky-top z-10">
        <div className="max-w-3xl mx-auto flex overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex-1 flex-shrink-0 whitespace-nowrap px-3 min-h-[48px] py-3 text-sm font-semibold border-b-2 transition-colors ${
                activeTab === tab.id
                  ? 'border-navy text-navy'
                  : 'border-transparent text-gray-500 hover:text-gray-600'
              }`}
            >
              {t(`parish:tabs.${tab.id}`, tab.label)}
            </button>
          ))}
        </div>
      </div>

      {/* ── Contact modal ── */}
      {showContact && (
        <ContactModal
          parishId={id}
          parishName={parish.name}
          onClose={() => setShowContact(false)}
        />
      )}

      {/* ── Tab content ── */}
      <div className="max-w-3xl mx-auto pb-24 md:pb-8">
        {/* Not on inFold yet: say so and offer to contact the parish */}
        {activeTab === 'feed' && <ParishNotOnInfold parish={parish} className="mx-4 mt-4" />}
        {activeTab === 'feed' && (isFollowing || isMyParish) && <ParishWelcomeCard parish={parish} className="mx-4 mt-4" />}
        {activeTab === 'feed' && (
          <Feed
            parishId={id}
            showCreatePost={isFollowing || isMyParish}
            emptyMessage={t('parish:page.no_posts_yet', 'No posts yet')}
            emptySubtext={t('parish:page.this_parish_hasn_t_posted_anything', "This parish hasn't posted anything yet.")}
            emptyAction={parish.mass_times && Object.keys(parish.mass_times).length
              ? { label: t('parish:page.see_mass_times', 'See Mass and Confession times'), onClick: showTimes }
              : null}
          />
        )}

        {activeTab === 'events' && (
          <>
            <AdorationSignup parishId={id} />
            <ParishEvents parishId={id} />
          </>
        )}
        {activeTab === 'groups' && <ParishGroups parishId={id} />}
        {activeTab === 'about' && (
          <ParishAbout parish={parish} cluster={cluster} isManaged={isManaged} />
        )}
      </div>
    </div>
  )
}

// ── Contact Parish Modal ────────────────────────────────────
function ContactModal({ parishId, parishName, onClose }) {
  const { t } = useTranslation()
  const { user, profile } = useAuth()
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)

  async function handleSend() {
    if (!body.trim() || !user) return
    setSending(true)
    const { error } = await supabase.from('parish_messages').insert({
      parish_id: parishId,
      sender_id: user.id,
      subject: subject.trim() || null,
      body: body.trim(),
    })
    if (error) {
      toast.error(t('parish:page.could_not_send_message_please_try', 'Could not send message. Please try again.'))
    } else {
      toast.success(t('parish:page.message_sent_to_parish', 'Message sent to parish.'))
      onClose()
    }
    setSending(false)
  }

  return (
    <Modal isOpen onClose={onClose} title={t('parish:page.contact_name', 'Contact {{name}}', { name: parishName })}>
      <p className="text-xs text-gray-500 mb-4">
          {t('parish:page.your_message_will_be_sent_to', 'Your message will be sent to the parish admin inbox.')}
          {profile?.full_name && ' ' + t('parish:page.sent_as', 'Sent as {{name}}.', { name: profile.full_name })}
        </p>
        <input
          value={subject}
          onChange={e => setSubject(e.target.value)}
          placeholder={t('parish:page.subject_optional', 'Subject (optional)')}
          className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm mb-3 focus:outline-none focus:border-navy"
        />
        <textarea
          value={body}
          onChange={e => setBody(e.target.value)}
          placeholder={t('parish:page.your_message', 'Your message…')}
          maxLength={5000}
          rows={5}
          className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm resize-none focus:outline-none focus:border-navy"
        />
        <div className="flex gap-2 justify-end mt-4">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700 transition-colors">
            {t('parish:page.cancel', 'Cancel')}
          </button>
          <button
            onClick={handleSend}
            disabled={sending || !body.trim()}
            className="px-5 py-2 bg-navy text-white text-sm font-bold rounded-xl hover:bg-navy/90 disabled:opacity-50 transition-colors"
          >
            {sending ? t('parish:page.sending', 'Sending…') : t('parish:page.send_message', 'Send Message')}
          </button>
        </div>
    </Modal>
  )
}

// ── About tab ──────────────────────────────────────────────
function ParishAbout({ parish, cluster, isManaged }) {
  const { t } = useTranslation()
  const hasContact = parish.address || parish.phone || parish.website || parish.email
  const isIrsBmf   = parish.data_source === 'irs_bmf'

  return (
    <div className="px-4 pt-4 space-y-4 pb-8">

      {parish.description && (
        <div className="bg-white rounded-2xl border border-gray-100 p-4">
          <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-line">{parish.description}</p>
        </div>
      )}

      {/* IRS BMF data quality note */}
      {isIrsBmf && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex items-start gap-3">
          <span className="text-amber-500 text-lg leading-none flex-shrink-0 mt-0.5">ℹ</span>
          <div>
            <p className="text-amber-800 text-sm font-semibold leading-snug">
              {t('parish:page.limited_information_available', 'Limited information available')}
            </p>
            <p className="text-amber-700 text-xs mt-0.5 leading-relaxed">
              {t('parish:page.this_parish_listing_comes_from_public', 'This parish listing comes from public IRS records. Phone, website, and Mass times may not be listed yet.')}
            </p>
            <p className="text-amber-700 text-xs mt-0.5">
              {tx('Know the details? Help us improve —')}{' '}<a
                href={`mailto:info@getinfold.app?subject=${encodeURIComponent(`Correction: ${parish.name} (${parish.city}, ${parish.state})`)}&body=${encodeURIComponent(`Parish ID: ${parish.id}\n\nWhat should change:\n`)}`}
                className="underline font-semibold">{tx('send a correction')}</a>.
            </p>
          </div>
        </div>
      )}

      {hasContact && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="bg-navy px-4 py-3">
            <h2 className="text-white font-bold text-sm">{t('parish:page.contact_location', 'Contact & Location')}</h2>
          </div>
          <div className="divide-y divide-gray-50">
            {parish.address && (
              <a
                href={`https://maps.google.com/?q=${encodeURIComponent(
                  `${parish.address}, ${parish.city}, ${parish.state} ${parish.zip}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-start gap-3 px-4 py-3.5 hover:bg-lightbg transition-colors"
              >
                <MapPinIcon className="w-5 h-5 text-navy flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm text-navy">{parish.address}</p>
                  <p className="text-xs text-gray-500">
                    {[parish.city, [parish.state, parish.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')}
                  </p>
                  <p className="text-xs text-navy font-medium mt-0.5">{t('parish:page.open_in_maps', 'Open in Maps →')}</p>
                </div>
              </a>
            )}
            {parish.phone && (
              <a
                href={`tel:${parish.phone}`}
                className="flex items-center gap-3 px-4 py-3.5 hover:bg-lightbg transition-colors"
              >
                <PhoneIcon className="w-5 h-5 text-navy flex-shrink-0" />
                <span className="text-sm text-navy">{parish.phone}</span>
              </a>
            )}
            {parish.website && (
              <a
                href={parish.website.startsWith('http') ? parish.website : `https://${parish.website}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 px-4 py-3.5 hover:bg-lightbg transition-colors"
              >
                <GlobeAltIcon className="w-5 h-5 text-navy flex-shrink-0" />
                <span className="text-sm text-navy truncate">{parish.website}</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* This week's bulletin */}
      <ParishBulletins parishId={parish.id} />

      {/* Mass Times */}
      {parish.mass_times && Object.keys(parish.mass_times).length ? (
        <MassTimes id="mass-times" massTimes={parish.mass_times} />
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 text-center">
          <p className="text-gray-500 text-sm">{t('parish:page.mass_times_not_listed', 'Mass times not listed.')}</p>
          {parish.website && (
            <a
              href={parish.website.startsWith('http') ? parish.website : `https://${parish.website}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-navy text-sm font-semibold hover:underline mt-1 inline-block"
            >
              {t('parish:page.visit_parish_website', 'Visit parish website →')}
            </a>
          )}
        </div>
      )}

      {/* Confession times: same day/time rows as Mass times (migration 122) */}
      {parish.confession_times && Object.keys(parish.confession_times).length > 0 && (
        <MassTimes id="confession-times" massTimes={parish.confession_times} title={t('parish:page.confession_times', 'Confession')}>
          <Link to="/faith/examination" className="inline-block mt-3 text-sm font-semibold text-navy underline underline-offset-2">
            {t('parish:page.prepare_confession', 'Prepare: examination of conscience')}
          </Link>
        </MassTimes>
      )}

      {/* Parish cluster — sibling parishes */}
      {cluster && cluster.parishes.length > 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="bg-navy px-4 py-3">
            <p className="text-gold text-[10px] font-semibold uppercase tracking-widest mb-0.5">
              {cluster.name}
            </p>
            <p className="text-white/70 text-xs">{t('parish:page.other_parishes_in_this_cluster', 'Other parishes in this cluster')}</p>
          </div>
          <div className="divide-y divide-gray-50">
            {cluster.parishes.map(p => (
              <Link
                key={p.id}
                to={`/parish/${p.id}`}
                className="flex items-center gap-3 px-4 py-3.5 hover:bg-lightbg transition-colors"
              >
                <div className="w-8 h-8 bg-navy/10 rounded-xl flex items-center justify-center flex-shrink-0">
                  <BuildingLibraryIcon className="w-4 h-4 text-navy" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-navy truncate">{p.name}</p>
                  {p.city && (
                    <p className="text-xs text-gray-500">{p.city}, {p.state}</p>
                  )}
                </div>
                <ArrowLeftIcon className="w-3.5 h-3.5 text-gray-300 rotate-180 flex-shrink-0" />
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* B2B prompt */}
      {!parish.is_official && isManaged === false && (
        <div className="bg-navy/5 border border-navy/10 rounded-2xl p-4">
          <p className="text-navy text-sm font-semibold mb-1">{t('parish:page.is_this_your_parish', 'Is this your parish?')}</p>
          <p className="text-gray-500 text-xs">
            {t('parish:page.contact_us_to_set_up_your', 'Contact us to set up your official page and manage announcements, events, and more.')}
          </p>
        </div>
      )}
    </div>
  )
}

function MassTimes({ id, massTimes, title, children }) {
  const { t } = useTranslation()
  const next = useNextLabel(massTimes)
  // massTimes can be a string, an array, or an object
  const renderContent = () => {
    if (typeof massTimes === 'string') {
      return <p className="text-sm text-navy whitespace-pre-line">{massTimes}</p>
    }
    if (Array.isArray(massTimes)) {
      return (
        <ul className="space-y-1.5">
          {massTimes.map((t, i) => (
            <li key={i} className="text-sm text-navy flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-gold mt-1.5 flex-shrink-0" />
              {typeof t === 'string' ? t : JSON.stringify(t)}
            </li>
          ))}
        </ul>
      )
    }
    if (typeof massTimes === 'object') {
      return (
        <dl className="space-y-2">
          {Object.entries(massTimes).map(([day, time]) => (
            <div key={day} className="flex items-start gap-3">
              <dt className="text-xs font-semibold text-gray-500 uppercase w-24 flex-shrink-0 pt-0.5">
                {day}
              </dt>
              <dd className="text-sm text-navy">{String(time)}</dd>
            </div>
          ))}
        </dl>
      )
    }
    return null
  }

  return (
    <div id={id} tabIndex={id ? -1 : undefined} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden scroll-mt-32">
      <div className="bg-navy px-4 py-3">
        <h2 className="text-white font-bold text-sm">{title ?? t('parish:page.mass_times', 'Mass Times')}</h2>
      </div>
      <div className="p-4">
        {next && (
          <p className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-navy bg-gold/15 rounded-full px-3 py-1">
            <ClockIcon className="w-4 h-4 text-gold-deep" aria-hidden="true" />
            {t('parish:next.next', 'Next')}: {next}
          </p>
        )}
        {renderContent()}{children}
      </div>
    </div>
  )
}
