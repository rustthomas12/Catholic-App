import { useState, useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { BellIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { usePushNotifications } from '../../hooks/usePushNotifications'
import { useAuth } from '../../hooks/useAuth.jsx'
import { useTranslation } from '../../utils/i18n'
import { canShowBanner, canShowMoment, logAsk, noteAsked, onPushMoment, turnOnPush } from '../../lib/pushAsk'

// Offers notifications: the general banner from the second visit, and at
// moments when they're clearly useful (lib/pushAsk has the limits).

const SESSION_COUNT_KEY = 'infold-session-count'
const SESSION_COUNTED_KEY = 'infold-session-counted'
const MIN_SESSIONS = 2

// [title, body] for each reason; only promises what inFold really sends
const COPY = {
  banner:  ['Never miss a parish announcement', 'Mass changes, events and replies to you, even when the app is closed.'],
  event:   ['Want a reminder?', "We'll remind you the day before this event."],
  post:    ['Know when someone replies?', 'Get a notification when someone comments on your post.'],
  prayer:  ['Know when someone prays for you?', 'Get a notification when people respond to your prayer request.'],
  group:   ["Know what's coming up?", 'Get a notification when your group adds an event.'],
  message: ['Know when they write back?', 'Get a notification when a message arrives.'],
}

export default function PushPrompt() {
  const { t } = useTranslation('common')
  const { user } = useAuth()
  const { pathname } = useLocation()
  const inChat = pathname.startsWith('/messages') || pathname.startsWith('/group/')
  const { isSupported, permission, isSubscribed, subscribe, isLoading, ready } = usePushNotifications(user?.id)
  const [ask, setAsk] = useState(null)        // which request is up
  const [success, setSuccess] = useState(false)

  // Only while the phone can still be asked, and only once the check is back:
  // it starts as 'default', so this used to appear with notifications on
  const eligible = isSupported && ready && permission === 'default' && !isSubscribed && !!user
  const eligibleRef = useRef(eligible)
  useEffect(() => { eligibleRef.current = eligible }, [eligible])

  function show(source) {
    if (!eligibleRef.current || pathname === '/onboarding') return
    if (!(source === 'banner' ? canShowBanner() : canShowMoment(source))) return
    noteAsked(source)
    logAsk(source, 'shown')
    setAsk(source)
  }
  const showRef = useRef(show)
  useEffect(() => { showRef.current = show })

  useEffect(() => {
    if (!eligible) return
    let timer
    try {
      // Count each app session once (this effect re-runs as push state loads)
      let count = parseInt(localStorage.getItem(SESSION_COUNT_KEY) || '0', 10)
      if (!sessionStorage.getItem(SESSION_COUNTED_KEY)) {
        sessionStorage.setItem(SESSION_COUNTED_KEY, '1')
        count += 1
        localStorage.setItem(SESSION_COUNT_KEY, count.toString())
      }
      if (count >= MIN_SESSIONS) timer = setTimeout(() => showRef.current('banner'), 1500)
    } catch { /* storage unavailable */ }
    return () => clearTimeout(timer)
  }, [eligible])

  useEffect(() => {
    let timer
    const off = onPushMoment((reason) => {
      clearTimeout(timer)
      // Let them see that the thing itself worked first
      timer = setTimeout(() => showRef.current(reason), reason === 'post' || reason === 'prayer' ? 4000 : 1200)
    })
    return () => { off(); clearTimeout(timer) }
  }, [])

  if (!success && !(ask && eligible)) return null

  function dismiss() {
    logAsk(ask, 'no')
    setAsk(null)
  }

  async function handleEnable() {
    const ok = await turnOnPush(subscribe, ask)
    if (!ok) { setAsk(null); return } // declined or failed: don't claim it worked
    setSuccess(true)
    setTimeout(() => { setSuccess(false); setAsk(null) }, 1800)
  }

  const [title, body] = COPY[ask] ?? COPY.banner
  // Below dialogs (z-40 and up): it used to cover "I agree, post". In a chat
  // it sits at the top, clear of the box you type in.
  return (
    <div
      role="region"
      aria-label={t('push.region', 'Notifications')}
      className="fixed left-4 right-4 md:left-auto md:w-96 z-[35] bg-white border border-gray-200 rounded-2xl shadow-xl p-4"
      style={inChat ? { top: 'calc(var(--app-safe-top, 0px) + 68px)' } : { bottom: 'calc(80px + env(safe-area-inset-bottom, 0px))' }}
    >
      {success ? (
        <div className="flex items-center gap-3 py-1" role="status">
          <div className="w-10 h-10 bg-green-100 rounded-full flex items-center justify-center flex-shrink-0">
            <span className="text-lg" aria-hidden="true">✓</span>
          </div>
          <div>
            <p className="font-semibold text-navy text-sm">{t('push.on_title', 'Notifications are on')}</p>
            <p className="text-gray-600 text-xs">{t('push.on_body', 'You can choose what you get in Settings.')}</p>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 bg-navy/10 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
            <BellIcon className="w-5 h-5 text-navy" aria-hidden="true" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-navy text-sm mb-0.5">{t(`push.${ask}_title`, title)}</p>
            <p className="text-gray-600 text-xs leading-relaxed mb-3">{t(`push.${ask}_body`, body)}</p>
            <div className="flex items-center gap-2">
              <button onClick={handleEnable} disabled={isLoading}
                className="flex-1 bg-navy text-white text-sm font-semibold py-2.5 rounded-xl hover:bg-navy/90 disabled:opacity-60 transition-colors min-h-[44px]">
                {isLoading ? t('notif.enabling', 'Enabling…') : t('push.turn_on_long', 'Turn on notifications')}
              </button>
              <button onClick={dismiss} aria-label={t('push.dismiss', 'Not now')}
                className="w-11 h-11 flex items-center justify-center rounded-xl text-gray-500 hover:bg-gray-100 transition-colors">
                <XMarkIcon className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
