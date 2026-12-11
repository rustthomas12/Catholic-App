import { tx } from '../utils/tx'
import { containsIlike } from '../utils/search'
import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BuildingLibraryIcon,
  MagnifyingGlassIcon,
  CheckCircleIcon,
  ChevronRightIcon,
} from '@heroicons/react/24/outline'
import { CheckCircleIcon as CheckCircleSolid } from '@heroicons/react/24/solid'
import { useAuth } from '../hooks/useAuth.jsx'
import { queueTour } from '../lib/tour'
import { supabase } from '../lib/supabase'
import { isNative, openExternal, canPurchaseInApp } from '../lib/platform'
import IosPlanNotice from '../components/shared/IosPlanNotice'
import { toast } from '../components/shared/Toast'
import { billingFetch } from '../lib/billingFetch'

const TIERS = [
  {
    key: 'small',
    label: 'Small Parish',
    range: 'Under 200 parishioners',
    price: '$59',
    desc: 'Perfect for smaller communities getting started with digital parish life.',
  },
  {
    key: 'medium',
    label: 'Standard Parish',
    range: '200–500 parishioners',
    price: '$119',
    desc: 'Our most popular plan for active mid-size parishes.',
    featured: true,
  },
  {
    key: 'large',
    label: 'Large Parish',
    range: '500–1,500 parishioners',
    price: '$229',
    desc: 'For larger parishes with multiple groups and high engagement.',
  },
  {
    key: 'cathedral',
    label: 'Cathedral',
    range: '1,500+ parishioners',
    price: '$389',
    desc: 'Full-featured plan for cathedrals and major parishes.',
  },
]

// Signup funnel (migration 097): parish-level milestones for the platform
// admin. Fire-and-forget; never blocks signup.
function recordStep(step, parishId) {
  supabase.rpc('record_signup_step', { p_step: step, p_parish_id: parishId ?? null }).then(() => {}, () => {})
}

