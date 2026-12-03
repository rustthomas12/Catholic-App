import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { esc } from '../_shared/html.ts'

// Platform admin → "Invite and make parish admin" (Admin → Parishes).
// Makes the person an admin of the parish and emails them one link:
//   - no account yet: the link creates it and asks them to set a password,
//     then opens the parish dashboard
//   - existing account: the link signs them in to the parish dashboard
// No default passwords: nothing secret is ever emailed.

const APP = 'https://app.getinfold.app'
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  // Caller must be a platform admin
  const token = req.headers.get('Authorization')?.replace('Bearer ', '')
  const { data: { user: caller } } = token ? await admin.auth.getUser(token) : { data: { user: null } }
  if (!caller) return json({ error: 'Sign in again' }, 401)
  const { data: callerProfile } = await admin.from('profiles').select('is_admin').eq('id', caller.id).single()
  if (callerProfile?.is_admin !== true) return json({ error: 'Platform admins only' }, 403)

  const { parish_id, email: rawEmail, full_name } = await req.json().catch(() => ({}))
  const email = String(rawEmail || '').trim().toLowerCase()
  const name = String(full_name || '').trim().slice(0, 120)
  if (!parish_id || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'A parish and a valid email are needed' }, 400)

  const { data: parish } = await admin.from('parishes').select('id, name, city, state, join_code').eq('id', parish_id).single()
  if (!parish) return json({ error: 'Parish not found' }, 404)

  const dashboard = `/parish-admin/${parish.id}`
  // New account: invite (creates the user; the link sets a password)
  let isNew = true
  let link = await admin.auth.admin.generateLink({
    type: 'invite', email,
    options: { data: { full_name: name || null }, redirectTo: `${APP}/reset-password?welcome=${parish.id}` },
  })
  if (link.error && /already|registered|exists/i.test(link.error.message)) {
    // Existing account: a sign-in link straight to the dashboard
    isNew = false
    link = await admin.auth.admin.generateLink({ type: 'magiclink', email, options: { redirectTo: `${APP}${dashboard}` } })
    // Invited before but never signed in (a resend): they still need to
    // choose a password, so send the set-password link again
    if (!link.error && link.data?.user && !link.data.user.last_sign_in_at) {
      isNew = true
      link = await admin.auth.admin.generateLink({ type: 'recovery', email, options: { redirectTo: `${APP}/reset-password?welcome=${parish.id}` } })
    }
  }
  if (link.error || !link.data?.user) return json({ error: 'Could not create the invite: ' + (link.error?.message ?? 'unknown') }, 500)
  const userId = link.data.user.id
  // Through our own address (vercel.json /api/confirm): mail filters distrust a
  // getinfold.app email whose button goes to a supabase.co address. Not the
  // app. host: an older saved copy of the app there would swallow the link
  const actionLink = `https://getinfold.app/api/confirm${new URL(link.data.properties.action_link).search}`

  // Grant: verified parish admin, following the parish, home parish set
  const { error: grantErr } = await admin.from('parish_admins')
    .upsert({ parish_id: parish.id, user_id: userId, role: 'admin' }, { onConflict: 'parish_id,user_id' })
  if (grantErr) return json({ error: 'Could not make them an admin: ' + grantErr.message }, 500)

  // Track it for Admin → Parishes (Invited / Joined, Resend)
  const { data: prior } = await admin.from('parish_invites').select('send_count').eq('parish_id', parish.id).eq('email', email).maybeSingle()
  await admin.from('parish_invites').upsert({
    parish_id: parish.id, email, user_id: userId, full_name: name || null, invited_by: caller.id,
    invited_at: new Date().toISOString(), send_count: (prior?.send_count ?? 0) + 1,
  }, { onConflict: 'parish_id,email' })
  await admin.from('parish_follows').upsert({ parish_id: parish.id, user_id: userId }, { onConflict: 'parish_id,user_id' })
  const { data: prof } = await admin.from('profiles').select('full_name, parish_id, pending_pastor_parish_id').eq('id', userId).single()
  const patch: Record<string, unknown> = {}
  if (!prof?.parish_id) patch.parish_id = parish.id
  if (prof?.pending_pastor_parish_id === parish.id) patch.pending_pastor_parish_id = null
  if (!prof?.full_name && name) patch.full_name = name
  // Invited admins go straight to their dashboard, not the parishioner tour
  if (isNew) patch.onboarding_completed = true
  if (Object.keys(patch).length) await admin.from('profiles').update(patch).eq('id', userId)
  if (!isNew) {
    await admin.from('notifications').insert({
      user_id: userId, type: 'pastor_verified', reference_id: parish.id, actor_id: caller.id, is_read: false,
      message: `You can now manage ${parish.name} on inFold. Open the parish dashboard to add Mass times, announcements and more.`,
    })
  }

  // Email
  const greeting = (prof?.full_name || name) ? `Dear ${esc(prof?.full_name || name)},` : 'Hello,'
  const button = (href: string, label: string) =>
    `<p style="margin:24px 0"><a href="${href}" style="display:inline-block;background:#C9A84C;color:#1B2A4A;font-weight:bold;text-decoration:none;padding:14px 22px;border-radius:8px">${label}</a></p>`
  const html = `
<div style="font-family:Georgia,serif;max-width:560px;margin:0 auto;color:#333;line-height:1.6">
  <div style="background:#1B2A4A;padding:20px;border-radius:8px 8px 0 0">
    <h2 style="color:#C9A84C;margin:0">${esc(parish.name)} is on inFold</h2>
  </div>
  <div style="padding:24px;border:1px solid #e5e5e5;border-top:none;border-radius:0 0 8px 8px">
    <p>${greeting}</p>
    <p>${esc(parish.name)} is set up on inFold, and you're its administrator. ${isNew
      ? 'Click below to choose your password. Your parish dashboard opens right after.'
      : 'Click below to open your parish dashboard.'}</p>
    ${button(actionLink, isNew ? 'Set my password and open the dashboard' : 'Open my parish dashboard')}
    <p>From the dashboard you can add Mass and Confession times, post announcements and events, and invite parishioners.
    Parishioners join with your parish code: <strong style="font-family:monospace;font-size:16px;letter-spacing:2px">${esc(parish.join_code)}</strong></p>
    <p style="font-size:13px;color:#888">This link works once and expires in 24 hours. If it has expired, sign in at <a href="${APP}/login">${APP.replace('https://', '')}/login</a>${isNew ? ' and choose "Forgot password"' : ''}.</p>
    <p>God bless,<br/>The inFold team</p>
  </div>
</div>`
  const resendKey = Deno.env.get('RESEND_API_KEY')
  let emailed = false
  if (resendKey && resendKey !== 're_placeholder') {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'inFold <noreply@getinfold.app>', to: [email], reply_to: 'info@getinfold.app',
        subject: `You're the administrator of ${parish.name} on inFold`, html,
      }),
    })
    emailed = r.ok
  }
  return json({ ok: true, isNew, emailed, userId })
})
