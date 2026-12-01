import { friendlyError } from '../utils/errors'
import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeftIcon,
  UserGroupIcon,
  LockClosedIcon,
  CheckIcon,
  EllipsisVerticalIcon,
  TrashIcon,
  Cog6ToothIcon,
  ShieldCheckIcon,
  UserMinusIcon,
  CalendarDaysIcon,
  ClockIcon,
  MapPinIcon,
  PaperAirplaneIcon,
  BuildingLibraryIcon,
  FlagIcon,
} from '@heroicons/react/24/outline'
import ReportModal from '../components/shared/ReportModal'
import { reportContent } from '../lib/reports'
import { useTranslation } from 'react-i18next'
import { toast } from '../components/shared/Toast'
import ConfirmDeleteButton from '../components/shared/ConfirmDeleteButton'
import { format, isPast, isSameDay } from 'date-fns'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth.jsx'
import { useGroup, useGroupMembers, useGroupJoin, useGroupMemberships } from '../hooks/useGroups'
import { GroupAvatar } from '../components/groups/GroupCard'
import { GroupPageSkeleton } from '../components/shared/skeletons'
import Feed from '../components/feed/Feed'
import Modal from '../components/shared/Modal'
import EventRsvpButtons from '../components/shared/EventRsvpButtons'
import useGoBack from '../hooks/useGoBack'

const TABS = [
  { id: 'feed',    label: 'tab_feed' },
  { id: 'chat',    label: 'Chat' },
  { id: 'events',  label: 'tab_events' },
  { id: 'members', label: 'tab_members' },
  { id: 'about',   label: 'tab_about' },
]

