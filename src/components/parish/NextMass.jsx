import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClockIcon } from '@heroicons/react/24/outline'
import { supabase } from '../../lib/supabase'
import { useTranslation } from '../../utils/i18n'
import { useNextLabel } from '../../hooks/useNextLabel'

/** Home: the home parish's next Mass, one tap to its Mass times */
export default function NextMassCard({ parishId, className = '' }) {
  const { t } = useTranslation('parish')
  const [parish, setParish] = useState(null)
  useEffect(() => {
    if (!parishId) return
    let live = true
    supabase.from('parishes').select('id, name, mass_times').eq('id', parishId).maybeSingle()
      .then(({ data }) => { if (live) setParish(data) })
    return () => { live = false }
  }, [parishId])
  const label = useNextLabel(parish?.mass_times)
  if (!parishId || !parish || !label) return null
  return (
    <Link to={`/parish/${parish.id}?tab=about`}
      className={`flex items-center gap-3 bg-white border border-gray-100 shadow-sm px-4 py-3 min-h-[56px] hover:bg-lightbg transition-colors ${className}`}>
      <span className="w-9 h-9 rounded-full bg-gold/15 flex items-center justify-center flex-shrink-0">
        <ClockIcon className="w-5 h-5 text-gold-deep" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-semibold uppercase tracking-widest text-gray-500">{t('parish:next.next_mass', 'Next Mass')}</span>
        <span className="block text-sm font-bold text-navy truncate">{label} · {parish.name}</span>
      </span>
      <span className="text-xs text-navy font-semibold flex-shrink-0" aria-hidden="true">{t('parish:next.all_times', 'All times →')}</span>
    </Link>
  )
}
