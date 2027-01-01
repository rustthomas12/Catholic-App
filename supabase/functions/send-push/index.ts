import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendFcmToUsers } from '../_shared/fcm.ts'

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
)

webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT')!,      // e.g. mailto:hello@getinfold.app
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!
)

// Map notification types to push-friendly titles and deep-link URLs
// Screen a notification opens when tapped — mirror of notificationPath() in
// src/lib/notifications.js (keep in sync). reference_id is a post ID for
// post-related types, otherwise the group / parish / organization ID.
function notificationPath(type: string, ref: string | null): string {
  switch (type) {
    case 'like':
    case 'comment':
    case 'parish_post':
    case 'group_post':
    case 'group_leader_post':
    case 'comment_reply':
      return ref ? `/post/${ref}` : '/'
    case 'group_message':
      return ref ? `/group/${ref}?tab=chat` : '/groups'
    case 'group_invite':
    case 'group_request':
    case 'group_request_response':
    case 'new_group_member':
      return ref ? `/group/${ref}` : '/groups'
    case 'new_parish_member':
    case 'pastor_verified':
    case 'parish_weekly':
      return ref ? `/parish-admin/${ref}` : '/'
    case 'parish_message':
      return ref ? `/parish-admin/${ref}?tab=messages` : '/'
    case 'parish_added':
      return ref ? `/parish/${ref}` : '/'
    case 'new_org_member':
      return ref ? `/org-admin/${ref}` : '/organizations'
    case 'org_announcement':
      return ref ? `/organization/${ref}` : '/organizations'
    case 'national_request':
      return '/admin'
    case 'national_request_resolved':
      return ref ? `/org-admin/${ref}` : '/organizations'
    case 'chapter_request_resolved':
      return ref ? `/organization/${ref}` : '/organizations'
    case 'chapter_request':
      return '/organizations'
    case 'post_flagged':
      return '/admin'
    case 'community_highlight':
      return ref ? `/highlight/${ref}` : '/'
    case 'parish_post_flagged':
    case 'parish_moderator':
      return ref ? `/parish/${ref}/moderation` : '/notifications'
    case 'prayer_response':
      return '/faith/prayer'
    case 'confession_reminder':
      return '/faith/confession-tracker'
    case 'direct_message':
      return ref ? `/messages?to=${ref}` : '/messages'
    case 'event_reminder':
    case 'event_update': // a cancelled event has no reference
    case 'new_event':
    case 'event_rsvps':
    case 'event_nudge':
      return ref ? `/event/${ref}` : '/notifications'
    case 'morning_offering_reminder':
      return '/faith/morning-offering'
    case 'daily_readings_reminder':
      return '/faith'
    default:
      return '/'
  }
}

