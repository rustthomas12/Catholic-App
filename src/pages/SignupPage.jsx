import { cleanCode, CODE_LEN, OAUTH_JOIN_KEY } from '../utils/parishCode'
import { useState, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  EnvelopeIcon, LockClosedIcon, UserIcon, EyeIcon, EyeSlashIcon,
  ExclamationCircleIcon, CheckIcon, XMarkIcon, BuildingLibraryIcon,
  AtSymbolIcon, CheckCircleIcon,
} from '@heroicons/react/24/outline'

import { useAuth } from '../hooks/useAuth.jsx'
import { useTranslation } from '../utils/i18n'
import { supabase } from '../lib/supabase'
import Input from '../components/shared/Input'
import Button from '../components/shared/Button'
import LoadingSpinner from '../components/shared/LoadingSpinner'
import LanguageSwitcher from '../components/shared/LanguageSwitcher'
import { LogoMark } from '../components/shared/Logo'
import OAuthButtons from '../components/auth/OAuthButtons'
import { useOAuthProviders, pickUsername } from '../lib/oauth'


function passwordStrength(pw) {
  if (!pw || pw.length < 8) return { level: 0, label: 'Too short', key: 'too_short', color: 'bg-red-400' }
  const hasSpecial = /[^a-zA-Z0-9]/.test(pw) || /\d/.test(pw)
  if (hasSpecial) return { level: 2, label: 'Strong', key: 'strong', color: 'bg-green-500' }
  return { level: 1, label: 'Good', key: 'good', color: 'bg-orange-400' }
}

