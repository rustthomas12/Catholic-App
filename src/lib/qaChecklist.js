// Feature checklist for Admin → QA checklist. Each item's id is what
// admin_qa_results stores, so never reuse or rename an id. Retire an item by
// deleting it (old results for it are ignored). Add new items freely.
//
// role: who you need to be signed in as to test it
//   visitor | member | pastor | moderator | org | diocese | admin | device

export const QA_ROLES = {
  visitor:   'Signed out',
  member:    'Parishioner',
  pastor:    'Parish team',
  moderator: 'Parish moderator',
  org:       'Organization admin',
  diocese:   'Diocese admin',
  admin:     'Platform admin',
  device:    'Phone app only',
}

export const QA_SECTIONS = [
  {
    id: 'auth', title: 'Sign up, sign in and onboarding',
    items: [
      { id: 'auth.signup', role: 'visitor', path: '/signup', title: 'Sign up with email', steps: 'Create a new account. The check-email page appears and the confirmation email arrives.' },
      { id: 'auth.confirm', role: 'visitor', path: '/check-email', title: 'Confirm email link', steps: 'Click the link in the email. You land signed in on onboarding, not an error page.' },
      { id: 'auth.login', role: 'visitor', path: '/login', title: 'Sign in / wrong password', steps: 'Sign in with the right password, then try a wrong one. The error message is clear.' },
      { id: 'auth.forgot', role: 'visitor', path: '/forgot-password', title: 'Forgot and reset password', steps: 'Request a reset, open the email link, set a new password, and sign in with it.' },
      { id: 'auth.onboarding', role: 'member', path: '/onboarding', title: 'Onboarding steps', steps: 'Pick a parish, vocation and interests. Finish lands on Home with the welcome showing.' },
      { id: 'auth.onboarding-skip', role: 'member', path: '/onboarding', title: 'Onboarding without a parish', steps: 'Skip choosing a parish. Home still works and offers "Find more parishes".' },
      { id: 'auth.bring-parish', role: 'member', path: '/add-parish', title: 'Pastor applies for a parish', steps: 'From Me, tap "Pastor or parish admin?" and send the form. The page then says it was received, and it appears in Admin → Parishes.' },
      { id: 'auth.signout', role: 'member', path: '/settings', title: 'Sign out', steps: 'Sign out from Settings. Protected pages send you to sign in.' },
      { id: 'auth.suspended', role: 'member', path: '/login', title: 'Suspended account is blocked', steps: 'Suspend a test user in Admin, then sign in as them. They see the suspension notice.' },
      { id: 'auth.guidelines', role: 'member', path: '/', title: 'Community guidelines prompt', steps: 'A new user is asked to accept the community guidelines before posting.' },
    ],
  },
  {
    id: 'home', title: 'Home and feed',
    items: [
      { id: 'home.today', role: 'member', path: '/', title: 'Today band', steps: 'Liturgical day, color and the readings link are correct for today.' },
      { id: 'home.feed', role: 'member', path: '/', title: 'Feed loads and scrolls', steps: 'Posts from followed parishes, groups and orgs load. Scrolling loads more.' },
      { id: 'home.filters', role: 'member', path: '/', title: 'Feed filters', steps: 'Each filter chip shows only that kind of post.' },
      { id: 'home.from-parish', role: 'member', path: '/', title: 'From the parish', steps: 'Parish announcements appear in their own strip above the feed.' },
      { id: 'home.coming-up', role: 'member', path: '/', title: 'Coming up / My events', steps: 'Upcoming events you RSVP\'d to appear, in date order.' },
      { id: 'home.post', role: 'member', path: '/', title: 'Create a post', steps: 'Post text and a photo to your parish. It appears at the top once, with no duplicates.' },
      { id: 'home.post-edit', role: 'member', path: '/', title: 'Edit and delete own post', steps: 'Edit a post (shows "edited"), then delete it.' },
      { id: 'home.like-comment', role: 'member', path: '/', title: 'Like and comment', steps: 'Like and unlike a post and add a comment. The counts update.' },
      { id: 'home.post-page', role: 'member', path: '/', title: 'Open a single post', steps: 'Tap a post\'s time to open /post/:id. Comments thread correctly.' },
      { id: 'home.report', role: 'member', path: '/', title: 'Report a post', steps: 'Report someone else\'s post. It shows up in Admin → Flagged posts.' },
      { id: 'home.guide', role: 'member', path: '/guide', title: 'Guide strip and Guide page', steps: 'The guide strip links work and /guide explains each area.' },
    ],
  },
  {
    id: 'parish', title: 'Parishes (parishioner)',
    items: [
      { id: 'parish.directory', role: 'member', path: '/directory', title: 'Directory search', steps: 'Search by name, city and ZIP. Results are relevant and the map/list loads.' },
      { id: 'parish.page', role: 'member', path: '/directory', title: 'Parish page', steps: 'Mass times, confession times, address, phone and website show correctly.' },
      { id: 'parish.follow', role: 'member', path: '/directory', title: 'Follow / unfollow', steps: 'Follow a parish; its posts reach your feed. Unfollow removes them.' },
      { id: 'parish.home-parish', role: 'member', path: '/settings/profile', title: 'Set home parish', steps: 'Change your home parish. The top card on Home updates.' },
      { id: 'parish.give', role: 'member', path: '/directory', title: 'Give button', steps: 'On a parish with a giving link, Give opens the parish\'s own giving page.' },
      { id: 'parish.bulletin', role: 'member', path: '/directory', title: 'Read the bulletin', steps: 'The Bulletin section lists PDFs, and each one opens.' },
      { id: 'parish.events', role: 'member', path: '/directory', title: 'Events and RSVP', steps: 'Open an event, RSVP, then cancel. Adding it to your calendar works.' },
      { id: 'parish.adoration', role: 'member', path: '/directory', title: 'Adoration sign-up', steps: 'Sign up for an adoration hour (including overnight), then cancel.' },
      { id: 'parish.message', role: 'member', path: '/directory', title: 'Message the parish', steps: 'Send a message to the parish team. It arrives in their Messages tab.' },
      { id: 'parish.not-on-infold', role: 'member', path: '/directory', title: 'Parish not on inFold', steps: 'A parish with no team shows "Invite my parish". Pressing it records an inquiry (shows in Admin → Customers → Demand).' },
      { id: 'parish.welcome', role: 'member', path: '/directory', title: 'Welcome message', steps: 'A new follower sees the parish welcome message once.' },
    ],
  },
  {
    id: 'faith', title: 'Faith tools',
    items: [
      { id: 'faith.hub', role: 'member', path: '/faith', title: 'Faith hub', steps: 'Every tile opens its tool. Today\'s saint and readings are right.' },
      { id: 'faith.prayer', role: 'member', path: '/faith/prayer', title: 'Prayer requests', steps: 'Post a request (including anonymously), pray for another, and see the count rise.' },
      { id: 'faith.journal', role: 'member', path: '/faith/journal', title: 'Prayer journal', steps: 'Write, edit and delete an entry. Entries are private and survive a reload.' },
      { id: 'faith.intentions', role: 'member', path: '/faith/intentions', title: 'Private intentions', steps: 'Add an intention, mark it answered, then delete it.' },
      { id: 'faith.rosary', role: 'member', path: '/faith/rosary', title: 'Rosary tracker', steps: 'Today\'s mysteries are right. Logging a rosary updates the streak.' },
      { id: 'faith.hours', role: 'member', path: '/faith/hours', title: 'Liturgy of the Hours', steps: 'Each hour loads text for today.' },
      { id: 'faith.offering', role: 'member', path: '/faith/morning-offering', title: 'Morning offering', steps: 'The page loads and marking it done works.' },
      { id: 'faith.examination', role: 'member', path: '/faith/examination', title: 'Examination of conscience', steps: 'Choose a vocation and work through the questions. Nothing is saved to the server.' },
      { id: 'faith.confession', role: 'member', path: '/faith/confession-tracker', title: 'Confession tracker', steps: 'Log a confession. "Days since" updates.' },
      { id: 'faith.formation', role: 'member', path: '/faith', title: 'Formation programs', steps: 'Open a program, complete a lesson, and see progress saved.' },
      { id: 'faith.saints', role: 'member', path: '/saints', title: 'Saints', steps: 'Search saints, open one, and favorite it.' },
    ],
  },
  {
    id: 'community', title: 'Groups, organizations and messages',
    items: [
      { id: 'groups.browse', role: 'member', path: '/groups', title: 'Browse and join groups', steps: 'Join an open group. Request to join a private one.' },
      { id: 'groups.create', role: 'member', path: '/groups/new', title: 'Create a group', steps: 'Create a group with a photo. You are its admin.' },
      { id: 'groups.chat', role: 'member', path: '/groups', title: 'Group posts and chat', steps: 'Post in the group and send a chat message. Another member sees both live.' },
      { id: 'groups.settings', role: 'member', path: '/groups', title: 'Group settings', steps: 'Approve a join request, remove a member, and edit the details.' },
      { id: 'orgs.browse', role: 'member', path: '/organizations', title: 'Organizations', steps: 'Browse organizations and join one. My communities lists it.' },
      { id: 'orgs.invite', role: 'member', path: '/organizations', title: 'Join by invite link', steps: 'Open a /join/:code link. You join the organization.' },
      { id: 'dm.send', role: 'member', path: '/messages', title: 'Direct messages', steps: 'Message another user. The unread badge appears for them and clears when read.' },
      { id: 'dm.block', role: 'member', path: '/settings/blocked', title: 'Block a user', steps: 'Block someone. Their posts and messages disappear. Unblock in Settings → Blocked.' },
      { id: 'profile.view', role: 'member', path: '/profile', title: 'Profiles', steps: 'View your own and another\'s profile. Private profiles hide details.' },
      { id: 'profile.edit', role: 'member', path: '/settings/profile', title: 'Edit profile', steps: 'Change your name, photo, bio and visibility.' },
    ],
  },
  {
    id: 'notifications', title: 'Notifications and settings',
    items: [
      { id: 'notif.inbox', role: 'member', path: '/notifications', title: 'Notification inbox', steps: 'Likes, comments, replies and announcements appear. Tapping one opens the right place.' },
      { id: 'notif.prefs', role: 'member', path: '/settings/notifications', title: 'Notification settings', steps: 'Turn a type off. It stops arriving.' },
      { id: 'notif.web-push', role: 'member', path: '/settings/notifications', title: 'Web push', steps: 'Allow browser push and get one for a new announcement.' },
      { id: 'settings.language', role: 'member', path: '/settings', title: 'Language', steps: 'Switch to Spanish and back. The main screens translate.' },
      { id: 'settings.delete', role: 'member', path: '/settings', title: 'Delete account', steps: 'On a throwaway account, delete it. You can\'t sign in afterward.' },
      { id: 'settings.contact', role: 'member', path: '/contact', title: 'Contact form', steps: 'Send a message. It appears in Admin → Customers → Demand.' },
    ],
  },
  {
    id: 'pastor', title: 'Parish team (pastor / staff)',
    items: [
      { id: 'pastor.setup', role: 'pastor', path: '/pastor-setup', title: 'Two-step pastor setup', steps: 'Claim a parish as pastor. The trial starts with no card. The pending-verification page shows.' },
      { id: 'pastor.invite', role: 'pastor', path: '/pastor-setup', title: 'Staff invites the pastor', steps: 'Set up as staff and send the pastor an invite. The /pastor-invite link works.' },
      { id: 'pastor.verify', role: 'admin', path: '/admin', title: 'Approve the pastor', steps: 'Approve them in Admin → Pending pastors. They unlock the dashboard and get an email.' },
      { id: 'pastor.dashboard', role: 'pastor', title: 'Dashboard numbers', steps: 'Followers, reach and engagement numbers look right.' },
      { id: 'pastor.announce', role: 'pastor', title: 'Announcements', steps: 'Post, schedule and edit an announcement. Followers get notified.' },
      { id: 'pastor.events', role: 'pastor', title: 'Events', steps: 'Create, edit and cancel an event, and see the RSVPs.' },
      { id: 'pastor.adoration', role: 'pastor', title: 'Adoration schedule', steps: 'Set up hours (including overnight) and see who signed up.' },
      { id: 'pastor.masstimes', role: 'pastor', title: 'Mass and confession times', steps: 'Edit both. The parish page updates.' },
      { id: 'pastor.bulletin', role: 'pastor', title: 'Upload a bulletin', steps: 'Upload a PDF with "post an announcement" ticked. It is on the parish page and the announcement is in the feed. Delete it.' },
      { id: 'pastor.giving', role: 'pastor', title: 'Giving link', steps: 'Set an https giving link in Settings. A non-https link is rejected.' },
      { id: 'pastor.welcome', role: 'pastor', title: 'Welcome message', steps: 'Set the welcome message for new followers.' },
      { id: 'pastor.parishioners', role: 'pastor', title: 'Parishioners', steps: 'See followers, message one, and ban one (their RSVPs and adoration slots are freed).' },
      { id: 'pastor.messages', role: 'pastor', title: 'Parish inbox', steps: 'Read and reply to a message sent to the parish.' },
      { id: 'pastor.moderators', role: 'pastor', title: 'Appoint a moderator', steps: 'The parish admin adds a moderator in Community. Staff cannot.' },
      { id: 'pastor.prompts', role: 'pastor', title: 'Discussion prompts', steps: 'Create a prompt. It posts to the parish feed.' },
      { id: 'pastor.team', role: 'pastor', title: 'Team members', steps: 'Add staff to the team. They get access and auto-follow the parish.' },
      { id: 'pastor.integrations', role: 'pastor', title: 'Integrations', steps: 'Connect an integration and post. The log shows success or the error.' },
    ],
  },
  {
    id: 'moderation', title: 'Moderation',
    items: [
      { id: 'mod.queue', role: 'moderator', title: 'Parish flag queue', steps: 'A moderator sees flagged posts for their parish only, and can hide or dismiss them.' },
      { id: 'mod.ban', role: 'moderator', path: '/', title: 'Parish ban', steps: 'Ban a user from the parish. They can no longer post there.' },
      { id: 'mod.blocked-terms', role: 'member', path: '/', title: 'Blocked words', steps: 'A post with a blocked term is refused with a clear message.' },
      { id: 'mod.image-check', role: 'member', path: '/', title: 'Image check', steps: 'Upload a normal photo. It posts without a false rejection.' },
      { id: 'mod.admin-flags', role: 'admin', path: '/admin', title: 'Platform flags and reports', steps: 'Dismiss, hide and suspend from Admin → Dashboard.' },
    ],
  },
  {
    id: 'billing', title: 'Billing (Stripe)',
    items: [
      { id: 'bill.trial', role: 'pastor', title: 'Trial without card', steps: 'A new parish trial starts with no card. Billing shows the end date and "No card needed".' },
      { id: 'bill.add-card', role: 'pastor', title: 'Add card (desktop only)', steps: 'On a computer, add a card in Billing. On a phone, the "Add your card from a computer" note shows instead.' },
      { id: 'bill.portal', role: 'pastor', title: 'Manage billing portal', steps: 'Open the Stripe portal. Its "return" button comes back to the Billing tab.' },
      { id: 'bill.cancel', role: 'pastor', title: 'Cancel and resume', steps: 'Cancel in the portal. The "Ends on …" date shows. Resume clears it.' },
      { id: 'bill.trial-end', role: 'admin', path: '/admin', title: 'Trial ending with no card', steps: 'Admin → Trials ending lists it. The day-75/85 reminder emails go out.' },
      { id: 'bill.org', role: 'org', title: 'Organization plan', steps: 'Start an org trial, then add a card from a computer. The tier matches the member count.' },
      { id: 'bill.diocese', role: 'diocese', title: 'Diocese plan', steps: 'Pick parishes and start the plan. The covered parishes show as covered.' },
      { id: 'bill.webhook', role: 'admin', path: '/admin?tab=health', title: 'Webhook delivers', steps: 'After a Stripe change, Health → Last billing event updates within a minute.' },
    ],
  },
  {
    id: 'org', title: 'Organizations (admin)',
    items: [
      { id: 'org.create', role: 'org', path: '/organizations/new', title: 'Create an organization', steps: 'Create one. You are the admin and the dashboard opens.' },
      { id: 'org.events', role: 'org', title: 'Org events', steps: 'Create an event. Members see it and can RSVP.' },
      { id: 'org.announce', role: 'org', title: 'Org announcements', steps: 'Post an announcement. Members are notified.' },
      { id: 'org.members', role: 'org', title: 'Members and invites', steps: 'Create an invite link, have someone join, then remove them.' },
      { id: 'org.chapters', role: 'org', title: 'National chapters', steps: 'A national org approves a chapter request. The chapter shows under it.' },
      { id: 'org.settings', role: 'org', title: 'Org settings', steps: 'Edit the logo, description and hours.' },
    ],
  },
  {
    id: 'diocese', title: 'Dioceses',
    items: [
      { id: 'dio.dashboard', role: 'diocese', title: 'Diocese dashboard', steps: 'The diocese admin sees their parishes and stats.' },
      { id: 'dio.cover', role: 'diocese', title: 'Cover / uncover parishes', steps: 'Add and remove a covered parish. The bill adjusts.' },
      { id: 'dio.assign', role: 'admin', path: '/admin', title: 'Assign a diocese admin', steps: 'Admin → Diocese accounts gives a user diocese access.' },
    ],
  },
  {
    id: 'admin', title: 'Platform admin',
    items: [
      { id: 'admin.roles', role: 'admin', path: '/admin', title: 'Assign org admin / pastor', steps: 'Both role tools find users and assign them.' },
      { id: 'admin.users', role: 'admin', path: '/admin', title: 'User search and suspend', steps: 'Search users, filter by type, suspend (type BAN) and unsuspend.' },
      { id: 'admin.clusters', role: 'admin', path: '/admin', title: 'Parish clusters', steps: 'Create a cluster, add and remove parishes, then delete it.' },
      { id: 'admin.errors', role: 'admin', path: '/admin', title: 'App errors', steps: 'Recent client errors list with path and platform.' },
      { id: 'admin.funnel', role: 'admin', path: '/admin', title: 'Signup funnel', steps: 'The funnel counts move after a test signup.' },
      { id: 'admin.crm', role: 'admin', path: '/admin?tab=customers', title: 'Customers', steps: 'Open a customer, add a note and a follow-up task, and change the stage.' },
      { id: 'admin.qa', role: 'admin', path: '/admin?tab=qa', title: 'This checklist', steps: 'Results save and survive a reload. "Copy failures" copies them.' },
    ],
  },
  {
    id: 'public', title: 'Public pages',
    items: [
      { id: 'public.landing', role: 'visitor', path: '/', title: 'Marketing site', steps: 'The landing page and For Parishes load, and pricing matches the plans.' },
      { id: 'public.legal', role: 'visitor', path: '/terms', title: 'Terms, Privacy, Policy', steps: 'All three load and the links between them work.' },
      { id: 'public.delete-info', role: 'visitor', path: '/delete-account', title: 'Delete-account info', steps: 'The page loads (it is required by the app stores).' },
      { id: 'public.share', role: 'visitor', title: 'Shared links preview', steps: 'Paste a parish or event link into a message. The title and image preview correctly.' },
      { id: 'public.404', role: 'visitor', path: '/this-does-not-exist', title: 'Not found page', steps: 'An unknown URL shows the friendly 404 page.' },
    ],
  },
  {
    id: 'mobile', title: 'Phone apps (iPhone and Android)',
    items: [
      { id: 'mobile.install', role: 'device', title: 'Install and launch', steps: 'Install from TestFlight / Firebase. The splash screen shows, then sign-in.' },
      { id: 'mobile.push', role: 'device', title: 'Push notifications', steps: 'Allow push and get one for a new message. Tapping it opens the message.' },
      { id: 'mobile.deeplink', role: 'device', title: 'Links open in the app', steps: 'Tap an inFold link in email or text. It opens the right screen in the app.' },
      { id: 'mobile.camera', role: 'device', title: 'Camera and photos', steps: 'Attach a photo from the camera and from the library.' },
      { id: 'mobile.safe-area', role: 'device', title: 'Notch and home bar', steps: 'Nothing is hidden under the notch, the status bar or the home indicator.' },
      { id: 'mobile.keyboard', role: 'device', title: 'Keyboard', steps: 'The keyboard doesn\'t cover the text box in posts, comments or messages.' },
      { id: 'mobile.back', role: 'device', title: 'Back navigation', steps: 'Android back button and iPhone swipe-back go to the previous screen and never exit unexpectedly.' },
      { id: 'mobile.no-purchase', role: 'device', title: 'No card entry in the app', steps: 'Billing never asks for a card in the app. It points to a computer.' },
      { id: 'mobile.offline', role: 'device', title: 'Offline / bad signal', steps: 'In airplane mode, cached pages show and a clear offline message appears.' },
      { id: 'mobile.resume', role: 'device', title: 'Resume after background', steps: 'Leave the app for an hour and come back. You are still signed in and the feed refreshes.' },
      { id: 'mobile.files', role: 'device', title: 'Open a PDF', steps: 'Opening a bulletin PDF works, and back returns to the app.' },
    ],
  },
  {
    id: 'a11y', title: 'Accessibility and quality',
    items: [
      { id: 'a11y.text-size', role: 'member', title: 'Large text', steps: 'With the biggest system text size, nothing overlaps or gets cut off.' },
      { id: 'a11y.screen-reader', role: 'member', title: 'Screen reader', steps: 'With VoiceOver/TalkBack, buttons announce sensible names on Home and a parish page.' },
      { id: 'a11y.keyboard', role: 'member', title: 'Keyboard only (web)', steps: 'Tab through Home and a dialog. Focus is visible and never trapped.' },
      { id: 'a11y.narrow', role: 'member', title: 'Narrow phone width', steps: 'At 320px wide no page scrolls sideways.' },
      { id: 'a11y.speed', role: 'member', path: '/', title: 'Speed', steps: 'Home loads in under 3 seconds on 4G.' },
    ],
  },
]

export const QA_ITEMS = QA_SECTIONS.flatMap(s => s.items.map(i => ({ ...i, section: s.id, sectionTitle: s.title })))
