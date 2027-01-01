# Store listing — copy & paste

Everything below is ready to paste into **App Store Connect** and **Google
Play Console**. Images are in `store-assets/`. The App Review demo account's
password is **not** in this repo — it's in
`Documents\Communio-App-Keys\KEEP-SAFE.txt` on the PC this was set up on.

---

## Shared details

| Field | Value |
|---|---|
| App name (App Store, max 30) | `inFold: Catholic Community` |
| App name (Google Play, max 30) | `inFold: Catholic Community` |
| Bundle ID / package | `app.getinfold` |
| Version | `1.0.0` |
| Primary category | **Lifestyle** |
| Secondary category (Apple) | **Social Networking** |
| Price | Free (no in-app purchases) |
| Privacy Policy URL | `https://app.getinfold.app/privacy` |
| Terms of Use URL | `https://app.getinfold.app/terms` |
| Support URL | `https://getinfold.app/contact` |
| Marketing URL | `https://getinfold.app` |
| Support email | `info@getinfold.app` |
| Copyright (Apple) | `2026 inFold` |

## Subtitle (Apple, max 30)
```
Parish, prayer & Mass readings
```

## Short description (Google Play, max 80)
```
Your parish, daily Mass readings, prayer and Catholic community in one place.
```

## Promotional text (Apple, max 170 — can be changed without review)
```
The digital parish hall: follow your parish, pray the Liturgy of the Hours, read today's Mass readings, and stay connected with Catholics near you. Free, no ads.
```

## Keywords (Apple, max 100 characters, comma-separated)
```
catholic,parish,mass readings,rosary,liturgy of the hours,confession,saints,prayer,church,faith
```

## Description (both stores)
```
inFold is the digital parish hall — a free, ad-free home for Catholic life, built to connect you with your parish, your faith and each other.

YOUR PARISH, CLOSER
• Find Catholic parishes on a map, with parish details and contact info (Massachusetts to start, more states coming)
• Follow your parish for announcements, events and RSVPs
• Join parish groups and ministries — young adults, men's and women's groups, Bible studies and more — with group posts and chat
• Message other parishioners directly

DAILY PRAYER
• Today's Mass readings, in the Ordinary Form or the Traditional (1962) calendar
• The Liturgy of the Hours: Morning, Evening and Night Prayer
• A guided Rosary with the mysteries of the day and a daily streak
• The Morning Offering and formation programs
• Lives of the saints, with today's feast

PREPARE FOR CONFESSION
• A guided Examination of Conscience
• A private Confession tracker: your dates stay on your phone and are never sent to us

PRAY FOR ONE ANOTHER
• Share prayer intentions with your parish and know when others pray for you
• Keep a private prayer journal and personal intentions

BUILT DIFFERENTLY
• No advertising, ever
• Strictly chronological feeds — no algorithm deciding what you see
• Report any post and block any user at any time
• English and Spanish

For parishes and Catholic organizations: inFold gives pastors and staff tools to share announcements, organize groups and grow their community. Learn more at getinfold.app.
```

## What's new (version 1.0.0)
```
Welcome to inFold on iPhone and Android! Push notifications for parish announcements, messages and prayer responses, plus everything from the web app.
```

---

## Screenshots (`store-assets/screenshots/`)

| Store slot | Folder | Size |
|---|---|---|
| App Store — iPhone 6.9" | `iphone-6.9/` | 1320 × 2868 |
| App Store — iPhone 6.3" | `iphone-6.3/` | 1206 × 2622 |
| App Store — iPad 13" | `ipad-13/` | 2064 × 2752 |
| Google Play — Phone | `android-phone/` | 1080 × 2400 |

Upload in numeric order: home feed, group, readings, parish directory,
saints, rosary, examination of conscience, Liturgy of the Hours (regenerated
2026-12-10 with the demo account in inFold Sample Parish). Regenerate any time with
`node --env-file=.env.local scripts/store-screenshots.mjs` (see the script
header; it signs in as the demo account without needing its password).

Google Play graphics: `store-assets/play-icon-512.png` (app icon) and
`store-assets/play-feature-graphic-1024x500.png` (feature graphic).

---

## App Review information (Apple) / App access (Google)