export default function GroupPage() {
  const { t } = useTranslation('groups')
  const { id } = useParams()
  const navigate = useNavigate()
  const goBack = useGoBack('/groups')
  const { user, profile } = useAuth()

  // ?tab=events etc. opens a tab directly (e.g. from an event reminder)
  const [activeTab, setActiveTab] = useState(() => new URLSearchParams(window.location.search).get('tab') || 'feed')
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [reportGroupOpen, setReportGroupOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')

  const { group, loading, error, refresh: refreshGroup } = useGroup(id)
  const { members, loading: membersLoading, refresh: refreshMembers } = useGroupMembers(id)
  const { memberships, memberGroupIds, adminGroupIds, loading: membershipsLoading, refresh: refreshMemberships } = useGroupMemberships()
  const { joinGroup, leaveGroup, requestToJoin, cancelRequest, approveRequest, denyRequest, hasRequested, pendingRequests, loadPendingRequests } = useGroupJoin()

  const isMember = memberGroupIds.has(id)
  const isAdmin = adminGroupIds.has(id)
  const requested = hasRequested(id)

  // Access check: user must follow the group's parish OR be a member of its org
  const [canAccess, setCanAccess] = useState(null) // null = checking

  useEffect(() => {
    if (!group) return
    if (isMember) { setCanAccess(true); return }
    // Wait for memberships: otherwise a member (even the group's admin) was
    // briefly a "non-member", and the parish check started then could finish
    // last and lock them out of their own group
    if (membershipsLoading) return
    let cancelled = false

    const { parish_id, org_id } = group

    if (!parish_id && !org_id) { setCanAccess(true); return } // legacy ungated group

    if (!user) { setCanAccess(false); return }

    const checks = []
    if (parish_id) {
      checks.push(
        supabase.from('parish_follows')
          .select('user_id', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .eq('parish_id', parish_id)
          .then(({ count }) => (count ?? 0) > 0)
      )
      // Also allow if it's their home parish
      if (profile?.parish_id === parish_id) checks.push(Promise.resolve(true))
    }
    if (org_id) {
      checks.push(
        supabase.from('organization_members')
          .select('user_id', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .eq('org_id', org_id)
          .then(({ count }) => (count ?? 0) > 0)
      )
    }

    Promise.all(checks).then(results => {
      if (!cancelled) setCanAccess(results.some(Boolean))
    })
    return () => { cancelled = true }
  }, [group?.id, group?.parish_id, group?.org_id, isMember, membershipsLoading, user?.id, profile?.parish_id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (group?.name) document.title = `${group.name} | inFold`
  }, [group?.name])

  // Admins see a dot on the Members tab when someone is waiting, so load the
  // requests as soon as an admin opens the group (not only on that tab)
  useEffect(() => {
    if (isAdmin) loadPendingRequests(adminGroupIds)
  }, [isAdmin, id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Refresh pending requests when admin views members tab
  function handleTabChange(tabId) {
    setActiveTab(tabId)
    if (tabId === 'members' && isAdmin) {
      loadPendingRequests(adminGroupIds)
    }
  }

  async function handleJoin() {
    if (group.is_private) {
      await requestToJoin(id, group.name)
    } else {
      const result = await joinGroup(id)
      if (!result?.error) {
        await Promise.all([refreshMemberships(), refreshGroup()])
      }
    }
  }

  async function handleLeave() {
    const result = await leaveGroup(id, adminGroupIds)
    if (!result?.error) {
      await Promise.all([refreshMemberships(), refreshGroup()])
    }
    setLeaveOpen(false)
  }

  async function handleDelete() {
    const { error } = await supabase.from('groups').delete().eq('id', id)
    if (error) {
      toast.error('Could not delete group. Please try again.')
      return
    }
    setDeleteOpen(false)
    navigate('/groups')
  }

  async function handleApprove(req) {
    await approveRequest(req.id, req.user.id, id, group.name, () => {
      refreshMembers()
      refreshGroup()
    })
  }

  async function handleDeny(req) {
    await denyRequest(req.id, req.user.id, id, group.name)
  }

  // A missing group never gets an access answer — show not-found, not a skeleton forever
  if (loading || (group && canAccess === null)) return <GroupPageSkeleton />

  if (error || !group) {
    return (
      <div className="min-h-screen bg-cream md:pl-60 flex items-center justify-center p-8">
        <div className="text-center">
          <UserGroupIcon className="w-12 h-12 text-gray-200 mx-auto mb-3" />
          <p className="font-bold text-navy mb-1">{t('group_not_found')}</p>
          <Link to="/groups" className="text-navy text-sm font-semibold hover:underline">
            ← {t('title')}
          </Link>
        </div>
      </div>
    )
  }

  if (canAccess === false) {
    const entityName = group.parish?.name ?? t('groups:locked.this_entity', 'this parish or organization')
    return (
      <div className="min-h-screen bg-cream md:pl-60">
        <div className="bg-navy px-4 pt-14 pb-5 max-w-3xl mx-auto flex flex-col items-center text-center">
          <GroupAvatar group={group} size={64} />
          <h1 className="text-white font-bold text-xl mt-3">{group.name}</h1>
          <p className="text-gray-500 text-xs mt-1">{t(`category_${group.category}`)}</p>
        </div>
        <div className="max-w-3xl mx-auto px-4 pt-8 flex flex-col items-center text-center gap-3">
          <LockClosedIcon className="w-10 h-10 text-gray-300" />
          <p className="font-bold text-navy">{t('groups:locked.members_only', 'Members only')}</p>
          <p className="text-sm text-gray-500 max-w-xs">
            {t('groups:locked.for_followers', 'This group is for followers of')} <span className="font-semibold text-navy">{entityName}</span>.{' '}
            {group.org_id ? t('groups:locked.follow_org', 'Follow that organization to join.') : t('groups:locked.follow_parish', 'Follow that parish to join.')}
          </p>
          <Link
            to="/groups"
            className="mt-2 text-sm font-semibold text-navy hover:underline"
          >
            {t('groups:locked.back_to_groups', '← Back to groups')}
          </Link>
        </div>
      </div>
    )
  }

  const rawMemberCount = group.member_count ?? group.group_members?.[0]?.count ?? 0
  const memberCount = typeof rawMemberCount === 'string' ? parseInt(rawMemberCount, 10) || 0 : rawMemberCount
  const memberLabel = memberCount === 1
    ? t('member_count_one', { count: 1 })
    : t('member_count_other', { count: memberCount })

  const myPending = pendingRequests.filter(r => r.group_id === id)

  return (
    <div className="min-h-screen bg-cream md:pl-60">

      {/* ── Header ── */}
      <div className="bg-navy relative">
        <button
          onClick={goBack}
          className="absolute top-2 left-2 text-white/80 hover:text-white min-w-[44px] min-h-[44px] px-2 flex items-center gap-1 text-sm transition-colors"
        >
          <ArrowLeftIcon className="w-4 h-4" />
          <span className="hidden sm:inline">{t('title')}</span>
        </button>

        {isAdmin ? (
          <Link aria-label="Settings"
            to={`/group/${id}/settings`}
            className="absolute top-2 right-2 text-white/80 hover:text-white w-11 h-11 flex items-center justify-center"
          >
            <Cog6ToothIcon className="w-5 h-5" />
          </Link>
        ) : user && (
          <button
            type="button"
            onClick={() => setReportGroupOpen(true)}
            aria-label="Report this group"
            className="absolute top-2 right-2 text-white/80 hover:text-white w-11 h-11 flex items-center justify-center"
          >
            <FlagIcon className="w-5 h-5" />
          </button>
        )}
        <ReportModal
          isOpen={reportGroupOpen}
          onClose={() => setReportGroupOpen(false)}
          title="Report this group"
          onSubmit={(reason, notes) => reportContent('group', id, reason, notes)}
        />

        <div className="px-4 pt-14 pb-5 max-w-3xl mx-auto flex flex-col items-center text-center">
          <GroupAvatar group={group} size={64} />

          <h1 className="text-white font-bold text-xl mt-3 leading-snug">{group.name}</h1>

          <div className="flex items-center gap-2 mt-1 flex-wrap justify-center">
            <span className="text-xs bg-white/15 text-white rounded-full px-2.5 py-0.5">
              {t(`category_${group.category}`)}
            </span>
            {group.is_private && (
              <span className="flex items-center gap-1 text-xs text-white/70">
                <LockClosedIcon className="w-3 h-3" />
                {t('private')}
              </span>
            )}
          </div>

          <p className="text-gray-500 text-xs mt-1.5">{memberLabel}</p>
          {group.parish && (
            <Link
              to={`/parish/${group.parish.id}`}
              className="inline-flex items-center gap-1.5 mt-2 bg-white/10 hover:bg-white/20 text-white text-xs font-medium px-3 py-1.5 rounded-full transition-colors"
            >
              <BuildingLibraryIcon className="w-3.5 h-3.5 text-gold flex-shrink-0" />
              {group.parish.name}
              {group.parish.city && (
                <span className="text-white/75">· {group.parish.city}{group.parish.state ? `, ${group.parish.state}` : ''}</span>
              )}
            </Link>
          )}

          {/* Action buttons */}
          <div className="mt-4 flex gap-2 flex-wrap justify-center">
            {isMember ? (
              <button
                onClick={() => setLeaveOpen(true)}
                className="flex items-center gap-1.5 text-sm font-semibold px-5 py-2.5 rounded-xl bg-white/20 text-white hover:bg-white/30 transition-colors"
              >
                <CheckIcon className="w-4 h-4" />
                {t('joined')}
              </button>
            ) : requested ? (
              <ConfirmDeleteButton
                aria-label={`${t('request_sent')}. ${t('cancel_request')}`}
                title={t('cancel_request_title')}
                message={t('cancel_request_body', { name: group.name })}
                confirmLabel={t('cancel_request')}
                cancelLabel={t('keep_request')}
                onConfirm={() => cancelRequest(id)}
                className="text-sm font-semibold px-5 py-2.5 rounded-xl bg-white/10 text-white/80 hover:bg-white/20 transition-colors"
              >
                {t('request_sent')}
              </ConfirmDeleteButton>
            ) : (
              <button
                onClick={handleJoin}
                className="text-sm font-semibold px-5 py-2.5 rounded-xl bg-gold text-navy hover:bg-gold/90 transition-colors"
              >
                {group.is_private ? t('request') : t('join')}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Tabs ── */}
      <div className="bg-white border-b border-gray-100 sticky sticky-top z-10">
        <div className="max-w-3xl mx-auto flex overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
          {TABS.map(tab => (
            <button
              key={tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={`flex-1 flex-shrink-0 whitespace-nowrap px-3 min-h-[48px] py-3 text-sm font-semibold border-b-2 transition-colors relative ${
                activeTab === tab.id
                  ? 'border-navy text-navy'
                  : 'border-transparent text-gray-500 hover:text-gray-600'
              }`}
            >
              {tab.id === 'chat' ? tab.label : t(tab.label)}
              {tab.id === 'members' && isAdmin && myPending.length > 0 && (
                <span className="absolute top-2 right-3 w-2 h-2 bg-red-500 rounded-full" />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ── Tab content ── */}
      <div className="max-w-3xl mx-auto pb-24 md:pb-8">
        {activeTab === 'feed' && (
          <Feed
            groupId={id}
            showCreatePost={isMember}
            emptyMessage={t('feed_empty')}
            emptySubtext={t('feed_empty_body')}
          />
        )}

        {activeTab === 'chat' && (
          <GroupChat groupId={id} userId={user?.id} isMember={isMember} />
        )}

        {activeTab === 'events' && <GroupEvents groupId={id} isAdmin={isAdmin} userId={user?.id} t={t} />}

        {activeTab === 'members' && (
          <GroupMembers
            members={members}
            loading={membersLoading}
            pendingRequests={myPending}
            isAdmin={isAdmin}
            currentUserId={user?.id}
            groupId={id}
            onApprove={handleApprove}
            onDeny={handleDeny}
            onRefresh={() => { refreshMembers(); refreshMemberships(); refreshGroup() }}
            t={t}
          />
        )}

        {activeTab === 'about' && (
          <GroupAbout
            group={group}
            isAdmin={isAdmin}
            onDeleteClick={() => setDeleteOpen(true)}
            t={t}
          />
        )}
      </div>

      {/* ── Leave modal ── */}
      <Modal isOpen={leaveOpen} onClose={() => setLeaveOpen(false)} title={t('leave')} size="sm">
        <p className="text-sm text-gray-600 mb-5">{t('leave_confirm', { name: group.name })}</p>
        <div className="flex gap-3">
          <button
            onClick={() => setLeaveOpen(false)}
            className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            onClick={handleLeave}
            className="flex-1 py-2.5 bg-red-600 text-white rounded-xl text-sm font-semibold hover:bg-red-600"
          >
            {t('leave')}
          </button>
        </div>
      </Modal>

      {/* ── Delete modal ── */}
      <Modal isOpen={deleteOpen} onClose={() => { setDeleteOpen(false); setDeleteConfirmText('') }} title={t('delete_group')} size="sm">
        <p className="text-sm text-gray-600 mb-3">{t('delete_confirm', { name: group.name })}</p>
        <p className="text-xs text-gray-500 mb-2">Type <strong>{group.name}</strong> to confirm:</p>
        <input
          type="text"
          value={deleteConfirmText}
          onChange={e => setDeleteConfirmText(e.target.value)}
          placeholder={group.name}
          className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-red-300"
        />
        <div className="flex gap-3">
          <button
            onClick={() => { setDeleteOpen(false); setDeleteConfirmText('') }}
            className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            onClick={handleDelete}
            disabled={deleteConfirmText !== group.name}
            className="flex-1 py-2.5 bg-red-600 text-white rounded-xl text-sm font-semibold hover:bg-red-600 disabled:opacity-40"
          >
            {t('delete_group')}
          </button>
        </div>
      </Modal>
    </div>
  )
}

// ── GroupChat ──────────────────────────────────────────────
const CHAT_SELECT = 'id, user_id, content, created_at, is_deleted, profiles(id, full_name, avatar_url)'
const byTime = (list) => list.sort((a, b) => new Date(a.created_at) - new Date(b.created_at))

function GroupChat({ groupId, userId, isMember }) {
  const { t } = useTranslation('groups')
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(true)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [deletingId, setDeletingId] = useState(null)
  const [reportId, setReportId] = useState(null)
  const bottomRef = useRef(null)

  // Your own message arrives twice (send + realtime echo); keep one, in
  // the order they were sent rather than the order they reached you
  const addMessage = useCallback((msg) => {
    setMessages(prev => prev.some(m => m.id === msg.id) ? prev : byTime([...prev, msg]))
  }, [])

  const deleteMessage = useCallback(async (msgId) => {
    setDeletingId(msgId)
    const { error } = await supabase
      .from('group_chat_messages')
      .update({ is_deleted: true })
      .eq('id', msgId)
      .eq('user_id', userId)
    if (!error) setMessages(prev => prev.filter(m => m.id !== msgId))
    setDeletingId(null)
  }, [userId])

  // Load messages: the newest 100, oldest first
  useEffect(() => {
    if (!groupId) return
    setLoading(true)
    let cancelled = false
    const fetchMessages = () => supabase
      .from('group_chat_messages')
      .select(CHAT_SELECT)
      .eq('group_id', groupId)
      .eq('is_deleted', false)
      .order('created_at', { ascending: false })
      .limit(100)
      .then(({ data }) => {
        if (cancelled) return
        setMessages((data ?? []).reverse())
        setLoading(false)
      })
    fetchMessages()
    // A realtime channel can go quiet in a tab left open for hours; catch
    // up whenever the app comes back into view
    const onVisible = () => { if (document.visibilityState === 'visible') fetchMessages() }
    document.addEventListener('visibilitychange', onVisible)

    // Realtime
    const channel = supabase
      .channel(`group_chat_${groupId}_${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'group_chat_messages',
        filter: `group_id=eq.${groupId}`,
      }, async (payload) => {
        const { data } = await supabase
          .from('group_chat_messages')
          .select(CHAT_SELECT)
          .eq('id', payload.new.id)
          .single()
        if (data && !data.is_deleted) addMessage(data)
      })
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'group_chat_messages',
        filter: `group_id=eq.${groupId}`,
      }, (payload) => {
        if (payload.new.is_deleted) {
          setMessages(prev => prev.filter(m => m.id !== payload.new.id))
        }
      })
      .subscribe()

    return () => {
      cancelled = true
      supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [groupId, addMessage])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'auto' })
  }, [messages.length])

  const send = useCallback(async (e) => {
    e.preventDefault()
    if (!draft.trim() || !userId || !isMember || sending) return
    setSending(true)
    const content = draft.trim()
    setDraft('')
    const { data, error } = await supabase.from('group_chat_messages')
      .insert({ group_id: groupId, user_id: userId, content })
      .select(CHAT_SELECT)
      .single()
    setSending(false)
    // Show it right away rather than waiting for realtime to echo it back
    if (data) addMessage(data)
    if (error) {
      setDraft(content) // keep what they wrote
      toast.error(friendlyError(error, 'Message not sent. Please try again.'))
    }
  }, [draft, userId, isMember, sending, groupId, addMessage])

  if (!isMember) {
    return (
      <div className="px-4 pt-4">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 text-center">
          <PaperAirplaneIcon className="w-8 h-8 text-gray-200 mx-auto mb-2" />
          <p className="text-navy font-semibold text-sm mb-1">{t('chat_members_only')}</p>
          <p className="text-gray-500 text-xs">{t('chat_members_only_desc')}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col" style={{ height: 'calc(100vh - 220px)', minHeight: '300px' }}>
      <ReportModal
        isOpen={!!reportId}
        onClose={() => setReportId(null)}
        title="Report this message"
        onSubmit={(reason, notes) => reportContent('group_message', reportId, reason, notes)}
      />
      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {loading && (
          <div className="space-y-2">
            {[1,2,3].map(i => <div key={i} className="h-10 rounded-2xl bg-gray-100 animate-pulse" />)}
          </div>
        )}
        {!loading && messages.length === 0 && (
          <div className="text-center py-8">
            <p className="text-gray-500 text-sm">{t('chat_empty')}</p>
          </div>
        )}
        {messages.map((msg) => {
          const isMe = msg.user_id === userId
          const name = msg.profiles?.full_name || 'Member'
          return (
            <div key={msg.id} className={`flex items-end gap-2 group/msg ${isMe ? 'flex-row-reverse' : ''}`}>
              {!isMe && (
                <div className="w-7 h-7 rounded-full bg-navy/10 flex items-center justify-center text-xs font-bold text-navy flex-shrink-0">
                  {name.charAt(0).toUpperCase()}
                </div>
              )}
              <div className={`max-w-[75%] ${isMe ? 'items-end' : 'items-start'} flex flex-col`}>
                {!isMe && <p className="text-[10px] text-gray-500 mb-0.5 ml-1">{name}</p>}
                <div className={`px-3.5 py-2.5 rounded-2xl text-sm ${
                  isMe ? 'bg-navy text-white rounded-br-sm' : 'bg-white text-navy border border-gray-100 rounded-bl-sm'
                }`}>
                  <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                </div>
                <div className={`flex items-center gap-2 mt-0.5 ${isMe ? 'flex-row-reverse' : ''}`}>
                  <p className={`text-[10px] text-gray-500 ${isMe ? 'mr-1' : 'ml-1'}`}>
                    {format(new Date(msg.created_at), 'h:mm a')}
                  </p>
                  {isMe ? (
                    <button
                      onClick={() => deleteMessage(msg.id)}
                      disabled={deletingId === msg.id}
                      className="md:opacity-0 md:group-hover/msg:opacity-100 focus:opacity-100 w-8 h-8 flex items-center justify-center rounded-full text-gray-500 hover:text-red-600 transition-all"
                      title="Delete message"
                      aria-label="Delete message"
                    >
                      <TrashIcon className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      onClick={() => setReportId(msg.id)}
                      className="md:opacity-0 md:group-hover/msg:opacity-100 focus:opacity-100 w-8 h-8 flex items-center justify-center rounded-full text-gray-500 hover:text-navy transition-all"
                      title="Report message"
                      aria-label={`Report message from ${name}`}
                    >
                      <FlagIcon className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <form onSubmit={send} className="bg-white border-t border-gray-100 px-3 py-3 flex items-end gap-2 flex-shrink-0">
        <textarea
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(e) } }}
          placeholder={t('chat_placeholder')}
          rows={1}
          className="flex-1 resize-none border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-navy max-h-28 overflow-y-auto"
          style={{ minHeight: '40px' }}
        />
        <button aria-label="Send"
          type="submit"
          disabled={!draft.trim() || sending}
          className="w-9 h-9 bg-navy text-white rounded-xl flex items-center justify-center flex-shrink-0 hover:bg-navy/90 transition-colors disabled:opacity-40"
        >
          <PaperAirplaneIcon className="w-4 h-4" />
        </button>
      </form>
    </div>
  )
}

// ── GroupEvents ────────────────────────────────────────────
const EMPTY_EVENT_FORM = { title: '', start_time: '', end_time: '', location: '', description: '' }

function GroupEvents({ groupId, isAdmin, userId, t }) {
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [showPast, setShowPast] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState(EMPTY_EVENT_FORM)
  const [saving, setSaving] = useState(false)

  const load = useCallback(() => {
    if (!groupId) return
    supabase
      .from('events')
      .select('id, title, description, start_time, end_time, location, rsvp_count')
      .eq('group_id', groupId)
      .order('start_time', { ascending: true })
      .then(({ data }) => {
        setEvents(data ?? [])
        setLoading(false)
      })
  }, [groupId])

  useEffect(() => { load() }, [load])

  async function handleCreate(e) {
    e.preventDefault()
    if (!form.title.trim() || !form.start_time) return
    setSaving(true)
    const { error } = await supabase.from('events').insert({
      group_id: groupId,
      creator_id: userId,
      title: form.title.trim(),
      description: form.description.trim() || null,
      start_time: new Date(form.start_time).toISOString(),
      end_time: form.end_time ? new Date(form.end_time).toISOString() : null,
      location: form.location.trim() || null,
    })
    setSaving(false)
    if (error) {
      toast.error(t('event_create_failed'))
      return
    }
    toast.success(t('event_created'))
    setForm(EMPTY_EVENT_FORM)
    setFormOpen(false)
    load()
  }

  const field = 'w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-navy'
  const adminBar = isAdmin && (
    <div className="mb-3">
      {!formOpen ? (
        <button
          onClick={() => setFormOpen(true)}
          className="flex items-center gap-1.5 bg-navy text-white text-sm font-semibold px-4 py-2 rounded-xl min-h-[44px]"
        >
          <CalendarDaysIcon className="w-4 h-4" />
          {t('new_event')}
        </button>
      ) : (
        <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3">
          <input className={field} placeholder={t('event_title')} aria-label={t('event_title')} value={form.title}
            onChange={e => setForm(f => ({ ...f, title: e.target.value.slice(0, 120) }))} required />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs text-gray-500">{t('event_starts')}
              <input type="datetime-local" className={field} value={form.start_time}
                onChange={e => setForm(f => ({ ...f, start_time: e.target.value }))} required />
            </label>
            <label className="text-xs text-gray-500">{t('event_ends')}
              <input type="datetime-local" className={field} value={form.end_time} min={form.start_time || undefined}
                onChange={e => setForm(f => ({ ...f, end_time: e.target.value }))} />
            </label>
          </div>
          <input className={field} placeholder={t('event_location')} aria-label={t('event_location')} value={form.location}
            onChange={e => setForm(f => ({ ...f, location: e.target.value.slice(0, 200) }))} />
          <textarea className={field} rows={3} placeholder={t('event_description')} aria-label={t('event_description')} value={form.description}
            onChange={e => setForm(f => ({ ...f, description: e.target.value.slice(0, 1000) }))} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { setFormOpen(false); setForm(EMPTY_EVENT_FORM) }}
              className="px-4 py-2 text-sm font-medium text-gray-500 hover:text-navy min-h-[40px]">
              {t('common:actions.cancel')}
            </button>
            <button type="submit" disabled={saving || !form.title.trim() || !form.start_time}
              className="px-4 py-2 text-sm font-semibold bg-navy text-white rounded-lg disabled:opacity-40 min-h-[40px]">
              {t('event_create')}
            </button>
          </div>
        </form>
      )}
    </div>
  )

  if (loading) {
    return (
      <div className="px-4 pt-4 space-y-3">
        {[1, 2].map(i => (
          <div key={i} className="bg-white rounded-2xl h-24 animate-pulse border border-gray-100" />
        ))}
      </div>
    )
  }

  const upcoming = events.filter(e => !isPast(new Date(e.start_time)))
  const past = events.filter(e => isPast(new Date(e.start_time)))
  const displayed = showPast ? past : upcoming

  if (events.length === 0) {
    return (
      <div className="px-4 pt-4">
        {adminBar}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-8 text-center">
          <CalendarDaysIcon className="w-10 h-10 text-gray-200 mx-auto mb-3" />
          <p className="font-semibold text-navy text-sm">{t('no_events')}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="px-4 pt-4 pb-8 space-y-3">
      {adminBar}
      {past.length > 0 && (
        <div className="flex bg-lightbg rounded-xl p-0.5 w-fit">
          <button
            onClick={() => setShowPast(false)}
            className={`text-xs font-semibold px-4 py-2 rounded-lg transition-colors ${!showPast ? 'bg-white text-navy shadow-sm' : 'text-gray-500'}`}
          >
            Upcoming ({upcoming.length})
          </button>
          <button
            onClick={() => setShowPast(true)}
            className={`text-xs font-semibold px-4 py-2 rounded-lg transition-colors ${showPast ? 'bg-white text-navy shadow-sm' : 'text-gray-500'}`}
          >
            Past ({past.length})
          </button>
        </div>
      )}
      {displayed.map(event => <GroupEventCard key={event.id} event={event} />)}
    </div>
  )
}

function GroupEventCard({ event }) {
  const start = new Date(event.start_time)
  const end = event.end_time ? new Date(event.end_time) : null
  const past = isPast(start)

  return (
    <div className={`bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden ${past ? 'opacity-60' : ''}`}>
      <div className="flex">
        <div className="bg-navy w-16 flex-shrink-0 flex flex-col items-center justify-center py-4">
          <p className="text-gold text-xs font-bold uppercase tracking-wider">{format(start, 'MMM')}</p>
          <p className="text-white font-bold text-2xl leading-none">{format(start, 'd')}</p>
          <p className="text-gray-500 text-xs">{format(start, 'EEE')}</p>
        </div>
        <div className="flex-1 px-4 py-3 min-w-0">
          <p className="font-bold text-navy text-sm leading-snug">{event.title}</p>
          <div className="flex items-center gap-3 mt-1.5 flex-wrap">
            <span className="flex items-center gap-1 text-xs text-gray-500">
              <ClockIcon className="w-3.5 h-3.5 text-gray-500" />
              {format(start, 'h:mm a')}
              {end && !isSameDay(start, end) ? ` – ${format(end, 'MMM d')}` : end ? ` – ${format(end, 'h:mm a')}` : ''}
            </span>
            {event.location && (
              <span className="flex items-center gap-1 text-xs text-gray-500 truncate">
                <MapPinIcon className="w-3.5 h-3.5 text-gray-500 flex-shrink-0" />
                <span className="truncate">{event.location}</span>
              </span>
            )}
          </div>
          {event.description && (
            <p className="text-xs text-gray-500 mt-1.5 line-clamp-2">{event.description}</p>
          )}
          {!past && <EventRsvpButtons eventId={event.id} />}
        </div>
      </div>
    </div>
  )
}

// ── GroupMembers ───────────────────────────────────────────
function GroupMembers({ members, loading, pendingRequests, isAdmin, currentUserId, groupId, onApprove, onDeny, onRefresh, t }) {
  const [openMenuId, setOpenMenuId] = useState(null)
  const [removing, setRemoving] = useState(null) // member to confirm removing

  async function handlePromote(userId) {
    const { data, error } = await supabase
      .from('group_members')
      .update({ role: 'moderator' })
      .eq('group_id', groupId)
      .eq('user_id', userId)
      .select('user_id')
    // RLS turns a disallowed change into "0 rows" rather than an error
    if (error || !data?.length) { toast.error('Could not promote member.'); return }
    toast.success(t('promoted_moderator', 'Now a group moderator.'))
    setOpenMenuId(null)
    onRefresh()
  }

  async function handleRemove(userId) {
    const { data, error } = await supabase
      .from('group_members')
      .delete()
      .eq('group_id', groupId)
      .eq('user_id', userId)
      .select('user_id')
    // RLS turns a disallowed change into "0 rows" rather than an error
    if (error || !data?.length) { toast.error('Could not remove member.'); return }
    toast.success('Removed from the group.')
    setOpenMenuId(null)
    setRemoving(null)
    onRefresh()
  }

  if (loading) {
    return (
      <div className="px-4 pt-4 space-y-2">
        {[1, 2, 3].map(i => (
          <div key={i} className="bg-white rounded-xl h-14 animate-pulse border border-gray-100" />
        ))}
      </div>
    )
  }

  return (
    <div className="px-4 pt-4 pb-8 space-y-4">
      {/* Pending requests (admin only) */}
      {isAdmin && pendingRequests.length > 0 && (
        <section>
          <p className="text-xs font-bold text-gold uppercase tracking-widest mb-2">
            {t('pending_requests')} ({pendingRequests.length})
          </p>
          <div className="space-y-2">
            {pendingRequests.map(req => (
              <div key={req.id} className="bg-white rounded-xl border border-amber-100 shadow-sm p-3 flex items-center gap-3">
                {req.user.avatar_url ? (
                  <img src={req.user.avatar_url} alt="" className="w-9 h-9 rounded-full object-cover flex-shrink-0" />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-navy/10 flex items-center justify-center flex-shrink-0">
                    <span className="text-navy font-bold text-sm">{req.user.full_name?.[0] ?? '?'}</span>
                  </div>
                )}
                <p className="flex-1 text-sm font-semibold text-navy truncate">{req.user.full_name}</p>
                <div className="flex gap-2 flex-shrink-0">
                  <button
                    onClick={() => onDeny(req)}
                    className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50"
                  >
                    {t('deny')}
                  </button>
                  <button
                    onClick={() => onApprove(req)}
                    className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-gold text-navy hover:bg-gold/90"
                  >
                    {t('approve')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Member list */}
      <section>
        <p className="text-xs font-bold text-gold uppercase tracking-widest mb-2">
          {t('tab_members')} ({members.length})
        </p>
        {members.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-100 p-8 text-center">
            <UserGroupIcon className="w-10 h-10 text-gray-200 mx-auto mb-3" />
            <p className="text-gray-500 text-sm">{t('no_members')}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {members.map(member => {
              const profile = member.profiles
              const isMe = profile?.id === currentUserId
              return (
                <div key={member.user_id} className="bg-white rounded-xl border border-gray-100 shadow-sm p-3 flex items-center gap-3">
                  {profile?.avatar_url ? (
                    <img src={profile.avatar_url} alt="" className="w-9 h-9 rounded-full object-cover flex-shrink-0" />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-navy/10 flex items-center justify-center flex-shrink-0">
                      <span className="text-navy font-bold text-sm">{profile?.full_name?.[0] ?? '?'}</span>
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-navy truncate">
                      {profile?.full_name ?? 'Unknown'}
                      {isMe && <span className="text-gray-500 font-normal"> (you)</span>}
                    </p>
                    {member.role !== 'member' && (
                      <p className="text-xs text-gold font-semibold">{t(`role_${member.role}`)}</p>
                    )}
                  </div>

                  {/* Admin menu (can't act on yourself or other admins) */}
                  {isAdmin && !isMe && member.role !== 'admin' && (
                    <div className="relative flex-shrink-0">
                      <button aria-label="More options"
                        onClick={() => setOpenMenuId(openMenuId === member.user_id ? null : member.user_id)}
                        className="p-1 text-gray-500 hover:text-gray-600"
                      >
                        <EllipsisVerticalIcon className="w-5 h-5" />
                      </button>
                      {openMenuId === member.user_id && (
                        <div className="absolute right-0 top-7 bg-white border border-gray-100 rounded-xl shadow-lg z-10 min-w-40 overflow-hidden">
                          {member.role === 'member' && (
                            <button
                              onClick={() => handlePromote(member.user_id)}
                              className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-navy hover:bg-lightbg transition-colors"
                            >
                              <ShieldCheckIcon className="w-4 h-4 text-gold" />
                              {t('promote_moderator')}
                            </button>
                          )}
                          <button
                            onClick={() => { setOpenMenuId(null); setRemoving(member) }}
                            className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-red-500 hover:bg-red-50 transition-colors"
                          >
                            <UserMinusIcon className="w-4 h-4" />
                            {t('remove_member')}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

      <Modal isOpen={!!removing} onClose={() => setRemoving(null)} title={t('remove_member_title', 'Remove from the group?')}>
        <p className="text-sm text-gray-600 mb-5">
          {t('remove_member_body', '{{name}} will lose access to the group\'s posts, chat and events. They can ask to join again later.', { name: removing?.user?.full_name || removing?.profiles?.full_name || 'This member' })}
        </p>
        <div className="flex justify-end gap-3">
          <button type="button" onClick={() => setRemoving(null)} className="px-4 min-h-[44px] text-sm font-medium text-gray-600">
            {t('common:actions.cancel', 'Cancel')}
          </button>
          <button type="button" onClick={() => handleRemove(removing.user_id)} className="px-4 min-h-[44px] text-sm font-semibold bg-red-600 text-white rounded-xl">
            {t('remove_member')}
          </button>
        </div>
      </Modal>
    </div>
  )
}

// ── GroupAbout ─────────────────────────────────────────────
function GroupAbout({ group, isAdmin, onDeleteClick, t }) {
  return (
    <div className="px-4 pt-4 pb-8 space-y-4">
      {/* Description */}
      {group.description && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
          <h2 className="text-xs font-bold text-gold uppercase tracking-widest mb-2">About</h2>
          <p className="text-sm text-gray-700 leading-relaxed">{group.description}</p>
        </div>
      )}

      {/* Details */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="bg-navy px-4 py-3">
          <h2 className="text-white font-bold text-sm">Details</h2>
        </div>
        <div className="divide-y divide-gray-50">
          <DetailRow label={t('about_category')} value={t(`category_${group.category}`)} />
          <DetailRow
            label={t('about_privacy')}
            value={group.is_private ? t('private') : t('public')}
          />
          {group.parish && (
            <div className="px-4 py-3">
              <p className="text-xs text-gray-500 mb-2">{t('about_parish')}</p>
              <Link
                to={`/parish/${group.parish.id}`}
                className="flex items-center gap-3 bg-navy/5 hover:bg-navy/10 rounded-xl px-3 py-2.5 transition-colors group"
              >
                <div className="w-9 h-9 rounded-full bg-navy flex items-center justify-center flex-shrink-0">
                  <BuildingLibraryIcon className="w-4.5 h-4.5 text-gold w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-navy group-hover:underline leading-tight">{group.parish.name}</p>
                  {(group.parish.city || group.parish.state) && (
                    <p className="text-xs text-gray-500 mt-0.5">
                      {[group.parish.city, group.parish.state].filter(Boolean).join(', ')}
                    </p>
                  )}
                </div>
                <ArrowLeftIcon className="w-4 h-4 text-gray-300 rotate-180 flex-shrink-0" />
              </Link>
            </div>
          )}
          {group.creator && (
            <DetailRow label={t('about_creator')} value={group.creator.full_name} />
          )}
          {group.created_at && (
            <DetailRow label={t('about_created')} value={format(new Date(group.created_at), 'MMMM d, yyyy')} />
          )}
        </div>
      </div>

      {/* Admin actions */}
      {isAdmin && (
        <div className="space-y-2">
          <Link
            to={`/group/${group.id}/settings`}
            className="flex items-center gap-3 bg-white rounded-xl border border-gray-100 shadow-sm px-4 py-3 text-sm font-semibold text-navy hover:bg-lightbg transition-colors"
          >
            <Cog6ToothIcon className="w-5 h-5 text-gray-500" />
            {t('settings')}
          </Link>
          <button
            onClick={onDeleteClick}
            className="w-full flex items-center gap-3 bg-white rounded-xl border border-red-100 shadow-sm px-4 py-3 text-sm font-semibold text-red-500 hover:bg-red-50 transition-colors"
          >
            <TrashIcon className="w-5 h-5" />
            {t('delete_group')}
          </button>
        </div>
      )}
    </div>
  )
}

function DetailRow({ label, value }) {
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <span className="text-xs font-semibold text-gray-500 w-28 flex-shrink-0 pt-0.5">{label}</span>
      <span className="text-sm text-navy flex-1">{value}</span>
    </div>
  )
}
