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
 * - Sample parish only: a lived-in week. A sample pastor and four sample
 *   parishioners (sample-*@getinfold.app, no passwords) with posts, an
 *   announcement, a featured post, comments, "praying" responses, prayer
 *   requests, a Bible study and a youth night alongside the potluck (with
 *   RSVPs and sign-ups), and First Friday adoration with hours taken.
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

async function findUser(email = EMAIL) {
  for (let page = 1; page < 50; page++) {
    const { users } = must(await db.auth.admin.listUsers({ page, perPage: 200 }), 'list users')
    const hit = users.find((u) => u.email?.toLowerCase() === email)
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

if (!GIVEN_PARISH) {
  await samplePotluck(PARISH_ID, uid)
  await sampleCommunity(PARISH_ID, uid, group.id)
}

console.log('done: user', uid, '· parish', PARISH_ID, '· group', group.id)

// ── A lived-in week in the sample parish ──────────────────────
async function sampleCommunity(parishId, reviewerId, groupId) {
  const PEOPLE = [
    { key: 'pastor', name: 'Fr. Daniel Kerr', bio: 'Pastor of the sample parish.', clergy: true },
    { key: 'maria', name: 'Maria G.', bio: 'Youth ministry volunteer. Coffee after the 10:30.' },
    { key: 'james', name: 'James O.', bio: 'Lector and Wednesday Bible study regular.' },
    { key: 'teresa', name: 'Teresa L.', bio: 'Mother of three, choir alto.' },
    { key: 'paul', name: 'Paul N.', bio: 'New dad. Knights of Columbus.' },
  ]
  const who = {}
  for (const p of PEOPLE) {
    const email = `sample-${p.key}@getinfold.app`
    let u = await findUser(email)
    if (!u) u = must(await db.auth.admin.createUser({ email, email_confirm: true, user_metadata: { full_name: p.name, username: `sample_${p.key}` } }), 'sample user').user
    must(await db.from('profiles').upsert({
      id: u.id, full_name: p.name, username: `sample_${p.key}`, bio: p.bio, parish_id: parishId,
      onboarding_completed: true, is_verified_clergy: !!p.clergy,
    }), 'sample profile')
    const f = must(await db.from('parish_follows').select('id').eq('user_id', u.id).eq('parish_id', parishId), 'sample follow lookup')
    if (!f.length) must(await db.from('parish_follows').insert({ user_id: u.id, parish_id: parishId }), 'sample follow')
    who[p.key] = u.id
  }
  must(await db.from('parish_admins').upsert({ parish_id: parishId, user_id: who.pastor, role: 'admin' }, { onConflict: 'parish_id,user_id' }), 'sample pastor')
  for (const k of ['maria', 'teresa']) {
    const m = must(await db.from('group_members').select('id').eq('group_id', groupId).eq('user_id', who[k]), 'sample member lookup')
    if (!m.length) must(await db.from('group_members').insert({ group_id: groupId, user_id: who[k], role: 'member' }), 'sample member')
  }

  const ago = (hours) => new Date(Date.now() - hours * 3600e3).toISOString()
  // Posts: [author, content, extra, hours ago]
  const POSTS = [
    ['pastor', 'First Friday Adoration\n\nJoin us in the chapel on the first Friday of every month, 9 AM to noon. Sign up for an hour under Events so our Lord is never left alone. Drop in any time, even for a few minutes.', { is_announcement: true }, 30],
    ['maria', 'Our youth group packed 200 lunches for the shelter downtown on Saturday. Thank you to every family who donated bread, fruit and their time!', { featured: true }, 52],
    ['teresa', 'Please pray for my son Michael, who starts a new job on Monday. He has been searching for a long time. Thank you!', { is_prayer_request: true }, 20],
    ['james', "Is anyone driving to the Wednesday Bible study from the north side of town? Happy to share rides. We're starting the Gospel of John.", {}, 9],
    ['paul', 'Thank you to everyone who brought meals after our daughter was born. We felt so loved by this parish. She will be baptized next month!', {}, 70],
    ['maria', 'Tonight we pray the Glorious Mysteries. Add your intentions below!', { group: true }, 5],
  ]
  const ids = {}
  for (const [k, content, extra, h] of POSTS) {
    const have = must(await db.from('posts').select('id').eq('author_id', who[k]).eq('content', content).is('deleted_at', null), 'sample post lookup')[0]
    const row = { author_id: who[k], content, created_at: ago(h),
      ...(extra.group ? { group_id: groupId } : { parish_id: parishId }),
      ...(extra.is_announcement ? { is_announcement: true } : {}),
      ...(extra.is_prayer_request ? { is_prayer_request: true } : {}),
      ...(extra.featured ? { featured_at: ago(h - 2), featured_by: who.pastor } : {}) }
    ids[content.slice(0, 20)] = have?.id ?? must(await db.from('posts').insert(row).select('id').single(), 'sample post').id
  }
  const post = (start) => ids[start.slice(0, 20)]
  // The reviewer's own posts get responses too
  const mine = must(await db.from('posts').select('id, content').eq('author_id', reviewerId).is('deleted_at', null), 'reviewer posts')
  const grandma = mine.find((p) => p.content.startsWith('Please pray for my grandmother'))?.id
  const rosary = mine.find((p) => p.content.startsWith('Grateful for this parish'))?.id

  const COMMENTS = [
    [grandma, 'teresa', 'Praying for her and for your family. 🙏', 18],
    [grandma, 'pastor', "I'll remember her at Mass this week.", 16],
    [post('Please pray for my son'), 'maria', 'Praying! We went through this last year, it will come.', 14],
    [post('Is anyone driving to'), 'paul', "I'm coming from Maple Street, I can pick you up at 6:40.", 7],
    [post('Thank you to everyone who'), 'teresa', 'Congratulations! Such a blessing.', 60],
    [post('Our youth group packed'), 'james', 'Amazing work, thank you to the teens!', 40],
    [rosary, 'maria', 'Joined! Thanks for starting this.', 26],
  ]
  for (const [postId, k, content, h] of COMMENTS) {
    if (!postId) continue
    const have = must(await db.from('comments').select('id').eq('post_id', postId).eq('author_id', who[k]).eq('content', content), 'sample comment lookup')
    if (!have.length) must(await db.from('comments').insert({ post_id: postId, author_id: who[k], content, created_at: ago(h) }), 'sample comment')
  }
  // Likes ("Praying" on prayer requests)
  const LIKES = [
    [grandma, ['maria', 'james', 'teresa', 'paul', 'pastor']],
    [post('Please pray for my son'), ['maria', 'james', 'paul', 'pastor']],
    [post('Our youth group packed'), ['teresa', 'james', 'paul', 'pastor']],
    [post('Thank you to everyone who'), ['maria', 'teresa', 'james', 'pastor']],
    [post('First Friday Adoration'), ['maria', 'teresa', 'paul']],
    [post('Is anyone driving to'), ['paul']],
    [rosary, ['maria', 'teresa']],
  ]
  for (const [postId, keys] of LIKES) {
    if (!postId) continue
    for (const k of keys) {
      const have = must(await db.from('likes').select('id').eq('post_id', postId).eq('user_id', who[k]), 'sample like lookup')
      if (!have.length) must(await db.from('likes').insert({ post_id: postId, user_id: who[k] }), 'sample like')
    }
  }

  // Prayer wall
  const PRAYERS = [
    ['james', 'For all the sick of our parish, and those who care for them.', ['maria', 'teresa', 'paul']],
    ['paul', 'For our daughter, as she is baptized next month.', ['maria', 'james', 'teresa', 'pastor']],
  ]
  for (const [k, content, prayers] of PRAYERS) {
    let pr = must(await db.from('prayer_requests').select('id').eq('author_id', who[k]).eq('content', content).is('deleted_at', null), 'sample prayer lookup')[0]
    if (!pr) pr = must(await db.from('prayer_requests').insert({ author_id: who[k], parish_id: parishId, content }).select('id').single(), 'sample prayer')
    for (const p of prayers) {
      const have = must(await db.from('prayer_responses').select('id').eq('prayer_request_id', pr.id).eq('user_id', who[p]), 'sample response lookup')
      if (!have.length) must(await db.from('prayer_responses').insert({ prayer_request_id: pr.id, user_id: who[p] }), 'sample response')
    }
  }

  // Two more upcoming events, kept a few days out like the potluck
  // days: how far out; weekdayUtc (0-6): move forward to that UTC weekday
  async function upcoming(title, days, utcHour, fields, weekdayUtc) {
    const start = new Date(Date.now() + days * 86400e3)
    while (weekdayUtc != null && start.getUTCDay() !== weekdayUtc) start.setUTCDate(start.getUTCDate() + 1)
    start.setUTCHours(utcHour, 0, 0, 0)
    const times = { start_time: start.toISOString(), end_time: new Date(+start + 90 * 60e3).toISOString() }
    let ev = must(await db.from('events').select('id, start_time').eq('parish_id', parishId).eq('title', title), 'sample event lookup')[0]
    if (!ev) ev = must(await db.from('events').insert({ title, parish_id: parishId, creator_id: who.pastor, ...fields, ...times }).select('id, start_time').single(), 'sample event')
    else if (new Date(ev.start_time) < Date.now() + 86400e3 || (weekdayUtc != null && new Date(ev.start_time).getUTCDay() !== weekdayUtc)) must(await db.from('events').update(times).eq('id', ev.id), 'sample event date')
    return ev.id
  }
  const bible = await upcoming('Wednesday Bible Study: the Gospel of John', 3, 0, {
    description: 'We read the Gospel of John a chapter at a time, with coffee and a short reflection from Fr. Daniel. Bring a Bible, or borrow one of ours.', location: 'Parish library' }, 4) // 7 PM Eastern Wednesday = Thursday 00:00 UTC
  const youth = await upcoming('Youth Night: pizza and Praise', 8, 23, {
    description: 'For high schoolers: pizza, games, then praise and worship in the church. Parents welcome to stay for the last half hour.', location: 'Parish hall' })
  const potluck = must(await db.from('events').select('id').eq('parish_id', parishId).eq('title', 'Parish Potluck Supper'), 'potluck lookup')[0]?.id
  const RSVPS = [[potluck, ['maria', 'james', 'teresa', 'paul', 'pastor']], [bible, ['james', 'paul', 'teresa', 'pastor']], [youth, ['maria', 'pastor']]]
  for (const [eventId, keys] of RSVPS) {
    if (!eventId) continue
    for (const k of keys) {
      const have = must(await db.from('event_rsvps').select('id').eq('event_id', eventId).eq('user_id', who[k]), 'sample rsvp lookup')
      if (!have.length) must(await db.from('event_rsvps').insert({ event_id: eventId, user_id: who[k], response: 'yes' }), 'sample rsvp')
    }
  }
  if (potluck) {
    const items = must(await db.from('event_signup_items').select('id, label').eq('event_id', potluck), 'potluck items')
    const item = (label) => items.find((i) => i.label === label)?.id
    const SIGNUPS = [['Main dish', 'teresa', 'Baked ziti'], ['Dessert', 'maria', 'Brownies'], ['Drinks', 'james', 'Lemonade and iced tea'], ['Setup', 'paul', null]]
    for (const [label, k, note] of SIGNUPS) {
      if (!item(label)) continue
      const have = must(await db.from('event_signups').select('item_id').eq('item_id', item(label)).eq('user_id', who[k]), 'sample signup lookup')
      if (!have.length) must(await db.from('event_signups').insert({ item_id: item(label), user_id: who[k], note }), 'sample signup')
    }
  }

  // First Friday adoration, with a few hours taken on the next one
  let ad = must(await db.from('adoration_schedules').select('id').eq('parish_id', parishId).eq('weekday', 5).eq('week_of_month', 1), 'adoration lookup')[0]
  if (!ad) ad = must(await db.from('adoration_schedules').insert({
    parish_id: parishId, title: 'First Friday Adoration', location: 'Chapel', weekday: 5, week_of_month: 1,
    start_time: '09:00', end_time: '12:00', slot_minutes: 60, capacity: 2, created_by: who.pastor,
    notes: 'Please stay until the next person arrives.' }).select('id').single(), 'adoration')
  const nyToday = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }))
  let d = new Date(nyToday.getFullYear(), nyToday.getMonth(), nyToday.getDate())
  const dates = []
  while (dates.length < 2) {
    if (d.getDay() === 5 && d.getDate() <= 7) dates.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
    d.setDate(d.getDate() + 1)
  }
  const onDate = dates.join(' and ')
  for (const [i, date] of dates.entries()) {
    for (const [slot, k] of (i === 0 ? [[0, 'maria'], [0, 'paul'], [1, 'teresa']] : [[0, 'james'], [2, 'maria']])) {
      const have = must(await db.from('adoration_signups').select('user_id').eq('schedule_id', ad.id).eq('on_date', date).eq('user_id', who[k]), 'adoration signup lookup')
      if (!have.length) must(await db.from('adoration_signups').insert({ schedule_id: ad.id, on_date: date, slot_index: slot, user_id: who[k] }), 'adoration signup')
    }
  }
  console.log('sample community: 5 people, posts, events, adoration on', onDate)
}
