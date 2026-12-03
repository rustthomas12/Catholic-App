import { useEffect, useState } from 'react'
import { isAndroid, isNative } from './platform'

// Sign-up helpers shared by SignupPage and OAuthButtons

let _providers = null
export function useOAuthProviders() {
  const [providers, setProviders] = useState(_providers ?? { apple: false, google: false })
  useEffect(() => {
    if (_providers) return
    const url = import.meta.env.VITE_SUPABASE_URL
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY
    fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (!d) return
        const apple = !!d.external?.apple
        // Apple's rules: an iPhone app may offer Google only next to Apple
        _providers = { apple, google: !!d.external?.google && (apple || !isNative || isAndroid) }
        setProviders(_providers)
      })
      .catch(() => {})
  }, [])
  return providers
}


/** A free username from their name (they can change it in Settings) */
export async function pickUsername(fullName, email) {
  const { supabase } = await import('./supabase')
  const slug = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '').slice(0, 14)
  let base = slug(fullName) || slug((email || '').split('@')[0]) || 'member'
  if (base.length < 3) base = (base + 'member').slice(0, 8)
  const candidates = [base, ...Array.from({ length: 4 }, () => base + Math.floor(100 + Math.random() * 9900))]
  for (const c of candidates) {
    const { count, error } = await supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('username', c)
    if (!error && count === 0) return c
  }
  return base + Date.now().toString(36).slice(-5)
}
