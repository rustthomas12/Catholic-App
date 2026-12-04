import { useEffect } from 'react'
import { BellSlashIcon } from '@heroicons/react/24/outline'
import { useAuth } from '../../hooks/useAuth.jsx'
import { usePushNotifications } from '../../hooks/usePushNotifications'
import { useTranslation } from '../../utils/i18n'
import { isNative, openAppSettings } from '../../lib/platform'
import { logAsk, turnOnPush } from '../../lib/pushAsk'

/**
 * A quiet "Notifications are off" line with the way to turn them on: the
 * phone's question if it can still be asked, otherwise its settings page.
 * Shows nothing once they're on, or where they can't work.
 */
export default function PushReminder({ source, className = '' }) {
  const { t } = useTranslation('common')
  const { user } = useAuth()
  const push = usePushNotifications(user?.id)
  const visible = !!user && push.isSupported && push.ready && !push.isSubscribed
  const blocked = push.permission === 'denied'
  useEffect(() => { if (visible) logAsk(source, 'shown') }, [visible, source])
  if (!visible) return null

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <BellSlashIcon className="w-6 h-6 text-gold-deep flex-shrink-0" aria-hidden="true" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-navy">{t('push.off_title', 'Notifications are off')}</p>
        <p className="text-xs text-gray-600">
          {!blocked ? t('push.off_body', "You could miss a Mass change or a reply.")
            : isNative ? t('push.off_blocked_app', "Turn them on for inFold in your phone's settings.")
              : t('push.off_blocked_web', "Allow notifications for this site in your browser's settings.")}
        </p>
        {push.error && !blocked && <p role="alert" className="text-xs text-red-600 mt-0.5">{push.error}</p>}
      </div>
      {(!blocked || isNative) && (
        <button type="button" disabled={push.isLoading}
          onClick={() => blocked ? openAppSettings() : turnOnPush(push.subscribe, source)}
          className="flex-shrink-0 bg-navy text-white text-sm font-semibold rounded-xl px-4 min-h-[44px] disabled:opacity-60">
          {blocked ? t('push.open_settings', 'Open settings') : t('push.turn_on', 'Turn on')}
        </button>
      )}
    </div>
  )
}
