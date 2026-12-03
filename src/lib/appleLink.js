import { supabase } from './supabase'

/** Lets the server end the Apple connection if the account is deleted
 *  (supabase/functions/apple-link). Never gets in the way of signing in. */
export async function saveAppleLink(body) {
  try {
    await supabase.functions.invoke('apple-link', { body: { action: 'save', ...body } })
  } catch { /* next sign-in saves it */ }
}

/** Website sign-in: Apple's long-lived token comes with the new session.
 *  (Google's start with "1//" and aren't needed.) */
export function appleTokenFrom(session) {
  const token = session?.provider_refresh_token
  if (!token || token.startsWith('1//')) return null
  return session.user?.identities?.some(i => i.provider === 'apple') ? token : null
}
