// A one-time message for the login page, kept in sessionStorage so it
// survives the sign-out + redirect that follow it (a suspended account, an
// expired or already-used email link).

const KEY = 'infold-auth-notice'

export const AUTH_NOTICES = {
  suspended: 'Your account has been suspended. If you think this is a mistake, contact us at info@getinfold.app.',
  link_expired: 'That link has expired or was already used. Sign in, or request a new link below.',
}

export function setAuthNotice(kind) {
  try { sessionStorage.setItem(KEY, kind) } catch { /* private mode */ }
}

export function markSuspended() {
  setAuthNotice('suspended')
}

/** The pending notice ({ kind, text }) without clearing it, or null. */
export function peekAuthNotice() {
  try {
    const kind = sessionStorage.getItem(KEY)
    return kind && AUTH_NOTICES[kind] ? { kind, text: AUTH_NOTICES[kind] } : null
  } catch {
    return null
  }
}

export function clearAuthNotice() {
  try { sessionStorage.removeItem(KEY) } catch { /* private mode */ }
}

/**
 * Supabase sends people back with #error=...&error_code=otp_expired when an
 * email link is expired or was already used (e.g. opened twice, or opened by
 * a mail scanner first). Returns true when the URL carries such an error.
 */
export function isAuthLinkError(hash) {
  if (!hash || hash.length < 2) return false
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  return !!(params.get('error_code') || params.get('error')) && !params.get('access_token')
}