// ── Step 2: Parish search ───────────────────────────────────
function StepParish({ onSelect }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [selected, setSelected] = useState(null)
  const [managedIds, setManagedIds] = useState(() => new Set())
  const [checkingId, setCheckingId] = useState(null)

  // A parish that already has an admin can't be claimed here
  async function pick(parish) {
    setSelected(parish)
    setCheckingId(parish.id)
    const { data } = await supabase.rpc('parish_is_managed', { p_parish_id: parish.id })
    if (data) setManagedIds(prev => new Set(prev).add(parish.id))
    setCheckingId(id => (id === parish.id ? null : id))
  }
  const selectedIsManaged = selected && managedIds.has(selected.id)
  const checking = selected && checkingId === selected.id

  const search = useCallback(async (q) => {
    if (q.trim().length < 2) { setResults([]); return }
    setLoading(true)
    const { data } = await supabase
      .from('parishes')
      .select('id, name, city, state, diocese')
      .or(`name.ilike.${containsIlike(q)},city.ilike.${containsIlike(q)}`)
      .limit(8)
    setResults(data ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    const t = setTimeout(() => search(query), 300)
    return () => clearTimeout(t)
  }, [query, search])

  return (
    <div>
      <label htmlFor="pastor-parish-search" className="block text-sm font-bold text-navy mb-2">{tx('Find your parish by name or city')}</label>

      <div className="relative mb-4">
        <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500 pointer-events-none" />
        <input
          id="pastor-parish-search"
          autoFocus
          type="text"
          value={query}
          onChange={e => { setQuery(e.target.value); setSelected(null) }}
          placeholder={tx("St. Patrick's Parish, Worcester...")}
          className="w-full pl-10 pr-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-navy"
        />
      </div>

      {loading && <p className="text-center text-gray-500 text-sm py-4">{tx('Searching…')}</p>}

      {results.length > 0 && (
        <div className="space-y-2 mb-6 max-h-64 overflow-y-auto">
          {results.map(parish => (
            <button
              key={parish.id}
              onClick={() => pick(parish)}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl border text-left transition-all ${
                selected?.id === parish.id
                  ? 'border-navy bg-navy/5'
                  : 'border-gray-100 bg-white hover:bg-lightbg'
              }`}
            >
              <div className="w-8 h-8 bg-navy/10 rounded-xl flex items-center justify-center flex-shrink-0">
                <BuildingLibraryIcon className="w-4 h-4 text-navy" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-navy text-sm truncate">{parish.name}</p>
                <p className="text-gray-500 text-xs">{[parish.city, parish.state].filter(Boolean).join(', ')}</p>
              </div>
              {selected?.id === parish.id && (
                <CheckCircleSolid className="w-5 h-5 text-navy flex-shrink-0" />
              )}
            </button>
          ))}
        </div>
      )}

      {query.length >= 2 && !loading && results.length === 0 && (
        <p className="text-center text-gray-500 text-sm py-4">
          {tx('No parishes found. Try a different name or city, or')}{' '}
          <a href="https://getinfold.app/parishes#apply" className="text-navy font-semibold underline">{tx('apply to add yours')}</a>.
        </p>
      )}

      {selectedIsManaged && (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 mb-3">
          {selected.name}{' '}{tx("is already managed on inFold. If you're its new pastor, contact info@getinfold.app and we'll transfer it to you.")}
        </p>
      )}

      <button
        onClick={() => selected && !selectedIsManaged && !checking && onSelect(selected)}
        disabled={!selected || selectedIsManaged || checking}
        className="w-full bg-navy text-white font-bold py-4 rounded-2xl disabled:opacity-40 hover:bg-navy/90 transition-colors"
      >
        {selected ? tx('Continue with {{name}}', { name: selected.name }) : tx('Select a parish to continue')}
      </button>
    </div>
  )
}

// ── Step 2: one screen to start the trial ───────────────────
// Role, parish size (= plan) and the trial button together, so setting up a
// parish is two simple steps: find it, then start.
const ROLES = [
  { key: 'pastor', label: 'Pastor', desc: 'Pastor or parish administrator (priest)' },
  { key: 'staff',  label: 'Parish staff', desc: 'Secretary, business manager, communications' },
  { key: 'clergy', label: 'Other clergy', desc: 'Parochial vicar, deacon, or religious' },
]

const SIZES = [
  { tier: 'small',     label: 'Under 200' },
  { tier: 'medium',    label: '200–500' },
  { tier: 'large',     label: '500–1,500' },
  { tier: 'cathedral', label: 'Over 1,500' },
]

function StepStart({ parish, onChangeParish }) {
  const [role, setRole] = useState('pastor')
  const [tierKey, setTierKey] = useState(null)
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [staffTitle, setStaffTitle] = useState('')
  const [pastorName, setPastorName] = useState('')
  const [pastorEmail, setPastorEmail] = useState('')
  const isStaff = role === 'staff'
  const tier = TIERS.find(t => t.key === tierKey)

  function pickSize(key) {
    setTierKey(key)
    setErrorMsg('')
    recordStep('plan_chosen', parish.id)
  }

  async function startTrial() {
    setErrorMsg('')
    if (!tier) { setErrorMsg('Choose the size of your parish first.'); return }
    if (isStaff && !pastorName.trim()) { setErrorMsg("Please enter your pastor's name."); return }
    if (isStaff && pastorEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pastorEmail.trim())) {
      setErrorMsg("Please check your pastor's email address."); return
    }
    setLoading(true)
    try {
      const url = await billingFetch('/api/create-parish-checkout-session', {
        parishId: parish.id, tierKey: tier.key, applicantRole: role,
        ...(isStaff ? { staffTitle, pastorName, pastorEmail } : {}),
      })
      await openExternal(url)
      if (isNative) setLoading(false)
    } catch (err) {
      // Shown under the button (a toast alone was easy to miss)
      setErrorMsg(err.message)
      setLoading(false)
    }
  }

  const chip = (on) => `rounded-xl border px-3 min-h-[44px] text-sm font-semibold transition-colors ${
    on ? 'bg-navy text-white border-navy' : 'bg-white text-navy border-gray-200 hover:border-navy/40'}`

  return (
    <div>
      <h1 className="text-2xl font-black text-navy mb-1">{tx('Start your free trial')}</h1>
      <p className="text-gray-500 text-sm mb-5">
        {tx('90 days free.')}{' '}<span className="font-semibold text-navy">{tx('No card needed.')}</span>
      </p>

      {/* Parish */}
      <div className="bg-lightbg rounded-2xl p-4 mb-5 flex items-center gap-3">
        <div className="w-9 h-9 bg-navy/10 rounded-xl flex items-center justify-center flex-shrink-0">
          <BuildingLibraryIcon className="w-5 h-5 text-navy" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-bold text-navy text-sm truncate">{parish.name}</p>
          <p className="text-gray-500 text-xs">{[parish.city, parish.state].filter(Boolean).join(', ')}</p>
        </div>
        <button type="button" onClick={onChangeParish} className="text-xs font-semibold text-navy underline underline-offset-2 min-h-[44px] px-1">
          {tx('Change')}
        </button>
      </div>

      {/* Role */}
      <p className="text-sm font-bold text-navy mb-2">{tx('1. Your role at the parish')}</p>
      <div className="grid grid-cols-3 gap-2 mb-1" role="radiogroup" aria-label={tx('Your role')}>
        {ROLES.map(r => (
          <button key={r.key} type="button" role="radio" aria-checked={role === r.key} onClick={() => setRole(r.key)} className={chip(role === r.key)}>
            {tx(r.label)}
          </button>
        ))}
      </div>
      <p className="text-xs text-gray-500 mb-5">{tx(ROLES.find(r => r.key === role)?.desc ?? '')}</p>

      {isStaff && (
        <div className="mb-5 space-y-2.5">
          <p className="text-xs text-gray-500 leading-relaxed">
            {tx("We'll email your pastor an invite to manage the parish with you. Leave the email blank and our team confirms your role with the parish office instead.")}
          </p>
          <input value={staffTitle} onChange={e => setStaffTitle(e.target.value)} maxLength={80}
            placeholder={tx('Your title (e.g. Parish secretary)')} aria-label={tx('Your title')}
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-navy/20" />
          <input value={pastorName} onChange={e => setPastorName(e.target.value)} maxLength={120}
            placeholder={tx("Pastor's name (e.g. Fr. John Smith)")} aria-label={tx("Pastor's name")}
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-navy/20" />
          <input value={pastorEmail} onChange={e => setPastorEmail(e.target.value)} maxLength={254} type="email"
            placeholder={tx("Pastor's email (optional)")} aria-label={tx("Pastor's email")}
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-navy/20" />
        </div>
      )}

      {/* Size = plan */}
      <p className="text-sm font-bold text-navy mb-2">{tx('2. About how many parishioners?')}</p>
      <div className="grid grid-cols-2 gap-2 mb-3" role="radiogroup" aria-label={tx('Parish size')}>
        {SIZES.map(s => (
          <button key={s.tier} type="button" role="radio" aria-checked={tierKey === s.tier} onClick={() => pickSize(s.tier)} className={chip(tierKey === s.tier)}>
            {tx(s.label)}
          </button>
        ))}
      </div>
      <p className="text-sm text-gray-600 mb-5 min-h-[20px]">
        {tier
          ? <>{tx('Free for 90 days, then')}{' '}<span className="font-bold text-navy">{tier.price}{tx('/month')}</span>{tx(". If you don't add a card, the plan just pauses; nothing is deleted.")}</>
          : tx('Your price depends on the size of your parish.')}
      </p>

      <button
        onClick={startTrial}
        disabled={loading}
        className="w-full bg-navy text-white font-bold py-4 rounded-2xl hover:bg-navy/90 disabled:opacity-60 transition-colors"
      >
        {loading ? tx('Opening Stripe…') : tx('Start my free trial →')}
      </button>
      {errorMsg && (
        <p role="alert" className="mt-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{errorMsg}</p>
      )}
      <p className="text-center text-gray-500 text-xs mt-3">
        {tx("Next you'll confirm on Stripe (no card needed). We then verify your role, usually within 1–2 business days.")}
      </p>
    </div>
  )
}

// ── Main page ───────────────────────────────────────────────
export default function PastorOnboardingPage() {
  useEffect(() => { document.title = 'Set Up Your Parish | inFold' }, [])

  const navigate = useNavigate()
  const { profile } = useAuth()

  // Support pre-selecting a parish via ?parish_id= (from ParishPage "Apply" button)
  const preselectedParishId = new URLSearchParams(window.location.search).get('parish_id')

  // Two steps: 1 find your parish, 2 start the trial
  const [step, setStep] = useState(1)
  const [selectedParish, setSelectedParish] = useState(null)

  useEffect(() => { recordStep('started') }, [])

  // Load pre-selected parish if coming from ParishPage
  useEffect(() => {
    if (!preselectedParishId) return
    Promise.all([
      supabase.from('parishes').select('id, name, city, state').eq('id', preselectedParishId).single(),
      supabase.rpc('parish_is_managed', { p_parish_id: preselectedParishId }),
    ]).then(([{ data }, { data: managed }]) => {
      if (managed) {
        // Already has an admin: stay on the picker, which explains why
        toast.error(`${data?.name || 'This parish'} is already managed on inFold.`)
        return
      }
      if (data) { setSelectedParish(data); recordStep('parish_chosen', data.id); setStep(2) }
    })
  }, [preselectedParishId])

  if (!profile) return null

  // iOS: setting up a parish starts a paid plan, which the App Store app
  // can't sell (guideline 3.1.1)
  if (!canPurchaseInApp) {
    return (
      <div className="min-h-screen bg-cream flex flex-col items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          <IosPlanNotice kind="parish" />
          <button onClick={() => { queueTour(profile?.id); navigate('/', { replace: true }) }} className="w-full bg-navy text-white font-bold py-3 rounded-2xl hover:bg-navy/90 transition-colors">
            {tx('Back to home')}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-cream flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm mb-6">
        <div className="flex items-center gap-2 mb-1.5">
          {[1, 2].map(n => (
            <div key={n} className={`h-1 flex-1 rounded-full transition-all duration-300 ${n <= step ? 'bg-navy' : 'bg-gray-200'}`} />
          ))}
        </div>
        <p className="text-xs text-gray-500 text-right">{tx('Step')}{' '}{step}{' '}{tx('of 2')}</p>
      </div>

      <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
        {step === 1 && (
          <>
            <div className="text-center mb-5">
              <div className="w-14 h-14 bg-navy rounded-2xl flex items-center justify-center mx-auto mb-4">
                <BuildingLibraryIcon className="w-7 h-7 text-gold" />
              </div>
              <h1 className="text-2xl font-black text-navy mb-1">{tx('Set up your parish on inFold')}</h1>
              <p className="text-gray-500 text-sm">{tx('Announcements, events and Mass times for your parishioners, in one app.')}</p>
            </div>
            <StepParish
              onSelect={parish => { setSelectedParish(parish); recordStep('parish_chosen', parish.id); setStep(2) }}
            />
            <button onClick={() => { queueTour(profile?.id); navigate('/', { replace: true }) }} className="w-full text-sm text-gray-500 hover:text-navy transition-colors text-center mt-4 py-2 min-h-[44px]">
              {tx('Not right now')}
            </button>
          </>
        )}
        {step === 2 && selectedParish && (
          <StepStart parish={selectedParish} onChangeParish={() => setStep(1)} />
        )}
      </div>
    </div>
  )
}
