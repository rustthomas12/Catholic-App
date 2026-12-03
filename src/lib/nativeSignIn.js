import { isAndroid, authRedirectUrl, openExternal } from './platform'
import { supabase, supabaseAuth } from './supabase'
import { GOOGLE_CLIENT_ID, makeNonce } from './googleSignIn'
import { pickUsername } from './oauth'
import { saveAppleLink } from './appleLink'

// Apple / Google sign-in inside the phone apps. The systems' own sign-in
// sheets, except Apple on Android, which has none: that opens Apple's page in
// the browser sheet and comes back through infold:// (NativeBridge signs in).

// Public ID of the "inFold iPhone" client. Its reversed form is a URL scheme
// in ios/App/App/Info.plist.
const GOOGLE_IOS_CLIENT_ID = '178530452794-us92rbeiv5u0b9364d6qr1kdhr2a7sni.apps.googleusercontent.com'

let _ready = null
async function plugin() {
  const { SocialLogin } = await import('@capgo/capacitor-social-login')
  _ready ??= SocialLogin.initialize({
    google: { webClientId: GOOGLE_CLIENT_ID, iOSClientId: GOOGLE_IOS_CLIENT_ID, iOSServerClientId: GOOGLE_CLIENT_ID, mode: 'online' },
    ...(isAndroid ? {} : { apple: {} }),
  }).catch((e) => { _ready = null; throw e })
  await _ready
  // Wrapped: a bare plugin proxy would be treated as a promise
  return { SocialLogin }
}

/** Gets the sign-in sheets ready, so the first tap opens them right away */
export const warmUp = () => plugin().then(() => {})

const isCancel = (e) => /cancel|dismiss|1001/i.test(`${e?.code ?? ''} ${e?.message ?? ''}`)

/** Apple tells the name only on the very first sign-in, and only to the app */
async function saveAppleName(user, profile) {
  const name = [profile?.givenName, profile?.familyName].filter(Boolean).join(' ').trim()
  if (!name) return
  const { data } = await supabase.from('profiles').select('full_name, username').eq('id', user.id).maybeSingle()
  if (!data || data.full_name) return
  const update = { full_name: name }
  // Made without a name (migration 124): make it from the name after all
  if (!data.username || /^member\d+$/.test(data.username)) update.username = await pickUsername(name, '')
  const { error } = await supabase.from('profiles').update(update).eq('id', user.id)
  if (error && update.username) await supabase.from('profiles').update({ full_name: name }).eq('id', user.id)
  // Also reloads the profile on screen (USER_UPDATED in useAuth)
  await supabaseAuth.auth.updateUser({ data: { full_name: name } })
}

/**
 * @param {'apple'|'google'} provider
 * @param {string} path where to go after Apple on Android (the other ways
 *   stay on the page, which moves on by itself once signed in)
 * @returns {Promise<{error: boolean}>} closing the sheet is not an error
 */
export async function nativeSignIn(provider, path) {
  try {
    if (provider === 'apple' && isAndroid) {
      const { data, error } = await supabaseAuth.auth.signInWithOAuth({
        provider, options: { redirectTo: authRedirectUrl(path), skipBrowserRedirect: true },
      })
      if (error) return { error: true }
      await openExternal(data.url)
      return { error: false }
    }
    const { SocialLogin } = await plugin()
    const nonce = await makeNonce()
    const { result } = await SocialLogin.login(provider === 'apple'
      ? { provider, options: { scopes: ['name', 'email'], nonce: nonce.hashed } }
      : { provider, options: { nonce: nonce.hashed } })
    if (!result?.idToken) return { error: true }
    const { data, error } = await supabaseAuth.auth.signInWithIdToken({ provider, token: result.idToken, nonce: nonce.raw })
    if (error) return { error: true }
    if (provider === 'apple') {
      // The plugin returns Apple's one-time code here (valid 5 minutes)
      if (result.accessToken?.token) saveAppleLink({ code: result.accessToken.token })
      await saveAppleName(data.user, result.profile).catch(() => {})
    }
    return { error: false }
  } catch (e) {
    return { error: !isCancel(e) }
  }
}
