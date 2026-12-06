import { askForPush } from '../lib/pushAsk'
import { friendlyError } from '../utils/errors'
import { Link, useSearchParams, useLocation, useNavigate } from 'react-router-dom'
import LinkedText from '../components/shared/LinkedText'
import { mergeThread, OLDER_PAGE } from '../utils/thread'
import TopBar, { TopBarAction } from '../components/shared/TopBar'
import Modal from '../components/shared/Modal'
import { useState, useEffect, useRef, useCallback } from 'react'
import { BuildingLibraryIcon } from '@heroicons/react/24/outline'
import { tx } from '../utils/tx'
import {
  PaperAirplaneIcon,
  ArrowLeftIcon,
  PencilSquareIcon,
  MagnifyingGlassIcon,
  EllipsisVerticalIcon,
  FlagIcon,
  NoSymbolIcon,
} from '@heroicons/react/24/outline'
import ReportModal from '../components/shared/ReportModal'
import { reportContent } from '../lib/reports'
import { useBlockedUsers } from '../hooks/useBlockedUsers'
import { toast } from '../components/shared/Toast'
import { useAuth } from '../hooks/useAuth.jsx'
import { supabase } from '../lib/supabase'
import { createNotification } from '../lib/notifications'
import { READ_EVENT } from '../hooks/useNotifications'
import Avatar from '../components/shared/Avatar'
import { getCached, setCached } from '../lib/pageCache'
import { format, isToday, isYesterday } from 'date-fns'
import { useTranslation } from 'react-i18next'
import i18n from '../utils/i18n'

// ── helpers ────────────────────────────────────────────────
// Keep a thread in the order messages were sent, not the order they arrived
const byTime = (list) => list.sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
function formatTime(ts) {
  const d = new Date(ts)
  if (isToday(d)) return format(d, 'h:mm a')
  if (isYesterday(d)) return i18n.t('common:messages.yesterday')
  return format(d, 'MMM d')
}
// Inside a conversation: older messages show the time too
const messageTime = (ts) => isToday(new Date(ts)) ? format(new Date(ts), 'h:mm a') : format(new Date(ts), 'MMM d, h:mm a')

// ── useConversations ───────────────────────────────────────
// Fetches the list of DM threads (one per conversation partner)
// Tells the nav's unread-DM badge to recount after a thread is read.
export const DMS_READ_EVENT = 'infold:dms-read'

// Reading a thread also clears its "X sent you a message" alerts, so the
// Notifications badge doesn't keep counting messages you've already seen
function markMessageAlertsRead(userId, partnerId) {
  supabase.from('notifications')
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('type', 'direct_message')
    .eq('reference_id', partnerId)
    .eq('is_read', false)
    .select('id')
    .then(({ data }) => {
      if (data?.length) window.dispatchEvent(new CustomEvent(READ_EVENT, { detail: 'messages' }))
    })
}

