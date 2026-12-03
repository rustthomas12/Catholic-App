import { useEffect, useId, useState } from 'react'
import { BuildingLibraryIcon, MapPinIcon } from '@heroicons/react/24/outline'
import { supabase } from '../../lib/supabase'
import { useTranslation } from '../../utils/i18n'
import LoadingSpinner from '../shared/LoadingSpinner'
import ParishRequestForm from '../parish/ParishRequestForm'
import { cleanCode, CODE_LEN } from '../../utils/parishCode'
import { haversineMiles } from '../../hooks/useParish'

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
  const [asking, setAsking] = useState(null) // null | 'member' | 'staff'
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
        <ParishRequestForm key={asking} staff={asking === 'staff'} onClose={() => setAsking(null)} />
      ) : (
        <div className="text-center">
          <button type="button" onClick={() => setAsking('member')}
            className="w-full text-sm text-navy font-semibold underline underline-offset-2 hover:text-gold-deep min-h-[44px]">
            {t('auth:onb.dont_see_parish', "Don't see your parish?")}
          </button>
          <button type="button" onClick={() => setAsking('staff')}
            className="w-full text-sm text-gray-600 hover:text-navy min-h-[44px]">
            {t('auth:onb.staff_q', 'Pastor or parish admin?')}{' '}
            <span className="text-navy font-semibold underline underline-offset-2">{t('common:bring.title', 'Bring your parish to inFold')}</span>
          </button>
        </div>
      )}
    </div>
  )
}
