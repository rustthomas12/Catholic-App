import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CheckCircleIcon } from '@heroicons/react/24/outline'
import TopBar from '../components/shared/TopBar'
import LoadingSpinner from '../components/shared/LoadingSpinner'
import ParishRequestForm from '../components/parish/ParishRequestForm'
import { useAdminAccess } from '../hooks/useAdminAccess'
import { useParishApplication } from '../hooks/useParishApplication'

// /add-parish: a pastor or parish staff member applies for their parish, and
// afterwards sees where it stands. No prices here: this is in the store apps.
export default function AddParishPage() {
  const { t, i18n } = useTranslation('common')
  const title = t('bring.title', 'Bring your parish to inFold')
  useEffect(() => { document.title = `${title} | inFold` }, [title])
  const { parishAdminRecords } = useAdminAccess()
  const { application, reload } = useParishApplication()
  const [another, setAnother] = useState(false)
  const mine = parishAdminRecords[0]

  const steps = [
    t('bring.step1', 'Tell us about your parish below.'),
    t('bring.step2', 'We email you within 1–2 business days.'),
    t('bring.step3', 'Your parish dashboard opens: Mass times, announcements, events and more.'),
  ]

  return (
    <div className="min-h-screen bg-cream md:pl-60">
      <div className="max-w-xl mx-auto pb-24">
        <TopBar title={title} back="/profile" />
        <div className="px-4 pt-4 space-y-4">
          {mine && (
            <Link to={`/parish-admin/${mine.parish_id}`} className="block bg-navy text-white rounded-xl px-4 py-3 text-sm font-semibold">
              {t('bring.you_run', 'You already manage {{name}}. Open its dashboard →', { name: mine.parishes?.name || t('nav.my_parish') })}
            </Link>
          )}
          {application === undefined ? <LoadingSpinner /> : application && !another ? (
            <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5" role="status">
              <div className="flex items-start gap-3">
                <CheckCircleIcon className="w-7 h-7 text-green-700 flex-shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <h2 className="font-bold text-navy">
                    {application.created_parish_id ? t('bring.ready', '{{name}} is on inFold', { name: application.parish_name }) : t('bring.received', 'We have your application')}
                  </h2>
                  <p className="text-sm text-gray-600">
                    {[application.parish_name, application.city, application.state].filter(Boolean).join(', ')}
                    {' · '}{new Date(application.created_at).toLocaleDateString(i18n.language, { month: 'long', day: 'numeric' })}
                  </p>
                  <p className="text-sm text-gray-700 mt-3">
                    {application.created_parish_id
                      ? t('bring.ready_body', 'The link to your dashboard comes by email to {{email}}. Check your spam folder too.', { email: application.contact_email })
                      : t('bring.received_body', "We'll email {{email}} within 1–2 business days to set it up with you. Check your spam folder too.", { email: application.contact_email })}
                  </p>
                  <p className="text-sm text-gray-600 mt-2">
                    {t('bring.help', 'Questions?')}{' '}
                    <a href="mailto:info@getinfold.app" className="text-navy font-semibold underline">info@getinfold.app</a>
                  </p>
                </div>
              </div>
              {application.created_parish_id && (
                <Link to={`/parish/${application.created_parish_id}`} className="mt-4 flex items-center justify-center min-h-[44px] rounded-xl bg-navy text-white text-sm font-bold">
                  {t('bring.open', 'Open the parish page')}
                </Link>
              )}
              <button type="button" onClick={() => setAnother(true)} className="mt-2 w-full min-h-[44px] text-sm text-navy font-semibold underline underline-offset-2">
                {t('bring.another', 'Apply for another parish')}
              </button>
            </section>
          ) : (
            <>
              <ol className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-2.5">
                {steps.map((s, i) => (
                  <li key={i} className="flex items-start gap-3 text-sm text-navy">
                    <span className="w-6 h-6 rounded-full bg-gold text-navy text-xs font-bold flex items-center justify-center flex-shrink-0" aria-hidden="true">{i + 1}</span>
                    <span className="pt-0.5">{s}</span>
                  </li>
                ))}
              </ol>
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-2">
                <ParishRequestForm staff onSent={() => { setAnother(false); reload() }} onClose={application ? () => setAnother(false) : null} />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
