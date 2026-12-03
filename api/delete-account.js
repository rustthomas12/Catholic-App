import { applyNativeCors } from './_native.js'
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY

export default async function handler(req, res) {
  if (applyNativeCors(req, res)) return
  if (req.method !== 'POST') return res.status(405).end()

  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) return res.status(401).json({ error: 'Unauthorized' })

  // Verify the caller's session
  const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { 'apikey': SERVICE_KEY, 'Authorization': `Bearer ${token}` },
  })
  if (!userRes.ok) return res.status(401).json({ error: 'Invalid session — please log out and back in' })

  const userId = (await userRes.json())?.id
  if (!userId) return res.status(401).json({ error: 'Could not identify user' })

  try {
    // 0. Disconnect Sign in with Apple (Apple's rule for account deletion).
    //    Needs the person's own session, so before the ban. If Apple can't be
    //    reached the deletion still goes ahead.
    try {
      const r = await fetch(`${SUPABASE_URL}/functions/v1/apple-link`, {
        method: 'POST',
        headers: { 'apikey': SERVICE_KEY, 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'disconnect' }),
        signal: AbortSignal.timeout(15000),
      })
      const out = await r.json().catch(() => ({}))
      if (!r.ok || !out.ok) console.error('delete-account: Apple not disconnected:', r.status, out.error || `${out.revoked}/${out.saved}`)
    } catch (err) {
      console.error('delete-account: Apple not disconnected:', err.message)
    }

    // 1. Soft-delete the profile and free the username so it can be re-registered.
    //    A database trigger then hides the user's content immediately, and a
    //    nightly job erases the account 90 days later (migration 029).
    const profileRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}`, {
      method: 'PATCH',
      headers: {
        'apikey': SERVICE_KEY,
        'Authorization': `Bearer ${SERVICE_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=minimal',
      },
      body: JSON.stringify({
        deleted_at: new Date().toISOString(),
        username: `deleted-${userId.slice(0, 8)}`,
      }),
    })
    if (!profileRes.ok) {
      const err = await profileRes.json().catch(() => ({}))
      throw new Error(err.message || `Failed to delete profile (${profileRes.status})`)
    }

    // 2. Ban the auth account and replace the email with a placeholder.
    //    - ban_duration prevents the user logging back in
    //    - Replacing the email frees it up so they can re-register with
    //      the same address if they change their mind
    const banRes = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
      method: 'PUT',
      headers: {
        'apikey': SERVICE_KEY,
        'Authorization': `Bearer ${SERVICE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: `deleted-${userId}@communio.invalid`,
        ban_duration: '876000h',
      }),
    })

    if (!banRes.ok) {
      const err = await banRes.json().catch(() => ({}))
      throw new Error(err.message || `Failed to deactivate account (${banRes.status})`)
    }

    // 3. Let go of the Apple / Google link (migration 125), so signing in with
    //    it again starts a new account instead of meeting this blocked one
    const idRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/release_oauth_identities`, {
      method: 'POST',
      headers: { 'apikey': SERVICE_KEY, 'Authorization': `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_user: userId }),
    })
    if (!idRes.ok) console.error('delete-account: Apple / Google link kept:', idRes.status, await idRes.text().catch(() => ''))

    return res.status(200).json({ success: true })
  } catch (err) {
    console.error('delete-account error:', err.message)
    return res.status(500).json({ error: err.message || 'Could not delete account' })
  }
}
