import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react'
import { supabase, supabaseAuth } from '../lib/supabase'
import { authRedirectUrl } from '../lib/platform'
import { appleTokenFrom, saveAppleLink } from '../lib/appleLink'
import { unlinkDeviceAlerts } from '../lib/deviceAlerts'
import { markSuspended, AUTH_NOTICES } from '../lib/authNotice'
import i18n, { setLanguage } from '../utils/i18n'
import { clearParishCaches } from './useParish.js'
import { clearFeedCaches } from './useFeed.js'
import { resetPostSeen } from '../lib/postSeen'
import { clearGroupCaches } from './useGroups.js'
import { clearPageCache } from '../lib/pageCache.js'
import { getMyMemberships } from '../lib/myMemberships'

const AuthContext = createContext(null)

function t(key) {
  return i18n.t(key)
}

// Plain words for what the auth server says
function authError(error) {
  const msg = error?.message || ''
  if (error?.name === 'AuthRetryableFetchError' || /network|fetch/i.test(msg)) return t('auth:login.error_network')
  if (error?.status === 429 || /rate limit|only request this after/i.test(msg)) return t('auth:login.error_wait')
  if (error?.code === 'same_password') return t('auth:login.error_same_password')
  if (error?.code === 'weak_password') return t('auth:signup.error_password_weak')
  return t('common:status.error')
}

// ── localStorage helpers ───────────────────────────────────
// Must match the storageKey set in src/lib/supabase.js
const _sessionKey = 'parish-app-auth'

function getStoredUser() {
  try {
    const raw = localStorage.getItem(_sessionKey)
    if (!raw) return null
    return JSON.parse(raw)?.user ?? null
  } catch { return null }
}

function getStoredProfile(userId) {
  if (!userId) return null
  try {
    const raw = localStorage.getItem('parish_profile_' + userId)
    if (!raw) return null
    return JSON.parse(raw)
  } catch { return null }
}

function setStoredProfile(userId, profile) {
  if (!userId || !profile) return
  try {
    localStorage.setItem('parish_profile_' + userId, JSON.stringify(profile))
  } catch {}
}

function clearStoredProfile(userId) {
  if (!userId) return
  try { localStorage.removeItem('parish_profile_' + userId); localStorage.removeItem('infold-communities:' + userId) } catch {}
}

// Keep the existing user object when nothing meaningful changed, so hooks
// that depend on `user` don't refetch on every session refresh.
function sameUser(prev, next) {
  return prev && next && prev.id === next.id && prev.email === next.email ? prev : next
}