function formatNotification(type: string, message: string | null, actorName: string | undefined, referenceId: string | null): {
  title: string
  body: string
  url: string
  tag: string
} {
  const actor = actorName || 'Someone'
  const body = message || ''

  const formats: Record<string, { title: string; body: string }> = {
    like:                   { title: 'New like',              body: `${actor} liked your post` },
    comment:                { title: 'New comment',           body: `${actor} commented on your post` },
    group_invite:           { title: 'Group invitation',      body: `${actor} invited you to a group` },
    group_request:          { title: 'Join request',          body: `${actor} wants to join your group` },
    group_request_response: { title: 'Group update',          body: body || `Your group request was reviewed` },
    // Announcements and clergy/staff posts (migration 092) share this type
    parish_post:            { title: 'From your parish',      body: body || `New post from your parish` },
    prayer_response:        { title: 'Prayer response',     body: `${actor} prayed for your intention` },
    confession_reminder:    { title: 'Confession reminder',  body: body || `Time to prepare for confession` },
    direct_message:         { title: 'New message',         body: `${actor} sent you a message` },
    event_reminder:         { title: 'Event reminder',      body: body || `You have an upcoming event` },
    event_update:           { title: 'Event update',        body: body || `An event you're going to has changed` },
    comment_reply:          { title: 'New comment',         body: body || `${actor} also commented` },
    group_message:          { title: 'Group chat',          body: body || `New message in your group chat` },
    group_leader_post:      { title: 'New group post',      body: body || `${actor} posted in your group` },
    new_event:              { title: 'New event',           body: body || `A new event was added` },
    event_rsvps:            { title: 'Your event',          body: body || `See who's coming to your event` },
    event_nudge:            { title: 'Are you coming?',     body: body || `Let the organizers know if you're coming` },
    post_flagged:             { title: 'New report',             body: body || `Something was reported for review` },
    community_highlight:      { title: 'Today in your parish',   body: body || 'New posts in your parish community' },
    parish_post_flagged:      { title: 'Post reported',          body: body || `A post in your parish was reported` },
    parish_moderator:         { title: 'You\'re a parish moderator', body: body || 'You can now hide posts that break the community guidelines' },
    new_parish_member:        { title: 'New parish follower',     body: `${actor} is following your parish` },
    parish_message:           { title: 'New parish message',      body: body || `${actor} sent your parish a message` },
    parish_weekly:            { title: 'Your week at the parish', body: body || "This week's checklist is ready" },
    pastor_verified:          { title: "You're verified",          body: body || 'Your parish dashboard is ready' },
    parish_added:             { title: 'Your parish is on inFold', body: body || 'The parish you asked for is now on inFold' },
    group_post:               { title: 'New group post',          body: body || `${actor} posted in your group` },
    new_group_member:         { title: 'New group member',        body: body || `${actor} joined your group` },
    new_org_member:           { title: 'New org member',          body: body || `${actor} joined your organization` },
    org_announcement:         { title: 'Announcement',            body: body || 'New announcement from your organization' },
    chapter_request:          { title: 'Chapter request',         body: body || `${actor} requested a chapter` },
    chapter_request_resolved: { title: 'Chapter request update',  body: body || `Your chapter request was reviewed` },
    national_request:          { title: 'National organization request', body: body || 'An organization asked to be national' },
    national_request_resolved: { title: 'National organization',  body: body || 'Your request was reviewed' },
    morning_offering_reminder: { title: 'Morning Offering',       body: body || 'Offer your day to God before it begins.' },
    daily_readings_reminder:   { title: 'Daily Readings',          body: body || "Today's Mass readings are ready." },
  }

  const format = formats[type] ?? { title: 'inFold', body: body }

  return {
    title: format.title,
    body: format.body,
    url: notificationPath(type, referenceId),
    // Use type as tag base so same-type events can stack; add random suffix for uniqueness
    tag: `${type}-${Date.now()}`,
  }
}

serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 })
  }

  let payload: any
  try {
    payload = await req.json()
  } catch {
    return new Response('Invalid JSON', { status: 400 })
  }

  // Supabase Database Webhook payload:
  // { type: 'INSERT', table: 'notifications', record: { ... }, old_record: null }
  // This endpoint is public (the database webhook sends no credentials), so
  // the payload is only a pointer: atomically claim the stored notification —
  // recent and not yet pushed — and send what the database says, never what
  // the request says. Forged / replayed calls get nothing.
  const id = payload?.record?.id
  if (!id) {
    return new Response('No record in payload', { status: 400 })
  }
  // claim_notification_push (migration 102) applies the push rules: in-app
  // only types and the daily cap (quiet hours were removed in 146; a
  // deliver_after time still held is woken by the deliver-held-pushes job). It returns the row only
  // if this call may push it, and marks it pushed in the same step.
  const { data: claimed, error: claimError } = await supabase
    .rpc('claim_notification_push', { p_id: id })
  if (claimError) {
    console.log(`claim_notification_push failed: ${claimError.message}`)
    return new Response('Claim failed', { status: 500 })
  }
  const record = Array.isArray(claimed) ? claimed[0] : claimed
  if (!record) {
    return new Response('Not pushed: held, in-app only, over the daily cap, stale or already sent', { status: 200 })
  }

  const { user_id, type, message, actor_id, reference_id } = record

  if (!user_id) {
    return new Response('No user_id in notification record', { status: 400 })
  }

  // Notification preferences are enforced when the notification is inserted
  // (apply_notification_preferences, migration 040): a disabled type never
  // reaches this function.

  // Resolve actor name if present
  let actorName: string | undefined
  if (actor_id) {
    const { data: actor } = await supabase
      .from('profiles')
      .select('full_name')
      .eq('id', actor_id)
      .single()
    actorName = actor?.full_name ?? undefined
  }

  // Fetch all web push subscriptions for this user
  const { data: subscriptions } = await supabase
    .from('push_subscriptions')
    .select('endpoint, p256dh, auth')
    .eq('user_id', user_id)

  const notification = formatNotification(type, message, actorName, reference_id ?? null)
  // ?pn=<id> lets the app record that this push was opened (migration 107):
  // aggregate open counts for the parish Reach tab, never who opened what
  notification.url = `${notification.url}${notification.url.includes('?') ? '&' : '?'}pn=${id}`

  // iOS / Android app devices (Firebase Cloud Messaging)
  const native = await sendFcmToUsers(supabase, [user_id], notification)

  if (!subscriptions || subscriptions.length === 0) {
    if (native.sent + native.failed + native.expired === 0) {
      return new Response('No push subscriptions for user', { status: 200 })
    }
    return new Response(
      JSON.stringify({ sent: native.sent, failed: native.failed, ...(native.errors.length ? { reasons: native.errors } : {}) }),
      { headers: { 'Content-Type': 'application/json' }, status: 200 }
    )
  }

  const pushPayload = JSON.stringify({
    title: notification.title,
    body: notification.body,
    // PNG: Android Chrome shows nothing for an SVG notification icon
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-72.png',
    url: notification.url,
    tag: notification.tag,
  })

  // Why each failed device failed, returned to the caller for diagnosis
  // (the caller already had to own a fresh, unsent notification id)
  const reasons: string[] = [...native.errors]

  // Send to all subscribed devices, cleaning up expired ones
  const results = await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          pushPayload
        )
      } catch (err: any) {
        // 410 Gone / 404 Not Found = subscription expired or revoked. Apple
        // also answers 403 / 400 for subscriptions made with another VAPID key
        // or for a device that no longer exists — remove those too, or they
        // fail on every notification.
        const reason = String(err.body ?? err.message ?? '')
        reasons.push(`web ${new URL(sub.endpoint).host}: ${err.statusCode} ${reason.slice(0, 120)}`)
        console.log(`Push to ${new URL(sub.endpoint).host} failed: ${err.statusCode} ${reason.slice(0, 200)}`)
        const dead = err.statusCode === 410 || err.statusCode === 404 ||
          /VapidPkHashMismatch|BadDeviceToken|Unregistered|ExpiredSubscription|BadWebPushTopic/i.test(reason)
        if (dead) {
          await supabase
            .from('push_subscriptions')
            .delete()
            .eq('endpoint', sub.endpoint)
          console.log(`Cleaned up expired subscription: ${sub.endpoint}`)
        } else {
          throw err
        }
      }
    })
  )

  const sent = results.filter((r) => r.status === 'fulfilled').length + native.sent
  const failed = results.filter((r) => r.status === 'rejected').length + native.failed

  console.log(`Push for user ${user_id}: ${sent} sent, ${failed} failed (type: ${type})`)

  return new Response(
    JSON.stringify({ sent, failed, ...(reasons.length ? { reasons } : {}) }),
    { headers: { 'Content-Type': 'application/json' }, status: 200 }
  )
})
