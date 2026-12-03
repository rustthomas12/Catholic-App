import { isNative } from './platform'

// Google Identity Services: Google hands the sign-in straight to this page,
// so its screen names inFold's own address. (The redirect flow goes through
// Supabase, and Google showed people pamgg….supabase.co instead.)

// Public ID of the "inFold web" client (Google Auth Platform → Clients).
// Its allowed JavaScript origins must list ORIGIN.
export const GOOGLE_CLIENT_ID = '178530452794-c2n1umq1poiqv83f8bbtam67teu76ajj.apps.googleusercontent.com'
const ORIGIN = 'https://app.getinfold.app'

/** Google's button needs a registered address, and its pop-up can't report
 *  back to a site installed on the home screen: those keep the redirect. */
export function canUseGoogleButton() {
  if (isNative || window.location.origin !== ORIGIN) return false
  return !(window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone)
}

let _script = null
export function loadGoogle() {
  _script ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    const fail = () => { s.remove(); _script = null; reject(new Error('Google sign-in did not load')) }
    const timer = setTimeout(fail, 6000)
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => { clearTimeout(timer); window.google?.accounts?.id ? resolve(window.google.accounts.id) : fail() }
    s.onerror = () => { clearTimeout(timer); fail() }
    document.head.appendChild(s)
  })
  return _script
}

/** One-time value tying Google's answer to this page: Google gets the hash,
 *  Supabase checks it against the original. */
export async function makeNonce() {
  const hex = (bytes) => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('')
  const raw = hex(crypto.getRandomValues(new Uint8Array(24)))
  return { raw, hashed: hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))) }
}
