import { useEffect, useRef, useState } from 'react'
import { supabaseAuth } from '../../lib/supabase'
import { GOOGLE_CLIENT_ID, canUseGoogleButton, loadGoogle, makeNonce } from '../../lib/googleSignIn'

// Google's own button (it must draw it itself). `fallback` is the redirect
// button, shown where Google's can't work or didn't load. `onBeforeSignIn`
// runs just before the session starts; the page then moves on by itself.
export default function GoogleButton({ fallback, onBeforeSignIn, locale, t }) {
  const box = useRef(null)
  const before = useRef(onBeforeSignIn)
  useEffect(() => { before.current = onBeforeSignIn })
  const [useFallback, setUseFallback] = useState(() => !canUseGoogleButton())
  const [error, setError] = useState(false)
  const [ready, setReady] = useState(false)
  const [attempt, setAttempt] = useState(0) // a nonce works once: redraw after a failure

  useEffect(() => {
    if (useFallback) return
    let live = true
    Promise.all([loadGoogle(), makeNonce()]).then(([google, nonce]) => {
      if (!live || !box.current) return
      google.initialize({
        client_id: GOOGLE_CLIENT_ID,
        nonce: nonce.hashed,
        callback: async ({ credential }) => {
          if (!live) return
          setError(false)
          before.current?.()
          const { error: err } = await supabaseAuth.auth.signInWithIdToken({ provider: 'google', token: credential, nonce: nonce.raw })
          if (err && live) { setError(true); setAttempt(n => n + 1) }
        },
      })
      box.current.replaceChildren()
      google.renderButton(box.current, {
        type: 'standard', theme: 'outline', size: 'large', shape: 'rectangular',
        text: 'continue_with', logo_alignment: 'center', locale,
        width: Math.min(400, Math.max(200, Math.floor(box.current.clientWidth))),
      })
      setReady(true)
    }).catch(() => { if (live) setUseFallback(true) })
    return () => { live = false }
  }, [useFallback, locale, attempt])

  if (useFallback) return fallback
  return (
    <div>
      <div className="relative min-h-[44px]">
        {/* Holds the place until Google has drawn its button */}
        {!ready && (
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-10 rounded border border-gray-300 bg-white flex items-center justify-center gap-2 text-sm font-medium text-gray-400">
            <span className="w-4 h-4 rounded-full border-2 border-gray-200 border-t-gray-400 animate-spin" />
            {t('auth:x.oauth_google', 'Continue with Google')}
          </div>
        )}
        <div ref={box} className="flex justify-center" />
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600 text-center mt-1">
          {t('auth:x.google_failed', "Google sign-in didn't work. Please try again, or use your email.")}
        </p>
      )}
    </div>
  )
}
