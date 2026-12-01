import { useEffect, useState } from 'react'
import { EnvelopeIcon, CheckCircleIcon } from '@heroicons/react/24/outline'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth.jsx'
import { useParishOnInfold } from '../../lib/parishOnInfold'
import { toast } from '../shared/Toast'

/**
 * For a parish that isn't on inFold yet: says so plainly and offers to have
 * the inFold team contact the parish for you. The request goes into
 * parish_inquiries (migration 112), which emails the owner with the parish's
 * contact details and how many parishioners have asked.
 *
 * Renders nothing while loading, or when the parish is already on inFold.
 */
export default function ParishNotOnInfold({ parish, className = '' }) {
  const { t } = useTranslation('parish')
  const { user } = useAuth()
  const onInfold = useParishOnInfold(parish?.id)
  const [asked, setAsked] = useState(null) // null = checking
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (!parish?.id || !user?.id || onInfold !== false) return
    let cancelled = false
    supabase.from('parish_inquiries').select('id').eq('parish_id', parish.id).eq('user_id', user.id).maybeSingle()
      .then(({ data }) => { if (!cancelled) setAsked(!!data) })
    return () => { cancelled = true }
  }, [parish?.id, user?.id, onInfold])

  if (!parish || onInfold !== false || asked === null) return null

  async function ask() {
    setSending(true)
    const { error } = await supabase.from('parish_inquiries').insert({ parish_id: parish.id, user_id: user.id })
    setSending(false)
    // 23505: already asked (e.g. from onboarding) — that's a yes too
    if (error && error.code !== '23505') {
      toast.error(t('not_on_infold.error', 'Could not send that. Please try again.'))
      return
    }
    setAsked(true)
  }

  return (
    <div className={`rounded-2xl border border-gold/40 bg-gold/10 p-4 ${className}`} role="region"
      aria-label={t('not_on_infold.title', '{{parish}} isn\'t on inFold yet', { parish: parish.name })}>
      <p className="font-semibold text-navy text-sm">
        {t('not_on_infold.title', '{{parish}} isn\'t on inFold yet', { parish: parish.name })}
      </p>
      {asked ? (
        <p className="mt-1.5 flex items-start gap-2 text-sm text-navy">
          <CheckCircleIcon className="w-5 h-5 text-green-700 flex-shrink-0" aria-hidden="true" />
          <span>
            {t('not_on_infold.asked', 'Thank you! We\'ll contact {{parish}} and let them know their parishioners are asking for inFold.', { parish: parish.name })}
          </span>
        </p>
      ) : (
        <>
          <p className="mt-1 text-sm text-gray-700 leading-relaxed">
            {t('not_on_infold.body', 'The parish hasn\'t joined yet, so it has no announcements, events or Mass times here. Would you like us to contact {{parish}} for you and invite them?', { parish: parish.name })}
          </p>
          <button
            type="button"
            onClick={ask}
            disabled={sending || !user}
            className="mt-3 inline-flex items-center gap-2 bg-navy text-white text-sm font-semibold rounded-xl px-4 min-h-[44px] hover:bg-navy/90 disabled:opacity-60"
          >
            <EnvelopeIcon className="w-4 h-4" aria-hidden="true" />
            {sending ? t('not_on_infold.sending', 'Sending…') : t('not_on_infold.cta', 'Yes, contact my parish')}
          </button>
          <p className="mt-2 text-xs text-gray-500">
            {t('not_on_infold.meanwhile', 'Meanwhile, the daily readings, prayers and groups all work without your parish.')}
          </p>
        </>
      )}
    </div>
  )
}

/** Small label for lists: "On inFold" / "Not on inFold yet" (nothing while loading). */
export function OnInfoldBadge({ parishId }) {
  const { t } = useTranslation('parish')
  const on = useParishOnInfold(parishId)
  if (on === undefined) return null
  return on ? (
    <span className="text-[10px] font-bold uppercase tracking-wide bg-green-50 text-green-800 border border-green-200 px-1.5 py-0.5 rounded">
      {t('not_on_infold.badge_on', 'On inFold')}
    </span>
  ) : (
    <span className="text-[10px] font-bold uppercase tracking-wide bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded">
      {t('not_on_infold.badge_off', 'Not on inFold yet')}
    </span>
  )
}
