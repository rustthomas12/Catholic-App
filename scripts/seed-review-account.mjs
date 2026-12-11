/**
 * Creates (or tops up) the App Review demo account so Apple and Google
 * reviewers sign in to an app with something in it.
 *
 *   node --env-file=.env.local scripts/seed-review-account.mjs [parish id]
 *
 * - appreview@getinfold.app, email confirmed, NO password: set one with
 *   "Forgot password" on the login screen (mail reaches the getinfold.app
 *   catch-all), then put it in App Store Connect / Play Console.
 * - With no parish id: uses "inFold Sample Parish", creating it if needed,
 *   with a welcome message, Mass and confession times and an upcoming
 *   potluck with a sign-up sheet. It's plainly labeled as a sample, so no
 *   real parish appears to be on inFold without having agreed to it, and
 *   it has no map location, so it doesn't show up in "Near me".
 * - With a parish id (from the parish page's address): uses that parish.
 * - Follows that parish and sets it as home parish. Re-running with another
 *   parish moves the account, its group and its parish posts there.
 * - Creates a public parish group it runs, and three posts of its own
 *   (parish post, prayer request, group post).
 * Safe to re-run: existing rows are reused, nothing is duplicated.
 */
import { createClient } from '@supabase/supabase-js'

const url = process.env.VITE_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
  console.error('Need VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (run with --env-file=.env.local)')
  process.exit(1)
}
const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })

const EMAIL = 'appreview@getinfold.app'
const GIVEN_PARISH = process.argv[2] || process.env.REVIEW_PARISH_ID
if (GIVEN_PARISH && !/^[0-9a-f-]{36}$/i.test(GIVEN_PARISH)) {
  console.error('Not a parish id: ' + GIVEN_PARISH)
  process.exit(1)
}
const GROUP_NAME = 'Daily Rosary Circle'
const SAMPLE_PARISH = 'inFold Sample Parish'

function must({ data, error }, what) {
  if (error) throw new Error(`${what}: ${error.message}`)
  return data
}

async function sampleParish() {
  const fields = {
    name: SAMPLE_PARISH,
    country: 'US',
    is_official: false,
    // Counts as on inFold (parishes_on_infold), so it doesn't offer to
    // "ask inFold to contact this parish"
    premium_sponsored: true,
    data_source: 'admin',
    description: 'A sample parish for trying out inFold. Parishes that join inFold share announcements, events, groups and prayer requests like this.',
    welcome_message: 'Welcome! This is a sample parish, so you can see what a parish looks like on inFold. Look around, RSVP to the potluck or sign up to bring something.',
    mass_times: { 'Saturday Vigil': '5:00 PM', Sunday: '8:00 AM, 10:30 AM', Weekdays: '8:00 AM' },
    confession_times: { Saturday: '3:30 to 4:30 PM' },
  }
  const found = must(await db.from('parishes').select('id').eq('name', SAMPLE_PARISH), 'sample parish lookup')[0]
  if (found) {
    must(await db.from('parishes').update(fields).eq('id', found.id), 'sample parish')
    return found.id
  }
  return must(await db.from('parishes').insert(fields).select('id').single(), 'sample parish').id
}

// The potluck stays 6 to 12 days out: upcoming whenever review happens, and
// inside Home's 14-day "Coming up"
async function samplePotluck(parishId, creatorId) {
  const TITLE = 'Parish Potluck Supper'
  const start = new Date(Date.now() + 12 * 86400e3)
  start.setUTCHours(1, 0, 0, 0) // 5 PM Pacific (8 PM Eastern) the evening before
  const fields = {
    title: TITLE,
    description: 'Join us in the parish hall after the Saturday Vigil Mass. Bring a dish to share, and sign up below so we have a bit of everything. Everyone is welcome!',
    location: 'Parish hall',
    parish_id: parishId,
    creator_id: creatorId,
  }
  let event = must(await db.from('events').select('id, start_time').eq('parish_id', parishId).eq('title', TITLE), 'potluck lookup')[0]
  if (!event) {
    event = must(await db.from('events').insert({ ...fields, start_time: start.toISOString(), end_time: new Date(+start + 2 * 3600e3).toISOString() }).select('id, start_time').single(), 'potluck')
  } else if (Math.abs(new Date(event.start_time) - Date.now() - 9 * 86400e3) > 3 * 86400e3) {
    must(await db.from('events').update({ start_time: start.toISOString(), end_time: new Date(+start + 2 * 3600e3).toISOString() }).eq('id', event.id), 'potluck date')
  }
  const ITEMS = [['Main dish', 6], ['Side dish or salad', 6], ['Dessert', 4], ['Drinks', 3], ['Setup', 2], ['Cleanup', 3]]
  const have = must(await db.from('event_signup_items').select('label').eq('event_id', event.id), 'sign-up lookup')
  for (const [i, [label, slots]] of ITEMS.entries()) {
    if (have.some((h) => h.label === label)) continue
    must(await db.from('event_signup_items').insert({ event_id: event.id, label, slots, position: i, created_by: creatorId }), 'sign-up item')
  }
}

