import { useEffect, useRef, useCallback, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BellIcon, Cog6ToothIcon } from '@heroicons/react/24/outline'
import TopBar, { TopBarAction } from '../components/shared/TopBar'
import { isToday, isYesterday, isThisWeek } from 'date-fns'
import { useTranslation } from 'react-i18next'
import { useNotifications } from '../hooks/useNotifications'
import PushReminder from '../components/shared/PushReminder'
import NotificationItem from '../components/notifications/NotificationItem'
import { notificationPath } from '../lib/notifications'

// ── Skeleton row ─────────────────────────────────────────
function NotificationSkeleton() {
  return (
    <div className="flex items-start gap-3 px-4 py-3 animate-pulse">
      <div className="w-8 h-8 rounded-full bg-gray-200 flex-shrink-0" />
      <div className="flex-1 space-y-1.5">
        <div className="h-3 w-3/4 bg-gray-200 rounded" />
        <div className="h-3 w-1/2 bg-gray-100 rounded" />
      </div>
      <div className="w-2 h-2 rounded-full bg-gray-200 mt-1.5 flex-shrink-0" />
    </div>
  )
}

// ── Group notifications by day ────────────────────────────
function getGroup(dateStr) {
  const d = new Date(dateStr)
  if (isToday(d))      return 'today'
  if (isYesterday(d))  return 'yesterday'
  if (isThisWeek(d))   return 'this_week'
  return 'earlier'
}

const GROUP_ORDER = ['today', 'yesterday', 'this_week', 'earlier']

function groupNotifications(notifications) {
  const groups = {}
  for (const n of notifications) {
    const g = getGroup(n.created_at)
    if (!groups[g]) groups[g] = []
    groups[g].push(n)
  }
  return GROUP_ORDER.filter(g => groups[g]).map(g => ({ key: g, items: groups[g] }))
}

// ── Navigate by type ──────────────────────────────────────
function getDestination(notification) {
  return notificationPath(notification.type, notification.reference_id)
}

// ── Page ─────────────────────────────────────────────────
export default function NotificationsPage() {
  useEffect(() => { document.title = 'Notifications | inFold' }, [])

  const { t } = useTranslation('common')
  const navigate = useNavigate()

  const {
    notifications,
    unreadCount,
    loading,
    loadingMore,
    hasMore,
    loadMore,
    markAsRead,
    markAllAsRead,
  } = useNotifications()

  // ── Infinite scroll ───────────────────────────────────
  const sentinelRef = useRef(null)
  useEffect(() => {
    const el = sentinelRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting && !loadingMore && hasMore) loadMore() },
      { rootMargin: '200px' }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [loadMore, loadingMore, hasMore])

  // ── Seen on open ─────────────────────────────────────
  // Like other social apps, opening this page clears the badge; what was new
  // stays highlighted for this visit so you can still see what's new.
  const [freshIds, setFreshIds] = useState(() => new Set())
  useEffect(() => {
    if (loading || unreadCount === 0) return
    const unread = notifications.filter(n => !n.is_read).map(n => n.id)
    if (unread.length === 0) return
    setFreshIds(prev => new Set([...prev, ...unread]))
    markAllAsRead()
  }, [loading, unreadCount, notifications, markAllAsRead])

  // ── Handlers ─────────────────────────────────────────
  const unhighlight = useCallback((id) => {
    setFreshIds(prev => {
      if (!prev.has(id)) return prev
      const next = new Set(prev); next.delete(id); return next
    })
  }, [])

  const handleTap = useCallback((notification) => {
    unhighlight(notification.id)
    if (!notification.is_read) markAsRead(notification.id)
    navigate(getDestination(notification))
  }, [markAsRead, navigate, unhighlight])

  const handleDismiss = useCallback((id) => {
    unhighlight(id)
    markAsRead(id)
  }, [markAsRead, unhighlight])

  const grouped = groupNotifications(notifications)

  const groupLabels = {
    today:     t('notifications.today'),
    yesterday: t('notifications.yesterday'),
    this_week: t('notifications.this_week'),
    earlier:   t('notifications.earlier'),
  }

  return (
    <div className="min-h-screen bg-cream md:pl-60 pb-20">

      {/* ── Header ── */}
      <TopBar title={t('notifications.title')} actions={<>
        {unreadCount > 0 && (
          <button
            onClick={markAllAsRead}
            className="text-sm font-semibold text-gold hover:underline min-h-[44px] px-2"
          >
            {t('notifications.mark_all_read')}
          </button>
        )}
        <TopBarAction label={t('notifications.settings_title')} icon={Cog6ToothIcon} to="/settings/notifications" />
      </>} />
      <div className="bg-cream">

        {/* Unread pill */}
        {unreadCount > 0 && (
          <div className="flex justify-center pb-2">
            <span className="bg-gold text-navy text-xs font-bold px-3 py-1 rounded-full">
              {t('notifications.unread_count', { count: unreadCount })}
            </span>
          </div>
        )}
      </div>

      <div className="max-w-2xl mx-auto">
        <PushReminder source="alerts" className="mx-4 mt-3 bg-white rounded-2xl border border-gray-100 shadow-sm px-4 py-3" />

        {/* ── Loading ── */}
        {loading && (
          <div className="mt-2 bg-white md:rounded-xl md:border md:border-gray-100 md:shadow-sm overflow-hidden">
            {[1,2,3,4,5].map(i => <NotificationSkeleton key={i} />)}
          </div>
        )}

        {/* ── Empty ── */}
        {!loading && notifications.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
            <div className="w-16 h-16 bg-lightbg rounded-full flex items-center justify-center mb-4">
              <BellIcon className="w-8 h-8 text-gold" />
            </div>
            <p className="text-base font-semibold text-navy mb-2">
              {t('notifications.empty_title')}
            </p>
            <p className="text-sm text-gray-500 leading-relaxed max-w-xs">
              {t('notifications.empty_body')}
            </p>
          </div>
        )}

        {/* ── Grouped list ── */}
        {!loading && grouped.length > 0 && (
          <div className="mt-2">
            {grouped.map(({ key, items }) => (
              <div key={key}>
                <p className="px-4 pt-4 pb-1 text-xs font-bold text-gray-500 uppercase tracking-widest">
                  {groupLabels[key]}
                </p>
                <div className="bg-white md:rounded-xl md:border md:border-gray-100 md:shadow-sm overflow-hidden mb-2">
                  {items.map((n, idx) => (
                    <div key={n.id}>
                      {idx > 0 && <div className="h-px bg-gray-50 mx-4" />}
                      <NotificationItem
                        notification={freshIds.has(n.id) ? { ...n, is_read: false } : n}
                        onTap={handleTap}
                        onDismiss={handleDismiss}
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── Load more skeleton ── */}
        {loadingMore && (
          <div className="bg-white md:rounded-xl md:border md:border-gray-100 md:shadow-sm overflow-hidden mb-2">
            <NotificationSkeleton />
            <NotificationSkeleton />
          </div>
        )}

        {/* ── Sentinel ── */}
        <div ref={sentinelRef} className="h-1" />

        {/* ── Caught up ── */}
        {!hasMore && notifications.length > 0 && !loading && (
          <p className="text-center text-xs text-gray-500 py-6">
            {t('notifications.all_caught_up')}
          </p>
        )}
      </div>
    </div>
  )
}
