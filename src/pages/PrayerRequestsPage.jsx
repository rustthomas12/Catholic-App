import LinkedText from '../components/shared/LinkedText'
import { friendlyError } from '../utils/errors'
import ReportModal from '../components/shared/ReportModal'
import { reportContent } from '../lib/reports'
import { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeftIcon, UserCircleIcon, FlagIcon, TrashIcon } from '@heroicons/react/24/outline'
import ConfirmDeleteButton from '../components/shared/ConfirmDeleteButton'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../hooks/useAuth.jsx'
import { supabase } from '../lib/supabase'
import Avatar from '../components/shared/Avatar'
import LoadingSpinner from '../components/shared/LoadingSpinner'
import { formatRelativeTime } from '../utils/dates'
import { toast } from '../components/shared/Toast'
import useGoBack from '../hooks/useGoBack'
import SacredIcon from '../components/shared/SacredIcon'

const PAGE_SIZE = 30

// Rows from prayer_request_feed: the author is left out of anonymous
// requests (migration 069), so build the author object only when present
function fromFeed(r) {
  return {
    ...r,
    author: r.author_name ? { id: r.author_id, full_name: r.author_name, avatar_url: r.author_avatar_url } : null,
  }
}

export default function PrayerRequestsPage() {
  const { t } = useTranslation('feed')
  const { user } = useAuth()
  const [reportId, setReportId] = useState(null)
  const goBack = useGoBack('/faith')

  useEffect(() => { document.title = `${t('prayer.title')} | inFold` }, [t])


  const [intentions, setIntentions] = useState([])
  const [loading, setLoading] = useState(true)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)

  const [content, setContent] = useState('')
  const [isAnonymous, setIsAnonymous] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const MAX_CHARS = 280

  const fetchIntentions = useCallback(async (off = 0, append = false) => {
    if (off === 0) setLoading(true)
    else setLoadingMore(true)

    const { data, error } = await supabase
      .from('prayer_request_feed')
      .select('*')
      .order('created_at', { ascending: false })
      .range(off, off + PAGE_SIZE - 1)

    if (error) {
      toast.error(t('common:status.error', { ns: 'common' }))
    } else {
      const normalised = (data ?? []).map(fromFeed)
      setIntentions((prev) => {
        if (!append) return normalised
        const seen = new Set(prev.map((i) => i.id))
        return [...prev, ...normalised.filter((i) => !seen.has(i.id))]
      })
      setHasMore((data ?? []).length === PAGE_SIZE)
    }

    setLoading(false)
    setLoadingMore(false)
  }, [t])

  useEffect(() => {
    fetchIntentions(0, false)
  }, [fetchIntentions])

  // Live inserts can't come through the privacy view (realtime reads the
  // table, which now only shows your own rows); refresh when you come back
  useEffect(() => {
    function onVisible() { if (document.visibilityState === 'visible') fetchIntentions(0, false) }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [fetchIntentions])

  // "Prayed" counts from other people: re-read the counts of the requests on
  // screen every 15 s while the page is visible (realtime can't see other
  // people's requests through the privacy view)
  const loadedIds = intentions.slice(0, 60).map((i) => i.id).join(',')
  useEffect(() => {
    if (!loadedIds) return
    const ids = loadedIds.split(',')
    const tick = async () => {
      if (document.visibilityState !== 'visible') return
      const { data } = await supabase.from('prayer_request_feed').select('id, prayer_count').in('id', ids)
      if (!data?.length) return
      const counts = new Map(data.map((r) => [r.id, r.prayer_count]))
      setIntentions((prev) => {
        let changed = false
        const next = prev.map((i) => {
          const c = counts.get(i.id)
          if (c == null || c === i.prayer_count) return i
          changed = true
          // Never show fewer than the prayer you just added is counted for
          return { ...i, prayer_count: i.is_prayed_by_me ? Math.max(c, 1) : c }
        })
        return changed ? next : prev
      })
    }
    const timer = setInterval(tick, 15000)
    return () => clearInterval(timer)
  }, [loadedIds])

  async function handleSubmit() {
    const trimmed = content.trim()
    if (!trimmed) return
    setSubmitting(true)

    const { data: created, error } = await supabase
      .from('prayer_requests')
      .insert({ author_id: user.id, content: trimmed, is_anonymous: isAnonymous })
      .select('id')
      .single()
    const { data } = created
      ? await supabase.from('prayer_request_feed').select('*').eq('id', created.id).maybeSingle()
      : { data: null }

    setSubmitting(false)

    if (error) {
      toast.error(friendlyError(error, t('common:status.error', { ns: 'common' })))
      return
    }

    if (data) setIntentions((prev) => [fromFeed(data), ...prev])
    setContent('')
    toast.success(t('prayer.success'))
  }

  async function handlePray(intentionId) {
    const intention = intentions.find((i) => i.id === intentionId)
    if (!intention || intention.is_prayed_by_me) return

    setIntentions((prev) =>
      prev.map((i) =>
        i.id === intentionId
          ? { ...i, prayer_count: i.prayer_count + 1, is_prayed_by_me: true }
          : i
      )
    )

    const { error } = await supabase
      .from('prayer_responses')
      .insert({ prayer_request_id: intentionId, user_id: user.id })

    // The author is notified by the database (migration 069)

    if (error) {
      setIntentions((prev) =>
        prev.map((i) =>
          i.id === intentionId
            ? { ...i, prayer_count: i.prayer_count - 1, is_prayed_by_me: false }
            : i
        )
      )
      toast.error(t('common:status.error', { ns: 'common' }))
    }
  }

  async function handleDelete(intentionId) {
    // .select() so a delete that RLS silently skips (0 rows) counts as a failure
    const { data, error } = await supabase
      .from('prayer_requests')
      .delete()
      .eq('id', intentionId)
      .select('id')
    if (error || !data?.length) {
      toast.error(friendlyError(error, t('common:status.error', { ns: 'common' })))
      return
    }
    setIntentions((prev) => prev.filter((i) => i.id !== intentionId))
    toast.success(t('prayer.deleted'))
  }

  function handleLoadMore() {
    // From what's on screen: a refresh resets the list to the first page
    // and new requests push rows down, so a page counter skipped some
    fetchIntentions(intentions.length, true)
  }

  return (
    <div className="min-h-screen bg-cream md:pl-60">
      <ReportModal
        isOpen={!!reportId}
        onClose={() => setReportId(null)}
        title={t('feed:prayer.report_this_prayer_request', 'Report this prayer request')}
        onSubmit={(reason, notes) => reportContent('prayer_request', reportId, reason, notes)}
      />
      <div className="max-w-2xl mx-auto pb-24">

        {/* Header */}
        <div className="bg-navy px-4 py-4 flex items-center gap-3 sticky sticky-top z-10">
          <button aria-label={t('feed:prayer.back', 'Back')}
            onClick={goBack}
            className="p-1 min-h-[44px] min-w-[44px] flex items-center justify-center text-white/70 hover:text-white"
          >
            <ChevronLeftIcon className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-white font-bold text-lg">{t('prayer.title')}</h1>
            <p className="text-white/60 text-xs">{t('prayer.subtitle')}</p>
          </div>
        </div>

        {/* Compose */}
        <div className="bg-white border-b border-gray-100 px-4 py-4">
          <p className="text-sm font-semibold text-navy mb-1">{t('feed:prayer.share_with_everyone', 'Share an intention with everyone on inFold')}</p>
          <p className="text-xs text-gray-500 mb-3">
            {t('feed:prayer.wall_scope', 'Everyone who uses inFold can see and pray for these. For your parish or a group only, post a prayer request in its feed.')}{' '}
            <Link to="/" state={{ filter: 'prayer' }} className="font-semibold text-navy underline underline-offset-2">
              {t('feed:prayer.see_parish_prayers', 'See prayer requests from your parishes and groups')}
            </Link>
          </p>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value.slice(0, MAX_CHARS))}
            placeholder={t('prayer.placeholder')}
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm text-navy resize-none h-20 focus:outline-none focus:ring-2 focus:ring-gold placeholder-gray-400"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 mt-2">
            <label className="flex items-center gap-2 cursor-pointer min-h-[36px]">
              <button
                type="button"
                onClick={() => setIsAnonymous((a) => !a)}
                className={`tap-target relative flex-shrink-0 w-10 h-5 rounded-full transition-colors ${isAnonymous ? 'bg-navy' : 'bg-gray-300'}`}
                role="switch"
                aria-checked={isAnonymous}
                aria-label={t('prayer.anonymous_toggle')}
              >
                <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${isAnonymous ? 'translate-x-5' : 'translate-x-0'}`} />
              </button>
              <span className="text-xs text-gray-600">{t('prayer.anonymous_toggle')}</span>
            </label>
            <div className="flex items-center gap-3">
              <span className={`text-xs ${content.length >= MAX_CHARS - 30 ? 'text-amber-500' : 'text-gray-500'}`}>
                {content.length}/{MAX_CHARS}
              </span>
              <button
                onClick={handleSubmit}
                disabled={!content.trim() || submitting}
                className="bg-gold text-navy text-sm font-bold px-4 py-2 rounded-lg min-h-[36px] disabled:opacity-40 flex items-center gap-1.5"
              >
                {submitting && <LoadingSpinner size="sm" color="navy" />}
                {t('prayer.submit')}
              </button>
            </div>
          </div>
        </div>

        {/* List */}
        {loading ? (
          <div className="flex justify-center py-12">
            <LoadingSpinner />
          </div>
        ) : intentions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <div className="mb-3 text-gold flex justify-center"><SacredIcon name="candle" className="w-10 h-10" /></div>
            <p className="font-semibold text-navy mb-1">{t('feed:prayer.no_intentions_yet', 'No intentions yet')}</p>
            <p className="text-gray-500 text-sm">{t('prayer.empty')}</p>
          </div>
        ) : (
          <div>
            {intentions.map((intention) => (
              <PrayerCard
                key={intention.id}
                intention={intention}
                onPray={handlePray}
                onReport={user && !intention.is_mine ? () => setReportId(intention.id) : null}
                onDelete={intention.is_mine ? () => handleDelete(intention.id) : null}
                t={t}
              />
            ))}
            {hasMore && (
              <div className="flex justify-center py-6">
                <button
                  onClick={handleLoadMore}
                  disabled={loadingMore}
                  className="bg-white border border-gray-200 text-navy text-sm font-medium px-6 py-2.5 rounded-lg min-h-[44px] hover:border-navy transition-colors flex items-center gap-2"
                >
                  {loadingMore && <LoadingSpinner size="sm" color="navy" />}
                  {t('feed.load_more')}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function PrayerCard({ intention, onPray, onReport, onDelete, t }) {
  return (
    <div className="bg-white border-b border-gray-100 px-4 py-4">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          {intention.is_anonymous ? (
            <>
              <UserCircleIcon className="w-8 h-8 text-gray-300" />
              <span className="text-sm text-gray-500 italic">{t('prayer.anonymous')}</span>
            </>
          ) : (
            <>
              <Avatar src={intention.author?.avatar_url} name={intention.author?.full_name} size="sm" />
              <span className="text-sm font-semibold text-navy">{intention.author?.full_name}</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-1">
          <span className="text-xs text-gray-500">{formatRelativeTime(intention.created_at)}</span>
          {onReport && (
            <button
              type="button"
              onClick={onReport}
              aria-label={t('feed:prayer.report_this_prayer_request', 'Report this prayer request')}
              className="w-9 h-9 -mr-2 flex items-center justify-center rounded-full text-gray-500 hover:text-navy hover:bg-lightbg"
            >
              <FlagIcon className="w-4 h-4" />
            </button>
          )}
          {onDelete && (
            <ConfirmDeleteButton
              title={t('prayer.delete_title')}
              message={t('prayer.delete_message')}
              confirmLabel={t('prayer.delete')}
              cancelLabel={t('common:actions.cancel', { ns: 'common', defaultValue: 'Cancel' })}
              onConfirm={onDelete}
              aria-label={t('prayer.delete')}
              className="w-9 h-9 -mr-2 flex items-center justify-center rounded-full text-gray-500 hover:text-red-600 hover:bg-lightbg"
            >
              <TrashIcon className="w-4 h-4" />
            </ConfirmDeleteButton>
          )}
        </div>
      </div>

      <p className="text-sm text-gray-800 leading-relaxed my-2 break-words"><LinkedText>{intention.content}</LinkedText></p>

      <div className="flex items-center justify-between mt-2 pt-2 border-t border-gray-50">
        <span className="text-xs text-gray-500 inline-flex items-center gap-1">
          <SacredIcon name="candle" className="w-3.5 h-3.5 text-gold" />{t('prayer.count', { count: intention.prayer_count })}
        </span>
        {intention.is_prayed_by_me ? (
          <span className="text-xs font-semibold text-gold flex items-center gap-1">
            ✓ {t('prayer.praying')}
          </span>
        ) : (
          <button
            onClick={() => onPray(intention.id)}
            className="text-xs font-semibold text-navy border border-navy rounded-lg px-3 py-1.5 min-h-[36px] hover:bg-lightbg transition-colors"
          >
            {t('prayer.pray')}
          </button>
        )}
      </div>
    </div>
  )
}