const PARISH_ID = GIVEN_PARISH || await sampleParish()

async function findUser() {
  for (let page = 1; page < 50; page++) {
    const { users } = must(await db.auth.admin.listUsers({ page, perPage: 200 }), 'list users')
    const hit = users.find((u) => u.email?.toLowerCase() === EMAIL)
    if (hit) return hit
    if (users.length < 200) return null
  }
  return null
}

let user = await findUser()
if (!user) {
  user = must(await db.auth.admin.createUser({
    email: EMAIL,
    email_confirm: true,
    user_metadata: { full_name: 'App Review', username: 'appreview' },
  }), 'create user').user
  console.log('created', EMAIL)
} else {
  console.log('exists', EMAIL)
}
const uid = user.id

// Profile (the signup trigger may already have made the row)
must(await db.from('profiles').upsert({
  id: uid,
  full_name: 'App Review',
  username: 'appreview',
  bio: 'Demo account for app review.',
  parish_id: PARISH_ID,
  onboarding_completed: true,
}), 'profile')

// Follow the parish (and only it, so reviewers see one clear home parish)
must(await db.from('parish_follows').delete().eq('user_id', uid).neq('parish_id', PARISH_ID), 'old follows')
const follow = must(await db.from('parish_follows').select('id').eq('user_id', uid).eq('parish_id', PARISH_ID), 'follow lookup')
if (!follow.length) must(await db.from('parish_follows').insert({ user_id: uid, parish_id: PARISH_ID }), 'follow')

// Group it runs
let group = must(await db.from('groups').select('id').eq('creator_id', uid).eq('name', GROUP_NAME), 'group lookup')[0]
if (!group) {
  group = must(await db.from('groups').insert({
    name: GROUP_NAME,
    description: 'Praying the Rosary together, one decade at a time. Share intentions and join in whenever you can.',
    category: 'interest',
    parish_id: PARISH_ID,
    creator_id: uid,
    is_private: false,
  }).select('id').single(), 'group')
}
// Re-run with another parish: the group and its parish posts move with the account
must(await db.from('groups').update({ parish_id: PARISH_ID }).eq('id', group.id), 'group parish')
must(await db.from('posts').update({ parish_id: PARISH_ID }).eq('author_id', uid).not('parish_id', 'is', null).neq('parish_id', PARISH_ID), 'move posts')
const member = must(await db.from('group_members').select('id').eq('group_id', group.id).eq('user_id', uid), 'member lookup')
if (!member.length) must(await db.from('group_members').insert({ group_id: group.id, user_id: uid, role: 'admin' }), 'member')

// Posts
const POSTS = [
  { content: 'Grateful for this parish community. The new Rosary group meets online all week. Everyone is welcome to join!', parish_id: PARISH_ID },
  { content: 'Please pray for my grandmother, who is recovering from surgery this week. Thank you!', parish_id: PARISH_ID, is_prayer_request: true },
  { content: "This Friday we'll pray the Sorrowful Mysteries together. Post your intentions below and we'll include them.", group_id: group.id },
]
const existing = must(await db.from('posts').select('content').eq('author_id', uid).is('deleted_at', null), 'post lookup')
for (const p of POSTS) {
  if (existing.some((e) => e.content === p.content)) continue
  must(await db.from('posts').insert({ author_id: uid, ...p }), 'post')
}

if (!GIVEN_PARISH) await samplePotluck(PARISH_ID, uid)

console.log('done: user', uid, '· parish', PARISH_ID, '· group', group.id)
