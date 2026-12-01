import { containsIlike } from '../utils/search'
import { useState, useEffect, useRef, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  EnvelopeIcon, LockClosedIcon, UserIcon, EyeIcon, EyeSlashIcon,
  ExclamationCircleIcon, CheckIcon, XMarkIcon, BuildingLibraryIcon,
  AtSymbolIcon, CheckCircleIcon,
} from '@heroicons/react/24/outline'

const USERNAME_REGEX = /^[a-z0-9_]{3,20}$/
import { useAuth } from '../hooks/useAuth.jsx'
import { useTranslation } from '../utils/i18n'
import { supabase } from '../lib/supabase'
import Input from '../components/shared/Input'
import Button from '../components/shared/Button'
import LoadingSpinner from '../components/shared/LoadingSpinner'
import LanguageSwitcher from '../components/shared/LanguageSwitcher'
import { LogoMark } from '../components/shared/Logo'
import SacredIcon from '../components/shared/SacredIcon'

const VOCATIONS = [
  { value: 'single', icon: 'cross', key: 'vocation_single' },
  { value: 'married', icon: 'wedding', key: 'vocation_married' },
  { value: 'religious', icon: 'rosary', key: 'vocation_religious' },
  { value: 'ordained', icon: 'chalice', key: 'vocation_ordained' },
]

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
  const [username, setUsername] = useState('')
  const [usernameStatus, setUsernameStatus] = useState(null) // null | 'checking' | 'available' | 'taken' | 'invalid'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [vocation, setVocation] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')

  // Parish search
  const [parishQuery, setParishQuery] = useState('')
  const [parishResults, setParishResults] = useState([])
  const [parishSearching, setParishSearching] = useState(false)
  const [selectedParish, setSelectedParish] = useState(null)
  const [showDropdown, setShowDropdown] = useState(false)
  const parishDebounce = useRef(null)
  const usernameDebounce = useRef(null)
  const dropdownRef = useRef(null)

  useEffect(() => {
    if (!loading && isAuthenticated) navigate('/', { replace: true })
  }, [isAuthenticated, loading, navigate])

  // Parish search debounce
  useEffect(() => {
    if (!parishQuery || parishQuery.length < 2) {
      setParishResults([])
      setShowDropdown(false)
      return
    }
    clearTimeout(parishDebounce.current)
    parishDebounce.current = setTimeout(async () => {
      setParishSearching(true)
      const { data } = await supabase
        .from('parishes')
        .select('id, name, city, state, diocese')
        .or(`name.ilike.${containsIlike(parishQuery)},city.ilike.${containsIlike(parishQuery)},zip.eq.${parishQuery.replace(/[^0-9-]/g, '') || '00000'}`)
        .limit(8)
      setParishResults(data || [])
      setShowDropdown(true)
      setParishSearching(false)
    }, 400)
    return () => clearTimeout(parishDebounce.current)
  }, [parishQuery])

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setShowDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  // Username availability check
  useEffect(() => {
    const val = username.trim()
    if (!val) { setUsernameStatus(null); return }
    if (!USERNAME_REGEX.test(val)) { setUsernameStatus('invalid'); return }

    setUsernameStatus('checking')
    clearTimeout(usernameDebounce.current)
    usernameDebounce.current = setTimeout(async () => {
      const { count } = await supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('username', val)
        .is('deleted_at', null)
      setUsernameStatus(count > 0 ? 'taken' : 'available')
    }, 400)
    return () => clearTimeout(usernameDebounce.current)
  }, [username])

  const strength = passwordStrength(password)
  const confirmMatch = confirm.length > 0 && confirm === password
  const confirmMismatch = confirm.length > 0 && confirm !== password

  function validate() {
    const e = {}
    if (!fullName.trim() || fullName.trim().length < 2) e.fullName = 'Enter your full name'
    if (!username.trim()) e.username = t('signup.username_required', 'Choose a username')
    else if (!USERNAME_REGEX.test(username.trim())) e.username = t('signup.username_invalid', 'Must be 3–20 characters: letters, numbers, or underscores.')
    else if (usernameStatus === 'taken') e.username = t('signup.username_taken', 'This username is already taken.')
    else if (usernameStatus === 'checking') e.username = t('signup.username_checking', 'Still checking availability, please wait')
    if (!email || !/\S+@\S+\.\S+/.test(email)) e.email = 'Enter a valid email'
    if (password.length < 8) e.password = t('signup.error_password_weak')
    if (password !== confirm) e.confirm = t('signup.error_password_match') || 'Passwords do not match'
    // Vocation is optional: App Store guideline 5.1.1 doesn't allow requiring
    // personal details the app can work without
    if (!agreed) e.agreed = 'You must agree to continue'
    return e
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const errs = validate()
    if (Object.keys(errs).length) { setErrors(errs); return }
    setErrors({})
    setSubmitError('')
    setSubmitting(true)
    const { error } = await signUp(email, password, {
      fullName: fullName.trim(),
      username: username.trim(),
      parishId: selectedParish?.id || null,
      vocationState: vocation,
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
    USERNAME_REGEX.test(username.trim()) && usernameStatus === 'available' &&
    email && password.length >= 8 &&
    password === confirm && agreed && !submitting

  // What still keeps "Create account" greyed out, in plain words
  const missing = [
    fullName.trim().length < 2 && t('signup.missing_name', 'your full name'),
    usernameStatus !== 'available' && t('signup.missing_username', 'an available username'),
    !/\S+@\S+\.\S+/.test(email) && t('signup.missing_email', 'your email address'),
    password.length < 8 && t('signup.missing_password', 'a password of at least 8 characters'),
    password.length >= 8 && password !== confirm && t('signup.missing_match', 'matching passwords'),
    !agreed && t('signup.missing_terms', 'agreeing to the Terms'),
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

          {/* Name + Username + Email */}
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

          {/* Username */}
          <div>
            <label className="block text-sm font-semibold text-navy mb-1">
              {t('signup.username', 'Username')} <span className="text-red-500">*</span>
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3 text-gray-500 font-medium select-none pointer-events-none">@</span>
              <input
                value={username}
                onChange={e => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20))}
                maxLength={20}
                placeholder="yourname"
                autoComplete="username"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck="false"
                className={`w-full rounded-lg border bg-white pl-7 pr-10 py-2.5 text-navy placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-gold focus:border-gold text-sm ${
                  errors.username || usernameStatus === 'taken' || usernameStatus === 'invalid'
                    ? 'border-red-400'
                    : usernameStatus === 'available'
                    ? 'border-green-400'
                    : 'border-gray-300'
                }`}
              />
              <div className="absolute right-3 flex items-center">
                {usernameStatus === 'checking' && <LoadingSpinner size="sm" />}
                {usernameStatus === 'available' && <CheckCircleIcon className="w-5 h-5 text-green-500" />}
                {(usernameStatus === 'taken' || usernameStatus === 'invalid') && (
                  <ExclamationCircleIcon className="w-5 h-5 text-red-500" />
                )}
              </div>
            </div>
            {errors.username ? (
              <p className="text-xs text-red-500 mt-0.5">{errors.username}</p>
            ) : (
              <p className={`text-xs mt-0.5 ${
                usernameStatus === 'taken' || usernameStatus === 'invalid' ? 'text-red-500' :
                usernameStatus === 'available' ? 'text-green-600' : 'text-gray-500'
              }`}>
                {usernameStatus === 'taken' && t('signup.username_taken', 'This username is already taken.')}
                {usernameStatus === 'invalid' && t('signup.username_invalid', 'Must be 3–20 characters: letters, numbers, or underscores.')}
                {usernameStatus === 'available' && t('signup.username_available', 'Available!')}
                {!usernameStatus && t('signup.username_hint', 'Letters, numbers, and underscores only.')}
              </p>
            )}
          </div>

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

          {/* Confirm password */}
          <div className="relative">
            <Input
              label={t('signup.confirm_password')}
              type={showPassword ? 'text' : 'password'}
              value={confirm}
              onChange={e => setConfirm(e.target.value)}
              placeholder={t('auth:x.su_repeat_your', 'Repeat your password')}
              icon={LockClosedIcon}
              required
              error={errors.confirm}
              autoComplete="new-password"
            />
            {confirmMatch && (
              <CheckIcon className="absolute right-3 top-9 w-5 h-5 text-green-500 pointer-events-none" />
            )}
            {confirmMismatch && (
              <XMarkIcon className="absolute right-3 top-9 w-5 h-5 text-red-500 pointer-events-none" />
            )}
          </div>

          {/* Parish search */}
          <div ref={dropdownRef} className="relative">
            <label className="block text-sm font-semibold text-navy mb-1">
              {t('signup.parish')} <span className="text-gray-500 font-normal">({t('signup.optional', 'optional')})</span>
            </label>

            {selectedParish ? (
              <div className="flex items-center gap-3 bg-lightbg border border-gray-200 rounded-lg px-3 py-2.5">
                <BuildingLibraryIcon className="w-5 h-5 text-navy flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-navy truncate">{selectedParish.name}</p>
                  <p className="text-xs text-gray-500">{selectedParish.city}, {selectedParish.state}</p>
                </div>
                <button aria-label={t('auth:x.su_clear_parish', 'Clear parish')} type="button" onClick={() => { setSelectedParish(null); setParishQuery('') }}
                  className="text-gray-500 hover:text-navy p-1">
                  <XMarkIcon className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <>
                <div className="relative">
                  <BuildingLibraryIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500 pointer-events-none" />
                  <input
                    type="text"
                    value={parishQuery}
                    onChange={e => setParishQuery(e.target.value)}
                    onFocus={() => parishResults.length > 0 && setShowDropdown(true)}
                    placeholder={t('signup.parish_placeholder')}
                    className="w-full rounded-lg border border-gray-300 bg-white pl-10 pr-3 py-2.5 text-navy placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-gold focus:border-gold text-sm"
                  />
                  {parishSearching && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      <LoadingSpinner size="sm" />
                    </div>
                  )}
                </div>

                {showDropdown && parishResults.length > 0 && (
                  <div className="mt-1 bg-white border border-gray-200 rounded-xl shadow-md max-h-40 overflow-y-auto">
                    {parishResults.map(p => (
                      <button key={p.id} type="button"
                        className="w-full text-left px-3 py-3 hover:bg-lightbg transition-colors border-b border-gray-50 last:border-0 min-h-[48px]"
                        onClick={() => { setSelectedParish(p); setParishQuery(''); setShowDropdown(false) }}>
                        <p className="text-sm font-semibold text-navy">{p.name}</p>
                        <p className="text-xs text-gray-500">{p.city}, {p.state}</p>
                      </button>
                    ))}
                  </div>
                )}

                {showDropdown && parishResults.length === 0 && parishQuery.length >= 2 && !parishSearching && (
                  <div className="mt-1 bg-white border border-gray-200 rounded-xl px-3 py-3 text-sm text-gray-500">
                    {t('auth:x.su_no_parishes', 'No parishes found. Try a different search.')}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Vocation */}
          <div>
            <label className="block text-sm font-semibold text-navy mb-2">{t('signup.vocation')}</label>
            <div className="grid grid-cols-2 gap-2">
              {VOCATIONS.map(v => (
                <button key={v.value} type="button"
                  onClick={() => setVocation(vocation === v.value ? '' : v.value)}
                  className={`flex items-center gap-2 py-3 px-3 rounded-xl border-2 text-sm font-medium transition-all min-h-[52px] ${
                    vocation === v.value
                      ? 'border-navy bg-navy text-white'
                      : 'border-gray-200 bg-white text-navy hover:border-navy'
                  }`}>
                  <SacredIcon name={v.icon} className="w-5 h-5 text-gold" />
                  <span>{t(`signup.${v.key}`)}</span>
                </button>
              ))}
            </div>
            {errors.vocation && <p className="mt-1 text-sm text-red-600">{errors.vocation}</p>}
          </div>

          {/* Terms — full-row touch target */}
          <label className="flex items-start gap-3 cursor-pointer min-h-[44px] py-1">
            <div className="w-6 h-6 flex items-center justify-center flex-shrink-0 mt-0.5">
              <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)}
                className="w-5 h-5 accent-navy cursor-pointer" />
            </div>
            <span className="text-sm text-gray-500 leading-snug">
              {t('auth:signup.terms_prefix', 'I agree to the')}{' '}
              <Link to="/terms" target="_blank" className="text-navy underline">{t('auth:signup.terms_link', 'Terms of Service')}</Link>
              {' '}{t('auth:signup.terms_and', 'and')}{' '}
              <Link to="/privacy" target="_blank" className="text-navy underline">{t('auth:signup.privacy_link', 'Privacy Policy')}</Link>
            </span>
          </label>
          {errors.agreed && <p className="text-sm text-red-600 -mt-2">{errors.agreed}</p>}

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
