import { supabase } from './supabase'
import { isNative } from './platform'
import { forgetSavedToken } from '../hooks/useNativePushNotifications'

// Signing out stops this device getting the person's notifications: on a
// shared phone or computer the next person would see them. Signing back in
// links the device again. Must run while still signed in; gives up after a
// few seconds so sign-out never hangs without a connection.
async function unlink(userId) {
  if (isNative) {
    forgetSavedToken()
    const { FirebaseMessaging } = await import('@capacitor-firebase/messaging')
    const { receive } = await FirebaseMessaging.checkPermissions()
    if (receive !== 'granted') return
    const { token } = await FirebaseMessaging.getToken()
    if (token) await supabase.from('native_push_tokens').delete().eq('user_id', userId).eq('token', token)
    return
  }
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return
  const registration = await navigator.serviceWorker.getRegistration()
  const sub = await registration?.pushManager?.getSubscription()
  if (!sub) return
  const { error } = await supabase.from('push_subscriptions').delete().eq('user_id', userId).eq('endpoint', sub.endpoint)
  // Couldn't reach the server: drop it in the browser, so nothing arrives
  if (error) await sub.unsubscribe()
}

export function unlinkDeviceAlerts(userId) {
  if (!userId) return Promise.resolve()
  return Promise.race([
    unlink(userId).catch(() => {}),
    new Promise(r => setTimeout(r, 3000)),
  ])
}
