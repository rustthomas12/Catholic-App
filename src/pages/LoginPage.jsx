import { tx } from '../utils/tx'
import { useState, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { EnvelopeIcon, LockClosedIcon, EyeIcon, EyeSlashIcon, ExclamationCircleIcon } from '@heroicons/react/24/outline'
import { useAuth } from '../hooks/useAuth.jsx'
import { useTranslation } from '../utils/i18n'
import OAuthButtons from '../components/auth/OAuthButtons'
import { useOAuthProviders } from '../lib/oauth'
import Input from '../components/shared/Input'
import Button from '../components/shared/Button'
import LoadingSpinner from '../components/shared/LoadingSpinner'
import LanguageSwitcher from '../components/shared/LanguageSwitcher'
import { LogoLockup } from '../components/shared/Logo'
import { peekAuthNotice, clearAuthNotice } from '../lib/authNotice'

export default function LoginPage() {
  const { t } = useTranslation('auth')
  const { t: tc } = useTranslation('common')
  const providers = useOAuthProviders()
  const { signIn, resendVerification, isAuthenticated, loading } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  // Only same-app paths: "//host" or "/\host" would leave the app
  const requested = searchParams.get('returnUrl') || '/'
  const returnUrl = /^\/(?![/\\])/.test(requested) ? requested : '/'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [unconfirmed, setUnconfirmed] = useState(null) // the address to resend the link to
  const [resend, setResend] = useState('') // '' | 'busy' | 'sent'
  // Why the person was sent here (suspended account, expired email link)
  const [notice] = useState(() => peekAuthNotice())
  // An org invite opened while signed out (JoinPage stores it)
  const [inviteOrg] = useState(() => {
    if (!returnUrl.startsWith('/join/')) return null
    try { return localStorage.getItem('infold-pending-invite-org') || 'an organization' } catch { return 'an organization' }
  })
  useEffect(() => { clearAuthNotice() }, [])
  // Download the home screen while they type, so it's ready the moment
  // they're signed in (it used to start downloading only after)
  useEffect(() => {
    if (returnUrl === '/') import('./HomePage.jsx').catch(() => { /* loads normally */ })
  }, [returnUrl])

  // Redirect already-authenticated users
  useEffect(() => {
    if (!loading && isAuthenticated) navigate(returnUrl, { replace: true })
  }, [isAuthenticated, loading, navigate, returnUrl])

  if (loading) return <LoadingSpinner fullPage />

  async function handleSubmit(e) {
    e.preventDefault()
    if (!email || !password) return
    setError('')
    setUnconfirmed(null)
    setResend('')
    setSubmitting(true)
    const { error, unconfirmed: notConfirmed } = await signIn(email, password)
    setSubmitting(false)
    if (error) {
      setError(error)
      if (notConfirmed) setUnconfirmed(email)
      else setPassword('')
    } else {
      navigate(returnUrl, { replace: true })
    }
  }

  async function handleResend() {
    setResend('busy')
    const { error } = await resendVerification(unconfirmed)
    setResend(error ? '' : 'sent')
    if (error) setError(error)
  }

  return (
    <div className="min-h-screen bg-cream flex flex-col items-center justify-center px-4 py-12">
      {/* Language switcher — top right, accessible before login */}
      <div className="absolute top-4 right-4">
        <LanguageSwitcher variant="compact" />
      </div>
      {/* Logo */}
      <div className="flex flex-col items-center mb-8">
        <LogoLockup className="h-16 w-auto mb-6" />
        <h1 className="text-2xl font-bold text-navy">{t('login.title')}</h1>
        <p className="text-gray-500 mt-1 text-sm">{tc('app.tagline')}</p>
      </div>

      {/* Card */}
      <div className="w-full max-w-[420px] bg-white rounded-2xl shadow-md p-8 md:p-10">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <OAuthButtons providers={providers} t={t} next={returnUrl} />
          <Input
            label={t('login.email')}
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder={tx('you@example.com')}
            icon={EnvelopeIcon}
            required
            autoComplete="email"
          />

          <div>
            <div className="flex justify-between items-center mb-1">
              <label htmlFor="login-password" className="text-sm font-semibold text-navy">{t('login.password')}</label>
              <Link to="/forgot-password" className="text-xs text-gold hover:underline">
                {t('login.forgot')}
              </Link>
            </div>
            <Input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              icon={LockClosedIcon}
              rightIcon={showPassword ? EyeSlashIcon : EyeIcon}
              onRightIconClick={() => setShowPassword(v => !v)}
              required
              autoComplete="current-password"
            />
          </div>

          {inviteOrg && !error && (
            <div className="rounded-lg border border-gold/40 bg-gold/10 px-3 py-2.5 text-sm text-navy">
              {t('login.invited', { name: inviteOrg })}
            </div>
          )}

          {notice && !error && (
            <div role="alert" className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5 text-sm text-amber-900">
              <ExclamationCircleIcon className="w-5 h-5 flex-shrink-0 mt-0.5" />
              <span>{notice.text}</span>
            </div>
          )}

          {error && (
            <div role="alert" className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2.5 text-sm text-red-700 animate-in fade-in">
              <ExclamationCircleIcon className="w-5 h-5 flex-shrink-0 mt-0.5" />
              <span>
                {error}
                {unconfirmed && (resend === 'sent'
                  ? <span className="block mt-1 font-semibold text-green-800">{t('login.resent')}</span>
                  : <button type="button" onClick={handleResend} disabled={resend === 'busy'}
                      className="block mt-1 min-h-[32px] font-semibold underline disabled:opacity-60">{t('login.resend')}</button>)}
              </span>
            </div>
          )}

          <Button type="submit" loading={submitting} fullWidth disabled={!email || !password} className="min-h-[48px] mt-1">
            {t('login.submit')}
          </Button>
        </form>

        <p className="text-center text-sm text-gray-500 mt-6">
          {t('login.no_account')}{' '}
          <Link to="/signup" className="text-navy font-semibold hover:underline">
            {t('login.sign_up')}
          </Link>
        </p>
      </div>

      <p className="text-xs text-gray-500 mt-8 text-center">{t('auth:lp.made_with_faith_in_massachusetts', 'Made with faith in Massachusetts')}</p>
    </div>
  )
}
