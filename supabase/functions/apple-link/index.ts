import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Sign in with Apple: remember and end the connection (migration 125).
//   { action: 'save', code }           iPhone app: one-time code from Apple
//   { action: 'save', refresh_token }  website / Android: from the sign-in
//   { action: 'disconnect' }           api/delete-account, as the person
// Always acts on the caller's own account.
//
// Secret: APPLE_SIGNIN_KEY, the contents of AuthKey_798WH65UQZ.p8
//   supabase secrets set APPLE_SIGNIN_KEY="$(cat AuthKey_798WH65UQZ.p8)"
// Until it is set, website tokens are still saved and nothing is revoked.

const TEAM_ID = '9KJ4QM5DWX'
const KEY_ID = '798WH65UQZ'
const APP = 'app.getinfold'
const WEB = 'app.getinfold.web'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const b64url = (input: string | ArrayBuffer) => {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input)
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function clientSecret(clientId: string): Promise<string | null> {
  const pem = Deno.env.get('APPLE_SIGNIN_KEY')
  if (!pem) return null
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\\n|\s/g, '')), c => c.charCodeAt(0))
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const now = Math.floor(Date.now() / 1000)
  const body = `${b64url(JSON.stringify({ alg: 'ES256', kid: KEY_ID }))}.${b64url(JSON.stringify({ iss: TEAM_ID, iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub: clientId }))}`
  return `${body}.${b64url(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(body)))}`
}

const apple = (path: string, form: Record<string, string>) =>
  fetch(`https://appleid.apple.com/auth/${path}`, { method: 'POST', body: new URLSearchParams(form), signal: AbortSignal.timeout(6000) })

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  const token = req.headers.get('Authorization')?.replace('Bearer ', '')
  const { data: { user } } = token ? await admin.auth.getUser(token) : { data: { user: null } }
  if (!user) return json({ error: 'Sign in again' }, 401)
  const body = await req.json().catch(() => ({}))

  try {
    if (body.action === 'save') {
      if (!user.identities?.some(i => i.provider === 'apple')) return json({ error: 'Not an Apple sign-in' }, 400)
      let clientId = WEB
      let refresh = typeof body.refresh_token === 'string' ? body.refresh_token : ''
      if (typeof body.code === 'string' && body.code) {
        clientId = APP
        const secret = await clientSecret(APP)
        if (!secret) return json({ error: 'Not configured' }, 503)
        const r = await apple('token', { client_id: APP, client_secret: secret, code: body.code, grant_type: 'authorization_code' })
        const out = await r.json().catch(() => ({}))
        if (!r.ok || !out.refresh_token) { console.error('Apple code exchange:', out.error ?? r.status); return json({ error: 'Apple refused the code', reason: out.error }, 502) }
        refresh = out.refresh_token
      }
      if (!refresh || refresh.length > 2000) return json({ error: 'Nothing to save' }, 400)
      const { error } = await admin.from('apple_tokens')
        .upsert({ user_id: user.id, client_id: clientId, refresh_token: refresh, updated_at: new Date().toISOString() }, { onConflict: 'user_id,client_id' })
      if (error) throw error
      return json({ ok: true })
    }

    if (body.action === 'disconnect') {
      const { data: rows, error } = await admin.from('apple_tokens').select('client_id, refresh_token').eq('user_id', user.id)
      if (error) throw error
      let revoked = 0
      for (const row of rows ?? []) {
        const secret = await clientSecret(row.client_id)
        if (!secret) break
        const r = await apple('revoke', { client_id: row.client_id, client_secret: secret, token: row.refresh_token, token_type_hint: 'refresh_token' })
        if (!r.ok) { console.error('Apple revoke:', r.status, (await r.text()).slice(0, 200)); continue }
        revoked++
        await admin.from('apple_tokens').delete().eq('user_id', user.id).eq('client_id', row.client_id)
      }
      return json({ ok: revoked === (rows?.length ?? 0), saved: rows?.length ?? 0, revoked })
    }
    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    console.error('apple-link:', (e as Error).message)
    return json({ error: 'Something went wrong' }, 500)
  }
})
