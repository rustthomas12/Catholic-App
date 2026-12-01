import { useEffect } from 'react'
import { ArrowLeftIcon } from '@heroicons/react/24/outline'
import useGoBack from '../hooks/useGoBack'

function Section({ title, children }) {
  return (
    <section className="mb-6">
      <h2 className="text-lg font-bold text-navy mb-2">{title}</h2>
      <div className="text-gray-600 text-sm leading-relaxed space-y-2">{children}</div>
    </section>
  )
}

export default function TermsPage() {
  useEffect(() => { document.title = 'Terms of Service | inFold' }, [])
  const goBack = useGoBack()

  return (
    <div className="min-h-screen bg-cream">
      <div className="max-w-2xl mx-auto px-4 py-8 pb-16">
        <button onClick={goBack}
          className="flex items-center gap-1 text-navy text-sm font-medium mb-6 min-h-[44px]">
          <ArrowLeftIcon className="w-4 h-4" /> Back
        </button>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 md:p-8">
          <h1 className="text-2xl font-bold text-navy mb-1">Terms of Service</h1>
          <p className="text-xs text-gray-500 mb-6">Last updated: November 21, 2026</p>

          <Section title="1. Acceptance of Terms">
            <p>By creating an account, you agree to these Terms of Service. If you do not agree, please do not use inFold.</p>
          </Section>

          <Section title="2. Description of Service">
            <p>inFold is a social platform for Catholic communities. We connect Catholics with their parish, groups, and daily faith life. Our mission is to be the digital parish hall — a warm, safe, faith-filled space between Sundays.</p>
          </Section>

          <Section title="3. Your Account">
            <p>You are responsible for maintaining the security of your account and password. You must be 13 years of age or older to use this service. Only one account per person is permitted. Keep your password confidential and notify us immediately of any unauthorized use.</p>
          </Section>

          <Section title="4. Acceptable Use">
            <p>By using inFold, you agree NOT to:</p>
            <ul className="list-disc pl-5 space-y-1 mt-2">
              <li>Post content that contradicts defined Catholic teaching</li>
              <li>Engage in personal attacks or harassment of any kind</li>
              <li>Post political campaign or election content</li>
              <li>Spam or promote commercial services without permission</li>
              <li>Share adult content of any kind</li>
              <li>Impersonate other people, priests, or clergy</li>
              <li>Use the service to harm others</li>
            </ul>
            <p className="mt-3 font-medium text-navy">We have zero tolerance for objectionable content or abusive users. Content that breaks these rules is removed, and accounts that post it or abuse others are suspended or terminated.</p>
          </Section>

          <Section title="4a. Reporting and Blocking">
            <p>You can report any post, comment, message, prayer request, group or profile from its menu or flag button, and you can block any member from their profile, their posts or your conversation with them. Blocked members can't message you and you won't see their content. Our team reviews reports within 24 hours and removes content that violates these terms. See our <a href="/policy" className="text-navy underline">Content Policy</a>.</p>
          </Section>

          <Section title="5. Content You Post">
            <p>You own your content. By posting, you grant us a non-exclusive license to display it on the platform. We may remove content that violates these terms. We do not claim ownership of your posts, photos, or other materials you submit.</p>
          </Section>

          <Section title="6. Parish and Organization Subscriptions">
            <p>inFold is free for individual members, and every member feature is included at no cost. Parishes, dioceses and Catholic organizations may subscribe to administrative tools. Those subscriptions are purchased by the parish, diocese or organization on our website, billed monthly or annually via Stripe, and can be cancelled at any time; access continues until the end of the current billing period. We do not offer refunds for partial periods. We may change pricing with 30 days notice.</p>
            <p className="mt-2"><strong>Free trial.</strong> Parish and organization plans start with a 90-day free trial, and no card is needed to begin. Cards are added on our website from a computer. If a card is on file when the trial ends, the plan continues automatically on monthly autopay at the price shown when you signed up. If no card is on file, the plan pauses: your parish page and everything your parishioners posted stay, but announcements, events and notifications from the dashboard stop until a card is added. Adding a card resumes the plan, and billing starts that day. We will email reminders before the trial ends.</p>
            <p className="mt-2"><strong>Diocese plans.</strong> A diocese may cover the parishes it chooses for a flat price per parish per month, billed to the diocese on card autopay. Adding or removing a parish adjusts the bill, prorated. When a parish that already pays for its own plan becomes covered, its own subscription ends at the end of the period it has already paid for, so it is not charged twice. If the diocese plan ends, covered parishes keep their pages and content and may start their own plan.</p>
          </Section>

          <Section title="7. Termination">
            <p>We may suspend or terminate accounts that violate these terms. You may delete your account at any time in the Settings page. Upon account deletion, your content is soft-deleted and fully removed after 90 days.</p>
          </Section>

          <Section title="8. Disclaimers">
            <p>inFold is provided "as is" without warranties of any kind. We are not responsible for user-generated content. inFold is not a replacement for pastoral guidance, the sacraments, or your relationship with your parish priest.</p>
          </Section>

          <Section title="9. Limitation of Liability">
            <p>To the maximum extent permitted by law, inFold and its founders shall not be liable for any indirect, incidental, special, or consequential damages arising from your use of the service. Our total liability for any claim shall not exceed the amount you paid us in the past 12 months.</p>
          </Section>

          <Section title="10. Changes to Terms">
            <p>We will notify users of material changes to these terms by email and in-app notification. Continued use of inFold after changes constitutes acceptance of the updated terms.</p>
          </Section>

          <Section title="11. Contact">
            <p>Questions about these terms? Contact us at <span className="text-navy font-medium">info@getinfold.app</span></p>
            <p className="mt-1 text-gray-500">inFold · Massachusetts</p>
          </Section>
        </div>
      </div>
    </div>
  )
}
