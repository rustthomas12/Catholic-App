import { useState, useEffect, useCallback } from 'react'
import { App } from '@capacitor/app'
import { FirebaseMessaging } from '@capacitor-firebase/messaging'
import { supabase } from '../lib/supabase'
import { platform } from '../lib/platform'
import { reportError } from '../lib/errorReporting'

// Native (iOS / Android) counterpart of the web-push hook. Returns the same
// shape so PushPrompt, NotificationSettingsPage, etc. work unchanged.
// Tokens are Firebase Cloud Messaging tokens (FCM relays to APNs on iOS).

// Set when the user turns notifications off in-app, so the mount-time
// auto-recovery below doesn't silently re-register them.
const DISABLED_KEY = 'infold-native-push-disabled'

// Several parts of the app show the state; this keeps them in step
const PUSH_CHANGED = 'infold-push-changed'
const announce = () => window.dispatchEvent(new Event(PUSH_CHANGED))
let savedFor = null // user:token already sent to the server this launch
export function forgetSavedToken() { savedFor = null }

function mapPermission(receive) {
  if (receive === 'granted') return 'granted'
  if (receive === 'denied') return 'denied'
  return 'default' // 'prompt' | 'prompt-with-rationale'
}

async function saveToken(token) {
  const { error } = await supabase.rpc('claim_native_push_token', {
    p_token: token,
    p_platform: platform,
  })
  if (error) throw new Error(`Failed to save push token: ${error.message}`)
}

async function deleteToken(token, userId) {
  await supabase
    .from('native_push_tokens')
    .delete()
    .eq('user_id', userId)
    .eq('token', token)
}

function isDisabledLocally() {
  try { return localStorage.getItem(DISABLED_KEY) === 'true' } catch { return false }
}

function setDisabledLocally(disabled) {
  try {
    if (disabled) localStorage.setItem(DISABLED_KEY, 'true')
    else localStorage.removeItem(DISABLED_KEY)
  } catch { /* ignore */ }
}

export function useNativePushNotifications(userId) {
  const [permission, setPermission] = useState('default')
  const [isSubscribed, setIsSubscribed] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState(null)
  const [ready, setReady] = useState(false) // the permission check is back

  const isSupported = true

  // Read the phone's permission and, if granted, (re)register the token in
  // case the DB row was cleaned up. Runs on mount, when the app comes back to
  // the front (they may have just switched it on in the phone's settings) and
  // when another part of the app turned notifications on or off.
  const refresh = useCallback(async (isCurrent = () => true) => {
    try {
      const { receive } = await FirebaseMessaging.checkPermissions()
      if (!isCurrent()) return
      const perm = mapPermission(receive)
      setPermission(perm)
      if (perm !== 'granted' || !userId || isDisabledLocally()) {
        setIsSubscribed(false)
        return
      }
      const { token } = await FirebaseMessaging.getToken()
      if (!isCurrent() || !token) return
      setIsSubscribed(true)
      if (savedFor === `${userId}:${token}`) return
      savedFor = `${userId}:${token}`
      await saveToken(token).catch((err) => { savedFor = null; throw err })
    } catch (err) {
      console.error('[useNativePushNotifications] init error:', err)
      reportError('error', `Push sign-up: ${err?.message || err}`)
    } finally {
      if (isCurrent()) setReady(true)
    }
  }, [userId])

  useEffect(() => {
    let current = true
    const run = () => { refresh(() => current) }
    run()
    // The app's own signal: Android's WebView doesn't report visibilitychange
    const resumed = App.addListener('resume', run)
    window.addEventListener(PUSH_CHANGED, run)
    return () => {
      current = false
      resumed.then((h) => h.remove())
      window.removeEventListener(PUSH_CHANGED, run)
    }
  }, [refresh])

  // FCM rotates tokens occasionally — keep the DB in sync
  useEffect(() => {
    if (!userId) return
    const handle = FirebaseMessaging.addListener('tokenReceived', async ({ token }) => {
      if (!token || isDisabledLocally()) return
      // Android hands out a token even when notifications aren't allowed;
      // saving it would count this phone as reachable
      const { receive } = await FirebaseMessaging.checkPermissions().catch(() => ({}))
      if (receive === 'granted') saveToken(token).catch(() => {})
    })
    return () => { handle.then((h) => h.remove()) }
  }, [userId])

  const subscribe = useCallback(async () => {
    if (!userId) return
    setIsLoading(true)
    setError(null)

    try {
      const { receive } = await FirebaseMessaging.requestPermissions()
      const perm = mapPermission(receive)
      setPermission(perm)

      if (perm !== 'granted') {
        setError('Permission denied. Enable notifications for inFold in your device settings.')
        announce()
        return false // refused, as opposed to failed (undefined)
      }

      const { token } = await FirebaseMessaging.getToken()
      if (!token) throw new Error('No push token returned')
      await saveToken(token)
      savedFor = `${userId}:${token}`
      setDisabledLocally(false)
      setIsSubscribed(true)
      announce()
      return true
    } catch (err) {
      console.error('[useNativePushNotifications] subscribe error:', err)
      reportError('error', `Push sign-up: ${err?.message || err}`)
      setError('Failed to enable notifications. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }, [userId])

  const unsubscribe = useCallback(async () => {
    if (!userId) return
    setIsLoading(true)

    try {
      const { token } = await FirebaseMessaging.getToken().catch(() => ({ token: null }))
      if (token) await deleteToken(token, userId)
      await FirebaseMessaging.deleteToken().catch(() => {})
      savedFor = null
      setDisabledLocally(true)
      setIsSubscribed(false)
      announce()
    } catch (err) {
      console.error('[useNativePushNotifications] unsubscribe error:', err)
    } finally {
      setIsLoading(false)
    }
  }, [userId])

  return {
    isSupported,
    ready,
    permission,
    isSubscribed,
    isLoading,
    error,
    subscribe,
    unsubscribe,
  }
}
