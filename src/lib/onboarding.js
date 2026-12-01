// A brand-new account (under 3 days old) that never went through onboarding
// and has no parish yet; older accounts are left alone.
const NEW_ACCOUNT_MS = 3 * 24 * 60 * 60 * 1000

export function needsOnboarding(profile, now = Date.now()) {
  if (!profile || profile.onboarding_completed || profile.parish_id) return false
  const created = Date.parse(profile.created_at)
  return Number.isFinite(created) && now - created < NEW_ACCOUNT_MS
}