- **Sign-in required:** yes
- **Demo account:** `appreview@getinfold.app`. Created by `scripts/seed-review-account.mjs` with no password: set one with "Forgot password" on the login screen (mail reaches the getinfold.app catch-all), then enter it in App Store Connect / Play Console.
- **Notes for the reviewer** (paste):
```
inFold is a free Catholic community app. Sign in with the demo account above (email and password on the sign-in screen). Its home parish is "inFold Sample Parish", a sample parish we set up so you can see what a parish looks like: its posts are on the Home feed, tapping the parish name opens the parish page (welcome message, Mass and confession times), and its upcoming "Parish Potluck Supper" event has an RSVP and a sign-up sheet for dishes, drinks, setup and cleanup. A few sample parishioners and a sample pastor (all part of the sample parish) have posted, commented and RSVP'd, and there is a Bible study, a youth night and a First Friday adoration schedule to sign up for (Events tab on the parish page). The account also runs the "Daily Rosary Circle" group and has a few posts, including a prayer request. The Parish Directory lists Massachusetts parishes for now (public information), with more states coming. "Near me" only finds parishes within 50 miles, so to see it in action search a Massachusetts city such as Worcester or Boston.

Sign in with Apple and Google (guideline 4.8): the sign-in and sign-up screens offer "Continue with Apple" and "Continue with Google". On iPhone both use the system sign-in sheets, and Google is only shown when Sign in with Apple is also shown. Sign in with Apple asks only for name and email, works with Hide My Email, and asks for nothing more than the usual onboarding every member sees (choosing a parish, which can be skipped). You can try either with your own Apple ID or Google account: it creates a new, empty account. Deleting an account made with Sign in with Apple also revokes the app's Apple sign-in for that Apple ID (guideline 5.1.1(v)).

Give button (guidelines 3.1.1 and 3.2.2): a parish that has added an online-giving link shows a Give button on its parish page. It opens that parish's own giving website in an in-app Safari view (SFSafariViewController). inFold does not take, process or receive any money, and gets no share of it: donations go straight from the person to their parish (a nonprofit) through the parish's own giving provider.

User-generated content (guideline 1.2): everything members write can be reported — posts ("…" menu > Report post), comments, group chat messages and prayer requests (flag icon), direct messages (conversation menu > Report conversation), and profiles and groups (flag on their page). Reports go to our moderation queue, admins are notified immediately, and we act within 24 hours (remove content, suspend users). Reports on a parish's posts also go to that parish's own moderators (pastor, staff and appointed parishioners), who can hide a post at once, and can mute someone (they can no longer post or comment in the parish) or block them from the parish. Members must accept community guidelines before their first parish post, and community posts are limited to 3 a day. Members can block anyone from their profile, a post's menu, or a conversation; blocked users' content is hidden and they cannot message the blocker (Settings > Blocked users to unblock). Users must agree to the Terms (zero tolerance for objectionable content and abusive users) to sign up. Content Policy: https://app.getinfold.app/policy

Payments: the iOS app sells nothing and shows no prices. Every member feature is free. Parishes, dioceses and Catholic organizations can subscribe to administrative tools (a B2B service sold directly to the organization, guideline 3.1.3(c)), but that can't be started, changed or linked to from the iOS app: those screens only say plans can't be started in the iOS app. A parish that already subscribes can use its dashboard in the app (guideline 3.1.3(b)).

Account deletion: Settings > Delete my account (content is hidden immediately; the account is permanently erased after 90 days). Details: https://app.getinfold.app/delete-account

Location is used only when the user taps "Near me" in the parish directory, to show nearby parishes.

The Confession Tracker keeps its dates only on the device (they are never sent to our servers), and its reminder is a local notification the phone schedules itself.
```

---

## Apple — App Privacy ("nutrition label")

Answer **"Yes, we collect data"**, then for each type below choose:
*Linked to the user: Yes* · *Used for tracking: No* · *Purpose: App Functionality*

| Category | Data type |
|---|---|
| Contact Info | Name, Email Address |
| User Content | Photos or Videos, Emails or Text Messages (direct messages), Other User Content (posts, comments, prayer requests) |
| Identifiers | User ID, Device ID (push notification token) |
| Usage Data | Product Interaction (which parish announcements were seen and which notifications were opened; parishes see totals only) |
| Diagnostics | Crash Data (error message, page and browser type when the app crashes; deleted after 30 days) |
| Location | Coarse Location — **not linked**, App Functionality (only sent to find nearby parishes, not stored; the iOS app asks for approximate location only — `NSLocationDefaultAccuracyReduced`) |

Not collected: health, financial info, contacts, browsing/search history,
purchases, advertising data.

## Apple — Age rating
New questionnaire answers: no violence, sexual content, profanity, drugs,
gambling or horror. **User-generated content: Yes. Messaging and chat: Yes.**
Expected rating: **13+**.

## Apple — Export compliance
Uses only standard encryption (HTTPS). Already declared in the app
(`ITSAppUsesNonExemptEncryption = NO`), so no questions at upload.

---

## Google Play — Data safety

- Collects data: **Yes**. Shares data with third parties: **No**.
- Encrypted in transit: **Yes**.
- Users can request deletion: **Yes** — in-app (Settings → Delete my account);
  web link: `https://app.getinfold.app/delete-account`.

| Data type | Collected | Optional? | Purpose |
|---|---|---|---|
| Name | Yes | Required | App functionality, Account management |
| Email address | Yes | Required | App functionality, Account management |
| User IDs | Yes | Required | App functionality, Account management |
| Approximate location | Yes (not stored) | Optional | App functionality |
| Precise location | Yes (not stored; Android requests it for "Near me") | Optional | App functionality |
| Photos | Yes | Optional | App functionality |
| Messages (in-app) | Yes | Optional | App functionality |
| Other user-generated content | Yes | Optional | App functionality |
| Device or other IDs (push token) | Yes | Optional | App functionality |
| App interactions (announcements seen, notifications opened) | Yes | Required | App functionality, Analytics (parish totals only) |
| Crash logs | Yes | Required | App functionality |

## Google Play — Content rating (IARC questionnaire)
Category: **Social / Communication**. Violence, sexuality, language,
controlled substances, gambling: **No**. Users can interact/communicate:
**Yes**. Shares user location with other users: **No**. Allows purchases:
**No**. Expected: **Teen / PEGI 12**.

## Google Play — Target audience
Ages **13 and over** (13–15, 16–17, 18+). The app is not designed for
children. Not a news app. No ads (answer **"No, my app does not contain ads"**).