function useConversations(userId) {
  // Last list seen this session shows at once; load() refreshes it
  const cacheKey = userId ? `convos:${userId}` : null
  const [convos, setConvos] = useState(() => getCached(cacheKey) ?? [])
  const [loading, setLoading] = useState(() => !getCached(cacheKey))
  useEffect(() => { if (!loading) setCached(cacheKey, convos) }, [cacheKey, convos, loading])
  const loadSeq = useRef(0)

  const load = useCallback(async () => {
    if (!userId) { setLoading(false); return }
    // Overlapping reloads (several messages arriving at once) can finish
    // out of order; only the newest one may update the list
    const seq = ++loadSeq.current
    // Newest message with each person (migration 080), newest first
    const { data } = await supabase.rpc('my_conversations')
    if (seq !== loadSeq.current) return

    if (!data) { setLoading(false); return }

    const seen = new Map(data.map(msg => [msg.partner_id, msg]))

    // Fetch partner profiles
    const partnerIds = [...seen.keys()]
    const { data: profiles } = partnerIds.length
      ? await supabase.from('profiles').select('id, full_name, avatar_url').in('id', partnerIds)
      : { data: [] }
    if (seq !== loadSeq.current) return

    const profileMap = Object.fromEntries((profiles ?? []).map(p => [p.id, p]))

    const threads = [...seen.entries()].map(([partnerId, msg]) => ({
      partnerId,
      partner: profileMap[partnerId] ?? { id: partnerId, full_name: 'User', avatar_url: null },
      lastMessage: msg,
      unread: msg.recipient_id === userId && !msg.is_read,
    }))

    setConvos(threads)
    setLoading(false)
  }, [userId])

  useEffect(() => { load() }, [load])

  // Refresh the list when a new message arrives from anyone
  useEffect(() => {
    if (!userId) return
    const channel = supabase
      .channel(`dm_list_${userId}_${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'direct_messages',
        filter: `recipient_id=eq.${userId}`,
      }, () => { load() })
      .subscribe()
    // A realtime channel can go quiet in a tab left open for hours; catch
    // up whenever the app comes back into view
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [userId, load])

  const markRead = useCallback((partnerId) => {
    setConvos(prev => prev.map(c =>
      c.partnerId === partnerId ? { ...c, unread: false } : c
    ))
    window.dispatchEvent(new Event(DMS_READ_EVENT))
  }, [])

  return { convos, loading, reload: load, markRead }
}

// ── useMessages ────────────────────────────────────────────
function useMessages(userId, partnerId, onRead) {
  const { profile } = useAuth()
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(true)
  const [hasOlder, setHasOlder] = useState(false)
  const onReadRef = useRef(onRead)
  useEffect(() => { onReadRef.current = onRead }, [onRead])
  // Sends go out one at a time so quick messages keep the order they were typed
  const sendChain = useRef(Promise.resolve())

  useEffect(() => {
    if (!userId || !partnerId) return
    setLoading(true)
    let cancelled = false

    // The newest 100 messages, oldest first
    const fetchThread = () => supabase
      .from('direct_messages')
      .select('id, sender_id, recipient_id, content, is_read, created_at, org_id, parish_id')
      .or(
        `and(sender_id.eq.${userId},recipient_id.eq.${partnerId}),and(sender_id.eq.${partnerId},recipient_id.eq.${userId})`
      )
      .order('created_at', { ascending: false })
      .limit(OLDER_PAGE)
      .then(({ data }) => {
        if (cancelled || !data) { if (!cancelled) setLoading(false); return }
        const fresh = data.reverse()
        setMessages(prev => mergeThread(prev, fresh))
        setHasOlder(h => h || fresh.length === OLDER_PAGE)
        setLoading(false)
      })

    // Mark all unread messages from this partner as read
    const markRead = () => {
      supabase.from('direct_messages')
        .update({ is_read: true })
        .eq('sender_id', partnerId)
        .eq('recipient_id', userId)
        .eq('is_read', false)
        .then(({ error }) => {
          if (!error) onReadRef.current?.()
        })
      markMessageAlertsRead(userId, partnerId)
    }

    fetchThread()
    markRead()

    // Catch up on anything a quiet realtime channel missed
    const onVisible = () => {
      if (document.visibilityState === 'visible') { fetchThread(); markRead() }
    }
    document.addEventListener('visibilitychange', onVisible)

    // Realtime subscription — new incoming messages
    const channel = supabase
      .channel(`dm_${userId}_${partnerId}_${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'direct_messages',
        filter: `recipient_id=eq.${userId}`,
      }, (payload) => {
        const msg = payload.new
        if (msg.sender_id === partnerId) {
          setMessages(prev => prev.some(m => m.id === msg.id) ? prev : byTime([...prev, msg]))
          // Mark read immediately since thread is open
          supabase.from('direct_messages')
            .update({ is_read: true })
            .eq('id', msg.id)
            .then(({ error }) => { if (!error) onReadRef.current?.() })
          markMessageAlertsRead(userId, partnerId)
        }
      })
      // The sender creates the alert just after the message, so it can land
      // after the read above; you're looking at the thread, so clear it too
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${userId}`,
      }, (payload) => {
        const n = payload.new
        if (n.type === 'direct_message' && n.reference_id === partnerId && !n.is_read) {
          markMessageAlertsRead(userId, partnerId)
        }
      })
      .subscribe()

    return () => {
      cancelled = true
      supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [userId, partnerId])

  const send = useCallback((content) => {
    if (!content.trim() || !userId || !partnerId) return Promise.resolve()
    const run = sendChain.current.then(async () => {
      const { data, error } = await supabase.from('direct_messages').insert({
        sender_id: userId,
        recipient_id: partnerId,
        content: content.trim(),
      }).select().single()
      if (error) return { error }
      if (data) {
        setMessages(prev => byTime([...prev, data]))
        createNotification({
          userId: partnerId,
          type: 'direct_message',
          referenceId: userId,
          message: `${profile?.full_name || 'Someone'} sent you a message`,
          actorId: userId,
        })
      }
    })
    sendChain.current = run.catch(() => {})
    return run
  }, [userId, partnerId, profile?.full_name])

  // Messages sent through an organization's or parish's Contact button:
  // name it on the message, so the admin knows who it was written to
  const [placeNames, setPlaceNames] = useState({})
  const orgKey = [...new Set(messages.map(m => m.org_id).filter(Boolean))].sort().join(',')
  const parishKey = [...new Set(messages.map(m => m.parish_id).filter(Boolean))].sort().join(',')
  useEffect(() => {
    if (!orgKey && !parishKey) return
    let cancelled = false
    Promise.all([
      orgKey ? supabase.from('organizations').select('id, name').in('id', orgKey.split(',')) : { data: [] },
      parishKey ? supabase.from('parishes').select('id, name').in('id', parishKey.split(',')) : { data: [] },
    ]).then(([o, p]) => {
      if (cancelled) return
      const names = {}
      for (const r of [...(o.data ?? []), ...(p.data ?? [])]) names[r.id] = r.name
      setPlaceNames(names)
    })
    return () => { cancelled = true }
  }, [orgKey, parishKey])

  const oldest = messages[0]?.created_at
  const loadOlder = useCallback(async () => {
    const { data, error } = await supabase
      .from('direct_messages')
      .select('id, sender_id, recipient_id, content, is_read, created_at, org_id, parish_id')
      .or(`and(sender_id.eq.${userId},recipient_id.eq.${partnerId}),and(sender_id.eq.${partnerId},recipient_id.eq.${userId})`)
      .lt('created_at', oldest)
      .order('created_at', { ascending: false })
      .limit(OLDER_PAGE)
    if (error) return { error }
    setMessages(prev => [...data.reverse(), ...prev])
    setHasOlder(data.length === OLDER_PAGE)
    return {}
  }, [userId, partnerId, oldest])

  return { messages, loading, send, hasOlder, loadOlder, placeNames }
}

// ── NewConversationModal ───────────────────────────────────
// Only shows users who share a parish, group, or organization with the current user
function NewConversationModal({ userId, onSelect, onClose }) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [connectedUsers, setConnectedUsers] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // Everyone sharing a parish, group or organization with you (migration
    // 080). Fellow parishioners can't be looked up from the client: their
    // home parish and follows are private.
    let cancelled = false
    supabase.rpc('my_message_contacts').then(({ data }) => {
      if (cancelled) return
      setConnectedUsers(data ?? [])
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [userId])

  const filtered = query.trim().length >= 1
    ? connectedUsers.filter(p => p.full_name?.toLowerCase().includes(query.toLowerCase()))
    : connectedUsers

  return (
    <Modal isOpen onClose={onClose} title={t('messages.new_message')} size="sm">
      <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-100">
          <MagnifyingGlassIcon className="w-5 h-5 text-gray-500 flex-shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={t('messages.search_members', 'Search members…')}
            className="flex-1 text-sm text-navy focus:outline-none"
          />
        </div>
        <div className="max-h-80 overflow-y-auto divide-y divide-gray-50">
          {loading && (
            <div className="p-4 text-center text-sm text-gray-500">{t('status.loading')}</div>
          )}
          {!loading && connectedUsers.length === 0 && (
            <div className="p-6 text-center">
              <p className="text-sm font-semibold text-navy mb-1">{t('messages.no_connections', 'No connections yet')}</p>
              <p className="text-xs text-gray-500 leading-relaxed">
                {t('messages.no_connections_hint', 'You can message members who share a parish, group, or organization with you.')}
              </p>
            </div>
          )}
          {!loading && query.trim().length >= 1 && filtered.length === 0 && connectedUsers.length > 0 && (
            <div className="p-4 text-center text-sm text-gray-500">{t('messages.no_members', 'No members found.')}</div>
          )}
          {filtered.map(p => (
            <button
              key={p.id}
              onClick={() => { onSelect(p); onClose() }}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-lightbg transition-colors text-left"
            >
              <Avatar src={p.avatar_url} name={p.full_name || 'U'} size="sm" />
              <span className="text-sm font-medium text-navy">{p.full_name || 'inFold Member'}</span>
            </button>
          ))}
        </div>
    </Modal>
  )
}

// ── ConversationView ───────────────────────────────────────
function ConversationView({ userId, partner, onBack, onRead, onSent, initialDraft = '' }) {
  const { t } = useTranslation()
  const { messages, loading, send, hasOlder, loadOlder, placeNames } = useMessages(userId, partner.id, onRead)
  const [draft, setDraft] = useState(initialDraft)
  const bottomRef = useRef(null)
  const listRef = useRef(null)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const { block } = useBlockedUsers()
  const [menuOpen, setMenuOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [blockOpen, setBlockOpen] = useState(false)
  const name = partner.full_name || t('messages.this_member', 'this member')

  // Report the newest message they sent (moderators see its text); if they
  // haven't written anything, report the person
  function submitReport(reason, notes) {
    const theirs = [...messages].reverse().find((m) => m.sender_id === partner.id)
    return theirs
      ? reportContent('message', theirs.id, reason, notes)
      : reportContent('profile', partner.id, reason, notes)
  }

  async function handleBlock() {
    const { error } = await block(partner.id)
    setBlockOpen(false)
    if (error) { toast.error(t('messages.block_failed', 'Could not block. Please try again.')); return }
    toast.success(t('messages.blocked', '{{name}} has been blocked', { name }))
    onBack()
  }

  // Follow new messages, not older ones being loaded above
  const newestId = messages[messages.length - 1]?.id
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'auto' })
  }, [newestId])

  async function handleOlder() {
    const list = listRef.current
    const fromBottom = list ? list.scrollHeight - list.scrollTop : 0
    setLoadingOlder(true)
    const { error } = await loadOlder()
    setLoadingOlder(false)
    if (error) { toast.error(t('status.error')); return }
    // Stay on the message they were reading
    requestAnimationFrame(() => { if (list) list.scrollTop = list.scrollHeight - fromBottom })
  }

  async function handleSend(e) {
    e.preventDefault()
    if (!draft.trim()) return
    const content = draft
    setDraft('')
    const result = await send(content)
    if (result?.error) {
      setDraft(d => d || content) // keep what they wrote (unless they've started another)
      // 42501 = refused by the database (they've blocked you); retrying won't help
      toast.error(result.error.code === '42501'
        ? t('messages.refused', { name })
        : friendlyError(result.error, t('messages.not_sent')))
      return
    }
    onSent?.()
    askForPush('message')
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="bg-white border-b border-gray-100 px-4 py-1.5 min-h-[57px] flex items-center gap-2 flex-shrink-0">
        <button aria-label={t('actions.back')} onClick={onBack} className="w-11 h-11 -ml-2 flex items-center justify-center rounded-full text-navy hover:bg-lightbg transition-colors md:hidden">
          <ArrowLeftIcon className="w-5 h-5" />
        </button>
        <Link to={`/profile/${partner.id}`} className="flex items-center gap-3 min-w-0 min-h-[44px]">
          <Avatar src={partner.avatar_url} name={partner.full_name || 'U'} size="sm" />
          <h2 className="font-semibold text-navy text-sm truncate">{partner.full_name || t('messages.member', 'inFold Member')}</h2>
        </Link>
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label={t('messages.options', 'Conversation options')}
          aria-haspopup="dialog"
          className="ml-auto w-11 h-11 -mr-2 flex items-center justify-center rounded-full text-gray-500 hover:text-navy hover:bg-lightbg transition-colors"
        >
          <EllipsisVerticalIcon className="w-5 h-5" />
        </button>
      </div>

      <Modal isOpen={menuOpen} onClose={() => setMenuOpen(false)} title={t('messages.options', 'Conversation options')} size="sm">
        <div className="-mx-4 -my-2">
          <button
            type="button"
            onClick={() => { setMenuOpen(false); setReportOpen(true) }}
            className="w-full flex items-center gap-3 px-4 min-h-[52px] text-base text-navy hover:bg-lightbg"
          >
            <FlagIcon className="w-5 h-5" /> {t('messages.report', 'Report conversation')}
          </button>
          <button
            type="button"
            onClick={() => { setMenuOpen(false); setBlockOpen(true) }}
            className="w-full flex items-center gap-3 px-4 min-h-[52px] text-base text-red-600 hover:bg-red-50"
          >
            <NoSymbolIcon className="w-5 h-5" /> {t('messages.block_name', 'Block {{name}}', { name })}
          </button>
        </div>
      </Modal>
      <ReportModal isOpen={reportOpen} onClose={() => setReportOpen(false)} title={t('messages.report_title', 'Report this conversation')} onSubmit={submitReport} />
      <Modal isOpen={blockOpen} onClose={() => setBlockOpen(false)} title={t('messages.block_q', 'Block {{name}}?', { name })} size="sm">
        <p className="text-sm text-gray-600 mb-4">
          {t('messages.block_body', "You won't see their posts, comments, prayer requests or messages, and they won't be able to message you. You can unblock them any time in Settings.")}
        </p>
        <div className="flex gap-3">
          <button type="button" onClick={() => setBlockOpen(false)} className="flex-1 min-h-[44px] border border-gray-200 rounded-xl text-sm font-semibold text-gray-600">{t('actions.cancel')}</button>
          <button type="button" onClick={handleBlock} className="flex-1 min-h-[44px] bg-red-600 text-white rounded-xl text-sm font-semibold">{t('messages.block', 'Block')}</button>
        </div>
      </Modal>

      {/* Messages */}
      <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
        {!loading && hasOlder && (
          <button type="button" onClick={handleOlder} disabled={loadingOlder}
            className="block mx-auto min-h-[44px] px-4 text-sm font-semibold text-navy hover:underline disabled:opacity-60">
            {t('messages.older')}
          </button>
        )}
        {loading && (
          <div className="space-y-2">
            {[1,2,3].map(i => <div key={i} className="h-10 rounded-2xl bg-gray-100 animate-pulse" />)}
          </div>
        )}
        {messages.map((msg) => {
          const isMine = msg.sender_id === userId
          return (
            <div key={msg.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[75%] px-4 py-2.5 rounded-2xl text-sm ${
                isMine ? 'bg-navy text-white rounded-br-sm' : 'bg-white text-navy border border-gray-100 rounded-bl-sm'
              }`}>
                {placeNames[msg.org_id || msg.parish_id] && (
                  <p className={`flex items-center gap-1 text-[11px] font-semibold mb-1 ${isMine ? 'text-gold' : 'text-gold-deep'}`}>
                    <BuildingLibraryIcon className="w-3.5 h-3.5" aria-hidden="true" />
                    {tx('To {{name}}', { name: placeNames[msg.org_id || msg.parish_id] })}
                  </p>
                )}
                <p className="whitespace-pre-wrap break-words"><LinkedText className={isMine ? 'text-white' : 'text-blue-700'}>{msg.content}</LinkedText></p>
                <p className={`text-[10px] mt-1 ${isMine ? 'text-white/75 text-right' : 'text-gray-500'}`}>
                  {messageTime(msg.created_at)}
                </p>
              </div>
            </div>
          )
        })}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <form onSubmit={handleSend} className="bg-white border-t border-gray-100 px-3 py-2 flex items-end gap-2 flex-shrink-0">
        <textarea
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(e) } }}
          placeholder={t('messages.message_placeholder')}
          aria-label={t('messages.message_to', 'Message {{name}}', { name: partner.full_name || '' }).trim()}
          maxLength={2000}
          rows={1}
          className="flex-1 resize-none border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-navy max-h-32 overflow-y-auto"
          style={{ minHeight: '40px' }}
        />
        <button aria-label={t('messages.send', 'Send')}
          type="submit"
          disabled={!draft.trim()}
          className="w-11 h-11 bg-navy text-white rounded-xl flex items-center justify-center flex-shrink-0 hover:bg-navy/90 transition-colors disabled:opacity-40"
        >
          <PaperAirplaneIcon className="w-4 h-4" />
        </button>
      </form>
    </div>
  )
}