export function AuthProvider({ children }) {
  const storedUser    = getStoredUser()
  const storedProfile = getStoredProfile(storedUser?.id)

  const [user,    setUser]    = useState(storedUser)
  const [profile, setProfile] = useState(storedProfile)

  // If we have a stored user, start with loading=false so the app renders
  // immediately without waiting for the token refresh network call.
  // getSession() runs in the background to verify / silently refresh the token.
  // If no stored user, start with loading=true and wait for session check
  // (fast path — no expired token to refresh for brand-new visitors).
  const [loading, setLoading] = useState(!storedUser)

  const userIdRef = useRef(storedUser?.id ?? null)

  const fetchProfile = useCallback(async (userId, authUser = null) => {
    // Own full row via RPC: other users' private columns aren't readable
    // through the table (migrations 053/054). The row is created at sign-up
    // by a database trigger.
    const { data, error } = await supabase.rpc('get_my_profile')
    if (error) return null
    let profileData = data?.id === userId ? data : null

    if (!profileData) return null

    // Apply pending signup data stored before email verification.
    // signUp() runs before any session exists so DB writes fail RLS — we defer
    // them to here, which runs with a valid JWT after email confirmation.
    // The same data also travels with the account (user_metadata.signup), so
    // it survives confirming the email in another browser or on another device.
    const pendingKey = `infold-pending-${userId}`
    let pendingRaw = null
    try { pendingRaw = localStorage.getItem(pendingKey) } catch { /* storage unavailable */ }
    let fromMetadata = false
    if (!pendingRaw) {
      // Prefer the user handed in by the auth event: calling the auth client
      // from inside its own onAuthStateChange callback can deadlock it
      const meta = (authUser ?? (await supabaseAuth.auth.getSession()).data.session?.user)?.user_metadata?.signup
      if (meta && typeof meta === 'object') {
        // Only fill what the person hasn't set since
        const fill = {}
        if (meta.username && !profileData.username) fill.username = meta.username
        if (meta.parish_id && !profileData.parish_id) fill.parish_id = meta.parish_id
        if (meta.vocation_state && !profileData.vocation_state) fill.vocation_state = meta.vocation_state
        pendingRaw = JSON.stringify(fill)
        fromMetadata = true
      }
    }
    if (pendingRaw) {
      try {
        const pending = JSON.parse(pendingRaw)
        let { error: pendingErr } = Object.keys(pending).length
          ? await supabase.from('profiles').update(pending).eq('id', userId)
          : { error: null }
        // Username taken in the meantime: keep the rest
        if (pendingErr && pending.username) {
          delete pending.username
          ;({ error: pendingErr } = Object.keys(pending).length
            ? await supabase.from('profiles').update(pending).eq('id', userId)
            : { error: null })
        }
        if (!pendingErr) {
          const { data: updated } = await supabase.rpc('get_my_profile')
          if (updated?.id === userId) profileData = updated
        }
        if (pending.parish_id) {
          supabase.from('parish_follows').upsert(
            { parish_id: pending.parish_id, user_id: userId },
            { onConflict: 'parish_id,user_id' }
          ).then(() => {})
        }
      } catch {}
      try { localStorage.removeItem(pendingKey) } catch { /* storage unavailable */ }
      if (fromMetadata) supabaseAuth.auth.updateUser({ data: { signup: null } }).catch(() => {})
    }

    // If account is suspended, force sign-out immediately. The login page
    // reads the flag and says why (the sign-in call's own error is lost when
    // the auth listener signs out first and the page reloads).
    if (profileData?.suspended_at) {
      markSuspended()
      await supabaseAuth.auth.signOut()
      return null
    }

    setStoredProfile(userId, profileData)

    // The language they chose on another device; unset means this phone's own
    if (profileData?.language && (profileData.language === 'en' || profileData.language === 'es')) {
      try {
        const stored = localStorage.getItem('infold-language')
        if (stored !== profileData.language) {
          setLanguage(profileData.language)
          localStorage.setItem('infold-language', profileData.language)
        }
      } catch {}
    }

    return profileData
  }, [])

  useEffect(() => {
    let cancelled = false

    // Fallback: if getSession() hangs (only relevant when storedUser=null and
    // loading=true), stop the spinner after 8 s so the user sees login instead
    // of an infinite spinner. For returning users loading is already false so
    // this timeout is a no-op.
    const timeoutId = setTimeout(() => {
      if (!cancelled) setLoading(false)
    }, 8000)

    // getSession() may make a network call to refresh an expired token.
    // For returning users this is fine — they already see their content
    // (loading=false). For new users this resolves quickly (no token to refresh).
    supabaseAuth.auth.getSession().then(async ({ data: { session } }) => {
      clearTimeout(timeoutId)
      if (cancelled) return

      if (session?.user) {
        userIdRef.current = session.user.id
        setUser(prev => sameUser(prev, session.user))

        const cached = getStoredProfile(session.user.id)
        if (cached && cached.id === session.user.id) {
          setProfile(cached)
          setLoading(false)
          // Silent background revalidation — picks up suspended_at etc.
          fetchProfile(session.user.id).then(p => {
            if (!cancelled && p) setProfile(p)
          })
        } else {
          let p = await fetchProfile(session.user.id, session.user)
          // One retry for a flaky first request, so admin links etc. appear
          if (!p && !cancelled) {
            await new Promise(r => setTimeout(r, 1500))
            if (!cancelled) p = await fetchProfile(session.user.id, session.user)
          }
          if (!cancelled) {
            setProfile(p)
            setLoading(false)
          }
        }
      } else {
        // No valid session — clear stale optimistic state and show login
        if (userIdRef.current) clearStoredProfile(userIdRef.current)
        userIdRef.current = null
        setUser(null)
        setProfile(null)
        setLoading(false)
      }
    })

    const { data: { subscription } } = supabaseAuth.auth.onAuthStateChange(
      async (event, session) => {
        if (cancelled) return

        // Skip INITIAL_SESSION — handled by getSession() above
        if (event === 'INITIAL_SESSION') return

        if (event === 'SIGNED_OUT') {
          clearStoredProfile(userIdRef.current)
          userIdRef.current = null
          setUser(null)
          setProfile(null)
          setLoading(false)
          clearParishCaches()
          clearFeedCaches()
          resetPostSeen()
          clearGroupCaches()
          clearPageCache()
          return
        }

        if (session?.user && (
          event === 'SIGNED_IN' ||
          event === 'TOKEN_REFRESHED' ||
          event === 'USER_UPDATED'
        )) {
          userIdRef.current = session.user.id
          // Hourly TOKEN_REFRESHED used to swap in an identical user object,
          // which made every hook keyed on `user` reload all its data
          setUser(prev => sameUser(prev, session.user))
          // Load the profile outside the callback (Supabase holds its auth
          // lock while callbacks run; awaiting work here could stall sign-in),
          // and retry: one failed request used to leave the profile empty —
          // no admin links — until a reload
          const authUser = session.user
          const appleToken = event === 'SIGNED_IN' ? appleTokenFrom(session) : null
          setTimeout(async () => {
            if (appleToken) saveAppleLink({ refresh_token: appleToken })
            for (const wait of [0, 1000, 3000, 8000]) {
              if (wait) await new Promise(r => setTimeout(r, wait))
              if (cancelled || userIdRef.current !== authUser.id) return
              const p = await fetchProfile(authUser.id, authUser)
              if (cancelled || userIdRef.current !== authUser.id) return
              if (p) { setProfile(p); return }
            }
          }, 0)
        }
      }
    )

    return () => {
      cancelled = true
      clearTimeout(timeoutId)
      subscription.unsubscribe()
    }
  }, [fetchProfile])

  async function signIn(email, password) {
    try {
      const { data, error } = await supabaseAuth.auth.signInWithPassword({ email, password })
      if (error) {
        if (error.message.includes('Invalid login credentials')) return { error: t('auth:login.error_invalid') }
        if (error.code === 'email_not_confirmed' || /not confirmed/i.test(error.message)) {
          return { error: t('auth:login.error_unconfirmed'), unconfirmed: true }
        }
        return { error: authError(error) }
      }
      if (data.user) {
        // Home waits on these: start them now, alongside the checks below
        getMyMemberships(data.user.id).catch(() => { /* retried when needed */ })
        // Check suspension before allowing access
        const { data: profile } = await supabase
          .from('profiles')
          .select('suspended_at')
          .eq('id', data.user.id)
          .single()
        if (profile?.suspended_at) {
          markSuspended()
          await supabaseAuth.auth.signOut()
          return { error: AUTH_NOTICES.suspended }
        }
        supabase.from('profiles')
          .update({ last_active_at: new Date().toISOString() })
          .eq('id', data.user.id)
          .then(() => {})
      }
      return { error: null }
    } catch {
      return { error: t('auth:login.error_network') }
    }
  }

  async function signUp(email, password, { fullName, username, parishId, vocationState }) {
    try {
      const { data, error } = await supabaseAuth.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            signup: {
              username: username || null,
              parish_id: parishId || null,
              vocation_state: vocationState || null,
            },
          },
          emailRedirectTo: authRedirectUrl('/onboarding'),
        },
      })
      if (error) {
        if (error.message.includes('already registered') || error.message.includes('already been registered'))
          return { error: t('auth:signup.error_email_taken') }
        if (error.message.includes('Password should be at least'))
          return { error: t('auth:signup.error_password_weak') }
        return { error: authError(error) }
      }

      const newUser = data.user
      if (!newUser) return { error: t('common:status.error') }

      // The address already has an account: the server says nothing and sends
      // nothing, so people waited for an email that never came. Send them a
      // link to get back in instead (the next screen explains it).
      if (newUser.identities?.length === 0) {
        const { error: resetErr } = await supabaseAuth.auth.resetPasswordForEmail(email, { redirectTo: authRedirectUrl('/reset-password') })
        return { error: resetErr ? authError(resetErr) : null }
      }

      // No active session exists before email confirmation, so DB writes
      // are blocked by RLS. Store the data in localStorage and apply it in
      // fetchProfile() after the user verifies their email and a session exists.
      try {
        localStorage.setItem(`infold-pending-${newUser.id}`, JSON.stringify({
          full_name: fullName,
          username: username || null,
          parish_id: parishId || null,
          vocation_state: vocationState || null,
        }))
      } catch {}

      return { error: null }
    } catch {
      return { error: t('auth:login.error_network') }
    }
  }

  async function updatePassword(newPassword) {
    try {
      const { error } = await supabaseAuth.auth.updateUser({ password: newPassword })
      if (error) return { error: authError(error) }
      return { error: null }
    } catch {
      return { error: t('auth:login.error_network') }
    }
  }

  async function resetPassword(email) {
    try {
      const { error } = await supabaseAuth.auth.resetPasswordForEmail(email, {
        redirectTo: authRedirectUrl('/reset-password'),
      })
      return { error: error ? authError(error) : null }
    } catch {
      return { error: t('auth:login.error_network') }
    }
  }

  async function resendVerification(email) {
    try {
      const { error } = await supabaseAuth.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: authRedirectUrl('/onboarding') },
      })
      return { error: error ? authError(error) : null }
    } catch {
      return { error: t('auth:login.error_network') }
    }
  }

  async function signOut() {
    await unlinkDeviceAlerts(userIdRef.current)
    clearStoredProfile(userIdRef.current)
    userIdRef.current = null
    setUser(null)
    setProfile(null)
    clearParishCaches()
    clearFeedCaches()
    clearGroupCaches()
    clearPageCache()
    // This device only. The default ('global') ended the session on every
    // device, so signing out on a laptop also signed you out of the phone app.
    await supabaseAuth.auth.signOut({ scope: 'local' })
  }

  async function updateProfile(updates) {
    if (!user) return { error: 'Not authenticated' }
    try {
      const { error } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', user.id)
      if (error) return { error: error.code === 'P0001' ? error.message : t('common:status.error') }
      const { data } = await supabase.rpc('get_my_profile')
      if (!data) return { error: t('common:status.error') }
      setStoredProfile(user.id, data)
      setProfile(data)
      return { error: null }
    } catch {
      return { error: t('common:status.error') }
    }
  }

  async function refreshProfile() {
    if (!user) return
    const p = await fetchProfile(user.id)
    if (p) setProfile(p)
  }

  const value = {
    user,
    profile,
    loading,
    isAuthenticated: !!user,
    isAdmin: !!profile?.is_admin,
    isVerifiedClergy: !!profile?.is_verified_clergy,
    signIn,
    signUp,
    signOut,
    resetPassword,
    resendVerification,
    updatePassword,
    updateProfile,
    refreshProfile,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}

export default useAuth
