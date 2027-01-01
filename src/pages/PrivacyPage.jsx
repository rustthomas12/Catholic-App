import { useEffect } from 'react'
import { ArrowLeftIcon, ShieldCheckIcon } from '@heroicons/react/24/outline'
import useGoBack from '../hooks/useGoBack'

function Section({ title, children }) {
  return (
    <section className="mb-6">
      <h2 className="text-lg font-bold text-navy mb-2">{title}</h2>
      <div className="text-gray-600 text-sm leading-relaxed space-y-2">{children}</div>
    </section>
  )
}

export default function PrivacyPage() {
  useEffect(() => { document.title = 'Privacy Policy | inFold' }, [])
  const goBack = useGoBack()

  return (
    <div className="min-h-screen bg-cream">
      <div className="max-w-2xl mx-auto px-4 py-8 pb-16">
        <button onClick={goBack}
          className="flex items-center gap-1 text-navy text-sm font-medium mb-6 min-h-[44px]">
          <ArrowLeftIcon className="w-4 h-4" /> Back
        </button>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 md:p-8">
          <h1 className="text-2xl font-bold text-navy mb-1">Privacy Policy</h1>
          <p className="text-xs text-gray-500 mb-6">Last updated: December 31, 2026</p>

          <Section title="1. Who We Are">
            <p>inFold is built by Thomas Rust in Massachusetts. We are a solo-founded Catholic social network. Our mission is to serve the Catholic community — not to profit from your data.</p>
          </Section>

          <Section title="2. Information We Collect">
            <p>We collect only what we need to provide the service:</p>
            <ul className="list-disc pl-5 space-y-1 mt-2">
              <li><strong>Account information:</strong> your name, email address, parish selection, and vocation state that you provide at signup</li>
              <li><strong>Content you create:</strong> posts, comments, photos, prayer requests and messages you share</li>
              <li><strong>Error reports:</strong> if the app crashes, it sends us the error message, the page you were on and your browser type, linked to your account so we can fix the problem. Error reports stay in our own database and are deleted after 30 days.</li>
              <li><strong>What you've seen and opened:</strong> when a parish announcement or featured post has been on your screen, or you open a notification, we record it. This keeps us from showing you the same post again and lets your parish see totals (for example, "142 people saw this announcement"). Parishes and dioceses only ever see totals, never who saw or opened what.</li>
              <li><strong>Time zone:</strong> your device's time zone, so notifications that arrive overnight wait until 8am</li>
              <li><strong>Device information:</strong> browser type, and in the iPhone and Android apps a push notification token so we can send the notifications you turn on</li>
            </ul>
          </Section>

          <Section title="3. Information We Do NOT Collect">
            <ul className="list-disc pl-5 space-y-1">
              <li>We do not collect your location (except voluntarily for parish search)</li>
              <li>We do not track you across other websites</li>
              <li>We do not collect payment information — Stripe handles all payment processing and we never see your card details</li>
              <li>We do not build advertising profiles</li>
            </ul>
          </Section>

          <Section title="4. How We Use Your Information">
            <ul className="list-disc pl-5 space-y-1">
              <li>To provide and improve the inFold service</li>
              <li>To send you notifications you have opted into, holding them overnight (9pm–8am your time) and limiting how many parish notifications arrive each day</li>
              <li>To give parishes and dioceses total counts of how many people their announcements reached</li>
              <li>To show you relevant parish and group content</li>
              <li>To send transactional emails (welcome, password reset)</li>
            </ul>
            <p className="mt-2 font-medium text-navy">We never sell your data. We never use your data for advertising.</p>
          </Section>

          <Section title="5. The Confession Tracker: Maximum Privacy">
            <div className="bg-navy/5 border border-navy/20 rounded-xl p-4">
              <div className="flex items-start gap-3">
                <ShieldCheckIcon className="w-5 h-5 text-navy flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-navy mb-1">This section is critically important.</p>
                  <p>The dates you record in the Confession Tracker are kept <strong>only on your own device</strong>: in the app's storage on your phone, or in your browser if you use inFold on the web. They are <strong>never sent to inFold</strong>, so no one at inFold, no parish and no other member can see them.</p>
                  <p className="mt-2">Confession reminders are scheduled by your phone itself, so they need nothing from us either. Because we never have the dates, we can't restore them: they don't move to a new device, and deleting the app (or clearing your browser's data) deletes them. Your device's own backups may include them, as they would any app data.</p>
                  <p className="mt-2">We designed it this way because we believe the privacy of your spiritual life is sacred.</p>
                </div>
              </div>
            </div>
          </Section>

          <Section title="6. Data Storage">
            <p className="mb-2">If you sign in with Apple or Google, they share your name and email address with us (Google also shares your profile picture) so we can create your account. With Apple you can hide your email.</p>
            <p>Your data is stored on Supabase (supabase.com) on servers located in the United States. All data is encrypted in transit (HTTPS) and at rest.</p>
            <p className="mt-2 mb-1">We use these service providers to run inFold. Each gets only what it needs for its job and may not use it for anything else:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Supabase:</strong> our database, sign-in and photo storage</li>
              <li><strong>Vercel:</strong> hosts the app and the website</li>
              <li><strong>Google Cloud Vision:</strong> checks uploaded photos for explicit or violent images before they are shown</li>
              <li><strong>Google Firebase Cloud Messaging and Apple Push Notification service:</strong> deliver push notifications</li>
              <li><strong>Resend:</strong> sends account emails such as password resets</li>
              <li><strong>Stripe:</strong> processes payments for parish and organization plans</li>
              <li><strong>OpenStreetMap:</strong> shows maps and turns a city or ZIP code you type into a map location</li>
            </ul>
          </Section>

          <Section title="7. Your Rights">
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Access:</strong> you can view all your data in your profile</li>
              <li><strong>Correction:</strong> edit your profile at any time</li>
              <li><strong>Deletion:</strong> delete your account in Settings — content is soft-deleted immediately and fully removed after 90 days</li>
              <li><strong>Export:</strong> contact us to request a data export</li>
            </ul>
          </Section>

          <Section title="8. Cookies">
            <p>We use session cookies only — to keep you signed in. We use no third-party advertising cookies and no tracking cookies.</p>
          </Section>

          <Section title="9. Children">
            <p>inFold is not intended for children under 13. We do not knowingly collect data from children. If you believe a child under 13 has created an account, contact us and we will delete it.</p>
          </Section>

          <Section title="10. Changes">
            <p>We will notify you of material changes to this policy by email and in-app notification.</p>
          </Section>

          <Section title="11. Contact">
            <p>Questions about your privacy? Contact us at <span className="text-navy font-medium">info@getinfold.app</span></p>
            <p className="text-gray-500 mt-1">inFold · Massachusetts</p>
          </Section>
        </div>
      </div>
    </div>
  )
}