// ── MessagesPage ───────────────────────────────────────────
export default function MessagesPage() {
  const { t } = useTranslation()
  useEffect(() => { document.title = `${t('messages.title')} | inFold` }, [t])
  const { user } = useAuth()
  const { convos, loading, reload, markRead } = useConversations(user?.id)
  const [activePartner, setActivePartner] = useState(null)
  const [showNewConvo, setShowNewConvo] = useState(false)

  // /messages?to=<userId> opens (or starts) that conversation — used by the
  // profile "Message" button and "Reply" on parish messages
  // (read from the router so tapping a message alert while already on
  // /messages switches conversations)
  const [searchParams] = useSearchParams()
  const toId = searchParams.get('to')
  // A reply started elsewhere (e.g. the parish inbox) arrives with a draft
  const location = useLocation()
  const startDraft = typeof location.state?.draft === 'string' ? location.state.draft : ''

  // The open conversation is part of the address, so the phone's Back button
  // returns to the list instead of leaving Messages
  const navigate = useNavigate()
  function openConversation(partner) {
    setActivePartner(partner)
    if (partner.id === toId) return
    navigate(`/messages?to=${partner.id}`, { replace: !!toId, state: { fromList: toId ? location.state?.fromList : true } })
  }
  function closeConversation() {
    setActivePartner(null)
    reload()
    if (location.state?.fromList) navigate(-1)
    else navigate('/messages', { replace: true })
  }

  useEffect(() => {
    if (!toId) { setActivePartner(null); return }
    if (!user || toId === user.id || activePartner?.id === toId) return
    supabase.from('profiles').select('id, full_name, avatar_url')
      .eq('id', toId).is('deleted_at', null).maybeSingle()
      .then(({ data }) => { if (data) setActivePartner(data) })
  }, [toId, user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Two-panel layout on desktop; single panel on mobile
  return (
    <div className="min-h-screen bg-cream md:pl-60">
      {/* Desktop: one framed two-pane card with a margin around it (it used
          to float as a narrow column next to a bare cream area) */}
      <div className="max-w-5xl mx-auto md:px-6 md:py-6">
      <div className="chat-viewport flex flex-col md:flex-row bg-white md:rounded-2xl md:border md:border-gray-200 md:shadow-sm md:overflow-hidden">

        {/* Conversation list */}
        <div className={`w-full md:w-80 lg:w-96 md:border-r border-gray-200 bg-white flex flex-col flex-shrink-0 ${activePartner ? 'hidden md:flex' : 'flex'}`}>
          {/* Header */}
          <TopBar variant="navy" title={t('messages.title')} actions={
            <TopBarAction variant="navy" label={t('messages.new_message')} icon={PencilSquareIcon} onClick={() => setShowNewConvo(true)} />
          } />

          {/* List */}
          <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
            {loading && (
              <div className="space-y-0">
                {[1,2,3].map(i => <div key={i} className="h-16 bg-white animate-pulse border-b border-gray-50" />)}
              </div>
            )}
            {!loading && convos.length === 0 && (
              <div className="p-6 text-center">
                <p className="text-navy font-semibold text-sm mb-1">{t('messages.no_messages')}</p>
                <p className="text-gray-500 text-xs">{t('messages.no_messages_hint')}</p>
                <button
                  onClick={() => setShowNewConvo(true)}
                  className="mt-3 text-sm font-semibold text-navy hover:underline"
                >
                  {t('messages.new_message')}
                </button>
              </div>
            )}
            {convos.map(({ partner, lastMessage, unread }) => (
              <button
                key={partner.id}
                onClick={() => { openConversation(partner); markRead(partner.id) }}
                className={`w-full flex items-center gap-3 px-4 py-3 hover:bg-lightbg transition-colors text-left ${
                  activePartner?.id === partner.id ? 'bg-lightbg' : ''
                }`}
              >
                <div className="relative flex-shrink-0">
                  <Avatar src={partner.avatar_url} name={partner.full_name || 'U'} size="sm" />
                  {unread && (
                    <span className="absolute -top-0.5 -right-0.5 w-3 h-3 bg-red-500 rounded-full border-2 border-white" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline justify-between">
                    <p className={`text-sm truncate ${unread ? 'font-bold text-navy' : 'font-medium text-navy'}`}>
                      {partner.full_name || t('messages.member', 'inFold Member')}
                    </p>
                    <p className="text-[10px] text-gray-500 flex-shrink-0 ml-2">
                      {lastMessage?.created_at ? formatTime(lastMessage.created_at) : ''}
                    </p>
                  </div>
                  <p className={`text-xs truncate ${unread ? 'text-navy font-medium' : 'text-gray-500'}`}>
                    {lastMessage?.sender_id === user.id ? `${t('messages.you')}: ` : ''}{lastMessage?.content ?? ''}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Active conversation */}
        <div className={`flex-1 flex flex-col ${activePartner ? 'flex' : 'hidden md:flex'}`}>
          {activePartner ? (
            <ConversationView
              key={activePartner.id}
              userId={user.id}
              partner={activePartner}
              initialDraft={activePartner.id === toId ? startDraft : ''}
              onBack={closeConversation}
              onRead={() => { markRead(activePartner.id); reload() }}
              onSent={reload}
            />
          ) : (
            <div className="flex-1 flex items-center justify-center bg-lightbg/40">
              <div className="text-center">
                <div className="w-16 h-16 bg-white rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-sm">
                  <PaperAirplaneIcon className="w-8 h-8 text-navy/20" />
                </div>
                <p className="text-navy font-semibold text-sm">{t('messages.select', 'Select a conversation')}</p>
                <p className="text-gray-500 text-xs mt-1">{t('messages.or_new', 'or start a new one')}</p>
                <button
                  onClick={() => setShowNewConvo(true)}
                  className="mt-4 text-sm font-semibold text-navy hover:underline"
                >
                  {t('messages.new_message')}
                </button>
              </div>
            </div>
          )}
        </div>

      </div>
      </div>

      {/* New conversation modal */}
      {showNewConvo && (
        <NewConversationModal
          userId={user.id}
          onSelect={(partner) => { openConversation(partner); reload() }}
          onClose={() => setShowNewConvo(false)}
        />
      )}
    </div>
  )
}
