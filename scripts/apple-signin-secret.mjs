// Makes the "Secret Key (for OAuth)" Supabase needs for Sign in with Apple
// and puts it on the clipboard (never printed). Apple limits it to 6 months,
// so run this again before it expires and paste the new one into
// Supabase → Authentication → Sign In / Providers → Apple.
//
//   node scripts/apple-signin-secret.mjs ~/path/to/AuthKey_798WH65UQZ.p8
import { createPrivateKey, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { basename } from 'node:path'

const TEAM_ID = '9KJ4QM5DWX'
const SERVICES_ID = 'app.getinfold.web'
const DAYS = 180 // Apple's limit is 15777000 seconds (about 182 days)

const file = process.argv[2]
const keyId = basename(file ?? '').match(/^AuthKey_([A-Z0-9]{10})/)?.[1]
if (!keyId) {
  console.error('Usage: node scripts/apple-signin-secret.mjs <path to AuthKey_XXXXXXXXXX.p8>')
  process.exit(1)
}

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const iat = Math.floor(Date.now() / 1000)
const exp = iat + DAYS * 86400
const body = `${b64({ alg: 'ES256', kid: keyId })}.${b64({ iss: TEAM_ID, iat, exp, aud: 'https://appleid.apple.com', sub: SERVICES_ID })}`
const signature = sign('sha256', Buffer.from(body), {
  key: createPrivateKey(readFileSync(file)), dsaEncoding: 'ieee-p1363',
}).toString('base64url')

execFileSync('pbcopy', { input: `${body}.${signature}` })
console.log(`Copied to the clipboard. Expires ${new Date(exp * 1000).toDateString()}.`)
