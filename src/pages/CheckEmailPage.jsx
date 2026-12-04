import { useState, useEffect } from 'react'
import { useLocation, Link } from 'react-router-dom'
import { EnvelopeIcon, ArrowLeftIcon } from '@heroicons/react/24/outline'
import { useAuth } from '../hooks/useAuth.jsx'
import { LogoMark } from '../components/shared/Logo'
import { useTranslation } from 'react-i18next'

export default function CheckEmailPage() {
  const { t } = useTranslation()
  useEffect(() => { document.title = 'Check your email | inFold' }, [])

  const { state } = useLocation()
  const { resendVerification } = useAuth()
  const email = state?.email || 'your email'

  const [resent,    setResent]    = useState(false)
  const [resending, setResending] = useState(false)
  const [error, setError] = useState('')

  async function handleResend() {
    setResending(true)
    setError('')
    const { error: failed } = await resendVerification(state?.email)
    setResending(false)
    if (failed) { setError(failed); return }
    setResent(true)
    setTimeout(() => setResent(false), 5000)
  }

  return (
    <div className="min-h-screen bg-cream flex flex-col items-center justify-center px-4 py-12">

      {/* Logo */}
      <LogoMark className="w-14 h-14 rounded-2xl shadow-md mb-8" />

      <div className="w-full max-w-[420px] bg-white rounded-2xl shadow-md p-8 text-center">

        {/* Icon */}
        <div className="w-16 h-16 bg-gold/10 rounded-2xl flex items-center justify-center mx-auto mb-5">
          <EnvelopeIcon className="w-8 h-8 text-gold" />
        </div>

        <h1 className="text-xl font-bold text-navy mb-2">{t('auth:ce.check_your_inbox', 'Check your inbox')}</h1>
        <p className="text-gray-500 text-sm leading-relaxed mb-1">
          {t('auth:ce.we_sent_a_verification_link_to', 'We sent a verification link to')}
        </p>
        <p className="font-semibold text-navy text-sm mb-6 break-all">{email}</p>

        <p className="text-gray-500 text-xs leading-relaxed mb-3">
          {t('auth:ce.click_the_link_in_the_email', "Click the link in the email to verify your account and complete signup. Check your spam folder if you don't see it.")}
        </p>

        <p className="text-gray-500 text-xs leading-relaxed mb-8">{t('auth:ce.have_account')}</p>

        {/* Resend */}
        {error && <p role="alert" className="text-sm text-red-600 mb-3">{error}</p>}
        <button
          onClick={handleResend}
          disabled={resending || resent || !state?.email}
          className="w-full py-3 border border-gray-200 rounded-xl text-sm font-semibold text-navy hover:bg-lightbg transition-colors disabled:opacity-50 mb-3"
        >
          {resent ? t('auth:ce.email_resent', '✓ Email resent') : resending ? t('auth:ce.sending', 'Sending…') : t('auth:ce.resend_verification_email', 'Resend verification email')}
        </button>

        <Link
          to="/login"
          className="flex items-center justify-center gap-1.5 text-sm text-gray-500 hover:text-navy transition-colors"
        >
          <ArrowLeftIcon className="w-3.5 h-3.5" />
          {t('auth:ce.back_to_sign_in', 'Back to sign in')}
        </Link>
      </div>
    </div>
  )
}