export default function SignupPage() {
  const { t } = useTranslation('auth')
  const { signUp, isAuthenticated, loading } = useAuth()
  const navigate = useNavigate()

  // An org invite opened while signed out: say whose (JoinPage stores it;
  // Home resumes the invite after the email is confirmed)
  const [inviteOrg] = useState(() => {
    try { return localStorage.getItem('infold-pending-invite') ? (localStorage.getItem('infold-pending-invite-org') || 'an organization') : null } catch { return null }
  })
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')

  // Parish code (migration 121): a valid code makes it their home parish.
  // Invite links can carry it: /signup?code=7KQ4MD
  const [searchParams] = useSearchParams()
  const [parishCode, setParishCode] = useState(() => cleanCode(searchParams.get('code') || ''))
  // Shown when they came from a parish link, or tap "Have a parish code?"
  const [showCode, setShowCode] = useState(() => !!searchParams.get('code'))
  // Apple / Google sign-in appear once they're switched on in Supabase
  const providers = useOAuthProviders()
  const [parishSearching, setParishSearching] = useState(false)
  const [selectedParish, setSelectedParish] = useState(null)
  const [codeNotFound, setCodeNotFound] = useState(false)

  useEffect(() => {
    if (loading || !isAuthenticated) return
    // Signed in with Google's button after entering a parish code: the join
    // page finishes it (and clears the note)
    let chosen = null
    try { chosen = cleanCode(sessionStorage.getItem(OAUTH_JOIN_KEY)) } catch { /* storage blocked */ }
    navigate(chosen ? `/p/${chosen}` : '/', { replace: true })
  }, [isAuthenticated, loading, navigate])

  // Look the code up once all 6 characters are in
  useEffect(() => {
    setCodeNotFound(false)
    if (parishCode.length < 6) { setSelectedParish(null); return }
    let live = true
    setParishSearching(true)
    supabase.from('parishes').select('id, name, city, state').eq('join_code', parishCode).maybeSingle()
      .then(({ data }) => {
        if (!live) return
        setSelectedParish(data ?? null)
        setCodeNotFound(!data)
        setParishSearching(false)
      })
    return () => { live = false }
  }, [parishCode])

  const strength = passwordStrength(password)

  function validate() {
    const e = {}
    if (!fullName.trim() || fullName.trim().length < 2) e.fullName = 'Enter your full name'
    if (!email || !/\S+@\S+\.\S+/.test(email)) e.email = 'Enter a valid email'
    if (password.length < 8) e.password = t('signup.error_password_weak')
    return e
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const errs = validate()
    if (Object.keys(errs).length) { setErrors(errs); return }
    setErrors({})
    setSubmitError('')
    setSubmitting(true)
    // Username is made from their name (changeable in Settings), so sign-up
    // asks only for name, email and password
    const username = await pickUsername(fullName)
    const { error } = await signUp(email, password, {
      fullName: fullName.trim(),
      username,
      parishId: selectedParish?.id || null,
      vocationState: null,
    })
    setSubmitting(false)
    if (error) {
      setSubmitError(error)
    } else {
      navigate('/check-email', { replace: true, state: { email } })
    }
  }

  if (loading) return <LoadingSpinner fullPage />

  const canSubmit = fullName.trim().length >= 2 &&
    email && password.length >= 8 && !submitting

  // What still keeps "Create account" greyed out, in plain words
  const missing = [
    fullName.trim().length < 2 && t('signup.missing_name', 'your full name'),
    !/\S+@\S+\.\S+/.test(email) && t('signup.missing_email', 'your email address'),
    password.length < 8 && t('signup.missing_password', 'a password of at least 8 characters'),
  ].filter(Boolean)

  return (
    <div className="min-h-screen bg-cream flex flex-col items-center justify-center px-4 py-12">
      <div className="absolute top-4 right-4">
        <LanguageSwitcher variant="compact" />
      </div>
      {/* Logo */}
      <div className="flex flex-col items-center mb-6">
        <LogoMark className="w-14 h-14 rounded-2xl shadow-md mb-3" />
        <h1 className="text-xl font-bold text-navy">{t('signup.title')}</h1>
        <p className="text-gray-500 mt-0.5 text-sm">{t('signup.subtitle')}</p>
      </div>

      {/* Card */}
      <div className="w-full max-w-[420px] bg-white rounded-2xl shadow-md p-6 md:p-8">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {inviteOrg && (
            <div className="rounded-lg border border-gold/40 bg-gold/10 px-3 py-2.5 text-sm text-navy">
              You've been invited to join <strong>{inviteOrg}</strong>. Create your account and you'll be taken there next.
            </div>
          )}

          <OAuthButtons providers={providers} t={t} joinCode={parishCode.length === CODE_LEN && !codeNotFound ? parishCode : null} />

          {/* Name + Email + Password */}
          <Input
            label={t('signup.full_name')}
            value={fullName}
            onChange={e => setFullName(e.target.value)}
            placeholder={t('signup.name_example', 'Maria Garcia')}
            icon={UserIcon}
            required
            error={errors.fullName}
            autoComplete="name"
          />

                    <Input
            label={t('signup.email')}
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="you@example.com"
            icon={EnvelopeIcon}
            required
            error={errors.email}
            autoComplete="email"
            inputMode="email"
          />

          {/* Password */}
          <div>
            <Input
              label={t('signup.password')}
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder={t('auth:x.su_at_least', 'At least 8 characters')}
              icon={LockClosedIcon}
              rightIcon={showPassword ? EyeSlashIcon : EyeIcon}
              onRightIconClick={() => setShowPassword(v => !v)}
              required
              error={errors.password}
              autoComplete="new-password"
            />
            {password.length > 0 && (
              <div className="mt-1.5 flex items-center gap-2">
                <div className="flex gap-1 flex-1">
                  {[0, 1, 2].map(i => (
                    <div key={i} className={`h-1 flex-1 rounded-full transition-colors ${i <= strength.level - 1 ? strength.color : 'bg-gray-200'}`} />
                  ))}
                </div>
                <span className="text-xs text-gray-500">{t(`auth:strength.${strength.key}`, strength.label)}</span>
              </div>
            )}
          </div>

          {/* Parish code: open when they came from a parish link */}
          {!showCode ? (
            <button type="button" onClick={() => setShowCode(true)} className="self-start text-sm text-navy font-semibold underline underline-offset-2 min-h-[32px]">
              {t('auth:x.su_have_code', 'Have a parish code?')}
            </button>
          ) : (
          <div>
            <label htmlFor="signup-parish-code" className="block text-sm font-semibold text-navy mb-1">
              {t('auth:x.su_parish_code', 'Parish code')} <span className="text-gray-500 font-normal">({t('signup.optional', 'optional')})</span>
            </label>
            <div className="relative">
              <BuildingLibraryIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500 pointer-events-none" />
              <input id="signup-parish-code" type="text" value={parishCode}
                onChange={e => setParishCode(cleanCode(e.target.value))}
                placeholder="7KQ4MD" autoCapitalize="characters" autoComplete="off" spellCheck={false}
                aria-describedby="signup-parish-code-help"
                className="w-full rounded-lg border border-gray-300 bg-white pl-10 pr-10 py-2.5 text-navy placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-gold focus:border-gold text-sm font-mono tracking-[0.2em] uppercase"
              />
              {parishSearching && (
                <div className="absolute right-3 top-1/2 -translate-y-1/2"><LoadingSpinner size="sm" /></div>
              )}
            </div>
            <div id="signup-parish-code-help" aria-live="polite">
              {selectedParish ? (
                <p className="mt-1.5 flex items-center gap-1.5 text-sm text-green-800">
                  <CheckCircleIcon className="w-4 h-4 flex-shrink-0" />
                  <span><span className="font-semibold">{selectedParish.name}</span>{selectedParish.city ? `, ${selectedParish.city}` : ''} {t('auth:x.su_home_parish', 'will be your home parish')}</span>
                </p>
              ) : codeNotFound ? (
                <p className="mt-1.5 text-xs text-red-600">{t('auth:x.su_code_not_found', 'No parish has that code. Check it, or leave it blank and find your parish after signing up.')}</p>
              ) : (
                <p className="mt-1.5 text-xs text-gray-500">{t('auth:x.su_code_help', "From your parish's bulletin or website. No code? You can find your parish after signing up.")}</p>
              )}
            </div>
          </div>

          )}

          <p className="text-xs text-gray-500 leading-snug">
            {t('auth:x.su_terms_sentence', 'By creating an account you agree to the')}{' '}
            <Link to="/terms" target="_blank" className="text-navy underline">{t('auth:signup.terms_link', 'Terms of Service')}</Link>
            {' '}{t('auth:signup.terms_and', 'and')}{' '}
            <Link to="/privacy" target="_blank" className="text-navy underline">{t('auth:signup.privacy_link', 'Privacy Policy')}</Link>.
          </p>

          {submitError && (
            <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2.5 text-sm text-red-700">
              <ExclamationCircleIcon className="w-5 h-5 flex-shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          {!canSubmit && !submitting && missing.length > 0 && (
            <p className="text-xs text-gray-500 -mb-1" aria-live="polite">
              {t('signup.still_needed', 'Still needed:')} {missing.join(', ')}.
            </p>
          )}
          <Button type="submit" loading={submitting} fullWidth disabled={!canSubmit} className="min-h-[48px]">
            {t('signup.submit')}
          </Button>
        </form>

        <p className="text-center text-sm text-gray-500 mt-5">
          {t('signup.has_account')}{' '}
          <Link to="/login" className="text-navy font-semibold hover:underline">{t('signup.sign_in')}</Link>
        </p>
      </div>
    </div>
  )
}
