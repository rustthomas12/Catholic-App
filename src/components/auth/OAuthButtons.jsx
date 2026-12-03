import { useState } from 'react'
import { supabaseAuth } from '../../lib/supabase'
import { isNative } from '../../lib/platform'
import { OAUTH_JOIN_KEY } from '../../utils/parishCode'
import { useTranslation } from '../../utils/i18n'
import GoogleButton from './GoogleButton'

// "Continue with Apple / Google". Each button appears only once that
// provider is switched on in Supabase (Authentication → Providers), so
// nothing shows half-configured. The phone apps use the systems' own sign-in
// sheets (lib/nativeSignIn).

// `next`: in-app path to open once signed in (a parish link, the page that
// asked for sign-in). `joinCode`: the parish they chose on the sign-up form;
// ParishJoinPage joins it for them. Kept in sessionStorage, so only someone
// who picked it here is joined without another tap, never a bare link.
function rememberJoin(joinCode) {
  try {
    if (joinCode) sessionStorage.setItem(OAUTH_JOIN_KEY, joinCode)
    else sessionStorage.removeItem(OAUTH_JOIN_KEY)
  } catch { /* storage blocked: the join page still shows its button */ }
}

async function signIn(provider, next, joinCode) {
  rememberJoin(joinCode)
  const path = joinCode ? `/p/${joinCode}` : next
  if (isNative) return (await import('../../lib/nativeSignIn')).nativeSignIn(provider, path)
  return supabaseAuth.auth.signInWithOAuth({ provider, options: { redirectTo: `${window.location.origin}${path}` } })
}

export default function OAuthButtons({ providers, t, next = '/', joinCode = null }) {
  const { i18n } = useTranslation('auth')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  async function start(provider) {
    setBusy(true); setFailed(false)
    try {
      const { error } = await signIn(provider, next, joinCode)
      if (error) setFailed(true)
    } catch { setFailed(true) } finally { setBusy(false) }
  }
  if (!providers?.apple && !providers?.google) return null
  const btn = 'w-full min-h-[48px] rounded-xl font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60'
  return (
    <div className="flex flex-col gap-2">
      {providers.apple && (
        <button type="button" disabled={busy} onClick={() => start('apple')} className={`${btn} bg-black text-white`}>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="w-5 h-5 fill-current"><path d="M16.37 12.9c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.18-1.73-1.35-.14-2.65.8-3.33.8-.69 0-1.75-.78-2.88-.76-1.48.02-2.85.86-3.61 2.19-1.54 2.67-.39 6.62 1.1 8.79.73 1.06 1.6 2.25 2.74 2.2 1.1-.04 1.51-.71 2.84-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.08 2.65-2.14.84-1.23 1.18-2.42 1.2-2.48-.03-.01-2.3-.88-2.32-3.5zM14.2 6.42c.6-.73 1.01-1.75.9-2.76-.87.04-1.92.58-2.54 1.3-.56.64-1.05 1.67-.92 2.66.97.08 1.96-.49 2.56-1.2z"/></svg>
          {t('auth:x.oauth_apple', 'Continue with Apple')}
        </button>
      )}
      {providers.google && (
        <GoogleButton t={t} locale={i18n.language} onBeforeSignIn={() => rememberJoin(joinCode)} fallback={
          <button type="button" disabled={busy} onClick={() => start('google')} className={`${btn} bg-white border border-gray-300 text-navy`}>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="w-5 h-5"><path fill="#4285F4" d="M22.5 12.3c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.5c2.1-1.9 3.3-4.7 3.3-8z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.5-2.7c-1 .7-2.3 1.1-3.8 1.1-2.9 0-5.4-2-6.3-4.6H2.1v2.8A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.7 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.1a11 11 0 0 0 0 9.8l3.6-2.8z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.1-3.1A11 11 0 0 0 2.1 7.1l3.6 2.8C6.6 7.3 9.1 5.4 12 5.4z"/></svg>
            {t('auth:x.oauth_google', 'Continue with Google')}
          </button>
        } />
      )}
      {failed && (
        <p role="alert" className="text-sm text-red-600 text-center">
          {t('auth:x.oauth_failed', "That sign-in didn't work. Please try again, or use your email.")}
        </p>
      )}
      <div className="flex items-center gap-3 my-1" aria-hidden="true">
        <span className="h-px flex-1 bg-gray-200" /><span className="text-xs text-gray-500">{t('auth:x.oauth_or', 'or with email')}</span><span className="h-px flex-1 bg-gray-200" />
      </div>
    </div>
  )
}
