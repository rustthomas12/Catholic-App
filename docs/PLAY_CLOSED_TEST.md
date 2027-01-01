# Google Play closed test (required before the first public release)

New personal Play developer accounts (created after November 2023) must run a
**closed test with at least 12 testers who stay opted in for 14 days in a
row** before Google allows a production release. Start this as early as
possible: it's the longest wait in the whole launch.

## 1. Set up the test in Play Console

1. **Create the app** (if not done): name `inFold: Catholic Community`,
   default language English (US), App, Free.
2. **App content** (left menu, Policy > App content). Answers are in
   `docs/STORE_LISTING.md`:
   - Privacy policy: `https://app.getinfold.app/privacy`
   - Ads: no ads
   - App access: sign-in required, give the demo account and its password
   - Content rating questionnaire, Target audience (13+), Data safety
   - News app: no. Government app: no. Financial features: none. Health: none.
3. **Testing > Closed testing > Create track** (or use the default
   "Closed testing - Alpha" track).
   - Countries: United States.
   - Testers: create an email list (or use a Google Group) with the testers'
     **Google account emails** (the ones they use for the Play Store).
4. **Create a release** on that track and upload the newest signed `.aab`:
   GitHub > Actions > the latest "Mobile" run with release builds >
   artifact `infold-android-release-aab`. Play keeps the app's signing key
   (Play App Signing); the `.aab` is signed with our upload key.
5. Send the release for review. Closed-test reviews usually take a few
   days. Once approved, Play shows the **opt-in link** under the track's
   Testers tab. Send that link with the message below.
6. After **14 days with 12+ testers opted in**, Play Console's Dashboard
   offers "Apply for production". It asks a few questions about the test
   (how you recruited testers, what feedback you got, what changed).

## 2. After Play App Signing is on

Play Console > Test and release > App integrity > App signing: copy the
**SHA-256 certificate fingerprint of the app signing key** and add it to
`public/.well-known/assetlinks.json` (keep the upload key's fingerprint
too). Without it, links to app.getinfold.app won't open in the app for
people who installed it from Play.

## 3. Invite message (copy, fill in the link, send)

> Hi! I'm getting ready to launch **inFold**, a free Catholic app for
> following your parish, daily Mass readings, prayer and community, on
> Google Play. Before Google lets it go public, it needs a small group of
> testers for two weeks, and I'd be grateful if you'd be one.
>
> All it takes (you'll need an Android phone):
> 1. Reply with the Gmail address you use for the Play Store, so I can add you.
> 2. Once I confirm, open this link on your phone and tap **Become a tester**:
>    [OPT-IN LINK]
> 3. Install inFold from the Play Store page it takes you to, sign up and
>    look around. Follow a parish, try the readings or the Rosary.
> 4. Keep the app installed and **stay in the test for at least 14 days**.
>    That's the part Google counts.
>
> If anything breaks or confuses you, just reply and tell me. Thank you, and
> God bless!

Spanish:

> ¡Hola! Estoy por lanzar **inFold**, una app católica gratuita para seguir
> a tu parroquia, las lecturas de la Misa, la oración y la comunidad, en
> Google Play. Antes de publicarla, Google pide un pequeño grupo de
> probadores durante dos semanas, y te agradecería mucho si fueras uno.
>
> Solo necesitas un teléfono Android:
> 1. Respóndeme con el correo de Gmail que usas en Play Store para agregarte.
> 2. Cuando te confirme, abre este enlace en tu teléfono y toca
>    **Convertirse en probador**: [ENLACE]
> 3. Instala inFold desde la página de Play Store que se abre, regístrate y
>    explora. Sigue una parroquia, prueba las lecturas o el Rosario.
> 4. Mantén la app instalada y **quédate en la prueba al menos 14 días**.
>    Eso es lo que cuenta Google.
>
> Si algo falla o no se entiende, respóndeme y cuéntame. ¡Gracias y que
> Dios te bendiga!

## Tracking

Keep a simple list (name, Gmail, date opted in). Ask a few extra people
(15 to 18) so the count never drops below 12 if someone leaves early.
