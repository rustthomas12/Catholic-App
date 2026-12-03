import { useEffect, useId, useState } from 'react'
import { BuildingLibraryIcon, CheckCircleIcon, MapPinIcon, ShareIcon } from '@heroicons/react/24/outline'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth.jsx'
import { useTranslation } from '../../utils/i18n'
import LoadingSpinner from '../shared/LoadingSpinner'
import { cleanCode, CODE_LEN } from '../../utils/parishCode'
import { US_STATES } from '../../utils/usStates'
import { haversineMiles } from '../../hooks/useParish'
import { toast } from '../shared/Toast'

// Onboarding / Home: find your parish near you, by the code it gives out,
// or by ZIP code.
// Name search returned dozens of identical "St. Mary" results, and most new
// people's parishes aren't on inFold yet, so the last resort is a request we
// pass on (parish_applications.requested_by, migration 121).

const COLS = 'id, name, city, state, zip, latitude, longitude'
const input = 'w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-navy bg-white'
const NEAR_MILES = 30

export default function FindParish({ onSelect }) {
  const { t } = useTranslation('auth')
  const [mode, setMode] = useState('code') // code | zip | near
  const [locating, setLocating] = useState(false)
  const [locError, setLocError] = useState('')
  const [code, setCode] = useState('')
  const [zip, setZip] = useState('')
  const [results, setResults] = useState(null) // null = nothing searched yet
  const [searching, setSearching] = useState(false)
  const [asking, setAsking] = useState(false)
  const codeId = useId()
  const zipId = useId()

  // Parish code: look up once all 6 characters are in
  useEffect(() => {
    if (mode !== 'code') return
    if (code.length < CODE_LEN) { setResults(null); return }
    let live = true
    setSearching(true)
    supabase.from('parishes').select(COLS).eq('join_code', code).limit(1)
      .then(({ data }) => { if (live) { setResults(data ?? []); setSearching(false) } })
    return () => { live = false }
  }, [mode, code])

  // ZIP: that ZIP first, then nearby ones (same first 3 digits)
  useEffect(() => {
    if (mode !== 'zip') return
    if (!/^\d{5}$/.test(zip)) { setResults(null); return }
    let live = true
    setSearching(true)
    supabase.from('parishes').select(COLS).like('zip', `${zip.slice(0, 3)}%`).order('name').limit(40)
      .then(({ data }) => {
        if (!live) return
        const rows = data ?? []
        setResults([...rows.filter(p => p.zip?.startsWith(zip)), ...rows.filter(p => !p.zip?.startsWith(zip))])
        setSearching(false)
      })
    return () => { live = false }
  }, [mode, zip])

  function switchMode(m) {
    setMode(m)
    setResults(null)
  }

  // One tap: parishes on inFold within 30 miles, closest first
  function locate() {
    if (!navigator.geolocation) { setLocError(t('auth:onb.loc_unsupported', "This device can't share its location. Use your parish code or ZIP code.")); return }
    setLocating(true); setLocError('')
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      const { latitude: lat, longitude: lng } = coords
      const dLat = NEAR_MILES / 69, dLng = NEAR_MILES / (69 * Math.cos(lat * Math.PI / 180))
      const { data } = await supabase.from('parishes').select(COLS)
        .gte('latitude', lat - dLat).lte('latitude', lat + dLat)
        .gte('longitude', lng - dLng).lte('longitude', lng + dLng).limit(200)
      const near = (data ?? []).map(p => ({ ...p, distance: haversineMiles(lat, lng, p.latitude, p.longitude) }))
        .filter(p => p.distance <= NEAR_MILES).sort((a, b) => a.distance - b.distance).slice(0, 20)
      setMode('near'); setResults(near); setLocating(false)
    }, (err) => {
      setLocating(false)
      setLocError(err?.code === 1
        ? t('auth:onb.loc_denied', 'Location is turned off for inFold. Use your parish code or ZIP code instead.')
        : t('auth:onb.loc_failed', "Couldn't get your location. Use your parish code or ZIP code instead."))
    }, { timeout: 10000, maximumAge: 300000 })
  }

  const tab = (m, label) => (
    <button type="button" role="tab" aria-selected={mode === m} onClick={() => switchMode(m)}
      className={`flex-1 rounded-lg py-2 text-sm font-semibold transition-colors min-h-[40px] ${mode === m ? 'bg-white text-navy shadow-sm' : 'text-gray-500 hover:text-navy'}`}>
      {label}
    </button>
  )

  return (
    <div className="w-full bg-white rounded-xl shadow-sm border border-gray-100 p-4 text-left space-y-3">
      <p className="text-sm font-semibold text-navy">{t('auth:onb.find_your_parish', 'Find your parish')}</p>

      <button type="button" onClick={locate} disabled={locating}
        className={`w-full min-h-[48px] rounded-xl font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60 ${mode === 'near' ? 'bg-navy text-white' : 'bg-gold text-navy'}`}>
        <MapPinIcon className="w-5 h-5" aria-hidden="true" />
        {locating ? t('auth:onb.locating', 'Finding parishes near you…') : t('auth:onb.use_location', 'Use my location')}
      </button>
      {locError && <p className="text-xs text-red-600" role="alert">{locError}</p>}
      <p className="text-xs text-gray-500 text-center">{t('auth:onb.or_enter', 'or enter')}</p>

      <div role="tablist" aria-label={t('auth:onb.find_your_parish', 'Find your parish')} className="flex gap-1 bg-lightbg rounded-xl p-1">
        {tab('code', t('auth:onb.parish_code', 'Parish code'))}
        {tab('zip', t('auth:onb.zip_code', 'ZIP code'))}
      </div>

      {mode === 'near' ? null : mode === 'code' ? (
        <div>
          <label htmlFor={codeId} className="text-xs text-gray-500 block mb-1">
            {t('auth:onb.code_hint', 'Your parish shares a 6-character code in the bulletin, at Mass or on its website.')}
          </label>
          <div className="relative">
            <input id={codeId} value={code} onChange={e => setCode(cleanCode(e.target.value))}
              placeholder="7KQ4MD" autoCapitalize="characters" autoComplete="off" spellCheck={false}
              className={`${input} font-mono tracking-[0.3em] uppercase text-center text-base`} />
            {searching && <div className="absolute right-3 top-1/2 -translate-y-1/2"><LoadingSpinner size="sm" /></div>}
          </div>
        </div>
      ) : (
        <div>
          <label htmlFor={zipId} className="text-xs text-gray-500 block mb-1">
            {t('auth:onb.zip_hint', 'The ZIP code where your parish is.')}
          </label>
          <div className="relative">
            <input id={zipId} value={zip} onChange={e => setZip(e.target.value.replace(/\D/g, '').slice(0, 5))}
              placeholder="e.g. 01083" inputMode="numeric" autoComplete="postal-code"
              className={`${input} text-center text-base tracking-widest`} />
            {searching && <div className="absolute right-3 top-1/2 -translate-y-1/2"><LoadingSpinner size="sm" /></div>}
          </div>
        </div>
      )}

      {results && !searching && (results.length > 0 ? (
        <ul className="rounded-xl border border-gray-100 overflow-hidden max-h-72 overflow-y-auto">
          {results.map(p => (
            <li key={p.id} className="border-b border-gray-50 last:border-0">
              <button type="button" onClick={() => onSelect(p)}
                className="w-full text-left px-3 py-2.5 hover:bg-lightbg transition-colors min-h-[44px] flex items-center gap-3">
                <BuildingLibraryIcon className="w-5 h-5 text-navy flex-shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-navy">{p.name}</span>
                  <span className="block text-xs text-gray-500">
                    {[p.city, p.state].filter(Boolean).join(', ')}{p.zip ? ` ${p.zip}` : ''}
                    {p.distance != null && ` · ${p.distance < 10 ? p.distance.toFixed(1) : Math.round(p.distance)} mi`}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-gray-500 text-center" role="status">
          {mode === 'near'
            ? t('auth:onb.no_parish_near', 'No parishes near you are on inFold yet.')
            : mode === 'code'
            ? t('auth:onb.no_parish_with_code', 'No parish has that code. Check it with your parish office, or try your ZIP code.')
            : t('auth:onb.no_parish_in_zip', 'No parishes near {{zip}} are on inFold yet.', { zip })}
        </p>
      ))}

      {asking ? (
        <RequestParish onClose={() => setAsking(false)} />
      ) : (
        <button type="button" onClick={() => setAsking(true)}
          className="w-full text-sm text-navy font-semibold underline underline-offset-2 hover:text-gold-deep min-h-[44px]">
          {t('auth:onb.dont_see_parish', "Don't see your parish?")}
        </button>
      )}
    </div>
  )
}

function RequestParish({ onClose }) {
  const { t } = useTranslation('auth')
  const { user, profile } = useAuth()
  const [form, setForm] = useState({ name: '', city: '', state: '' })
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [asked, setAsked] = useState(null) // how many have asked for it, them included
  const [error, setError] = useState('')
  const ids = { name: useId(), city: useId(), state: useId() }
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))
  const ready = form.name.trim() && form.city.trim() && form.state

  async function submit(e) {
    e.preventDefault()
    if (!ready || sending) return
    setSending(true)
    setError('')
    const { error: err } = await supabase.from('parish_applications').insert({
      parish_name: form.name.trim(),
      city: form.city.trim(),
      state: form.state,
      contact_name: profile?.full_name || null,
      contact_email: user?.email || 'unknown@getinfold.app',
      requested_by: user?.id ?? null,
      notes: 'Asked for by a parishioner during sign-up.',
    })
    if (err) { setSending(false); setError(t('auth:onb.request_failed', "Couldn't send that. Please try again.")); return }
    const { data: n } = await supabase.rpc('parish_request_count', { p_name: form.name.trim(), p_city: form.city.trim(), p_state: form.state })
    setAsked(typeof n === 'number' ? n : null)
    setSending(false)
    setSent(true)
  }

  // Parishioners asking their own parish is the fastest way in
  async function share() {
    const name = form.name.trim()
    const text = t('auth:onb.share_text', "I'd love for {{name}} to be on inFold, a free app for parish announcements, events and Mass times. Parishes can sign up at getinfold.app/parishes", { name })
    try {
      if (navigator.share) { await navigator.share({ title: `${name} on inFold`, text }); return }
      await navigator.clipboard.writeText(text)
      toast.success(t('auth:onb.share_copied', 'Message copied. Paste it in an email or text to your parish office.'))
    } catch { /* closed the share sheet */ }
  }

  if (sent) {
    return (
      <div className="rounded-xl bg-green-50 border border-green-200 p-3 space-y-2.5" role="status">
        <div className="flex gap-2">
          <CheckCircleIcon className="w-5 h-5 text-green-700 flex-shrink-0" />
          <div className="text-sm text-green-900 space-y-1">
            <p>{t('auth:onb.request_sent', "Thanks! We'll reach out to {{name}}. When they join inFold, you'll follow them automatically and we'll let you know.", { name: form.name.trim() })}</p>
            {asked > 1 && <p className="font-semibold">{t('auth:onb.request_count', '{{count}} people have asked for this parish so far.', { count: asked })}</p>}
          </div>
        </div>
        <div className="border-t border-green-200 pt-2.5">
          <p className="text-sm font-semibold text-navy">{t('auth:onb.help_faster', 'Help us reach them faster')}</p>
          <p className="text-xs text-gray-600 mt-0.5">{t('auth:onb.help_faster_body', 'A note from a parishioner means the most. Send one to your pastor or parish office.')}</p>
          <button type="button" onClick={share}
            className="mt-2 w-full min-h-[44px] rounded-xl bg-navy text-white text-sm font-bold flex items-center justify-center gap-2">
            <ShareIcon className="w-4 h-4" aria-hidden="true" /> {t('auth:onb.share_btn', 'Send a message to my parish')}
          </button>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="rounded-xl bg-lightbg p-3 space-y-2.5">
      <p className="text-sm text-navy">
        {t('auth:onb.request_intro', "They're probably not registered with us yet. Tell us which parish, and we'll reach out to them!")}
      </p>
      <div>
        <label htmlFor={ids.name} className="text-xs font-semibold text-gray-600 block mb-1">{t('auth:onb.parish_name', 'Parish name')}</label>
        <input id={ids.name} value={form.name} onChange={set('name')} required maxLength={150} className={input} placeholder="St. Mary Parish" />
      </div>
      <div className="grid grid-cols-[1fr_6rem] gap-2">
        <div>
          <label htmlFor={ids.city} className="text-xs font-semibold text-gray-600 block mb-1">{t('auth:onb.town_city', 'Town / city')}</label>
          <input id={ids.city} value={form.city} onChange={set('city')} required maxLength={100} className={input} autoComplete="address-level2" />
        </div>
        <div>
          <label htmlFor={ids.state} className="text-xs font-semibold text-gray-600 block mb-1">{t('auth:onb.state', 'State')}</label>
          <select id={ids.state} value={form.state} onChange={set('state')} required className={input}>
            <option value="">—</option>
            {US_STATES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>
      {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={onClose} className="flex-1 text-sm text-gray-600 rounded-xl border border-gray-200 bg-white min-h-[44px]">
          {t('auth:onb.cancel', 'Cancel')}
        </button>
        <button type="submit" disabled={!ready || sending}
          className="flex-[2] text-sm font-bold text-white bg-navy rounded-xl min-h-[44px] disabled:opacity-50">
          {sending ? t('auth:onb.sending', 'Sending…') : t('auth:onb.send_request', 'Ask them to join')}
        </button>
      </div>
    </form>
  )
}
