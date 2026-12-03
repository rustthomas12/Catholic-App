import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { BuildingLibraryIcon, ChevronRightIcon } from '@heroicons/react/24/outline'
import { useAdminAccess } from '../../hooks/useAdminAccess'
import { useParishApplication } from '../../hooks/useParishApplication'

// The way in for a priest or parish staff who skipped it in onboarding: on
// Me, Directory and My Parishes. Once they've applied it shows where that
// stands; people who already run a parish don't see it.
export default function BringParishCard({ className = '' }) {
  const { t } = useTranslation('common')
  const { parishAdminRecords, loading } = useAdminAccess()
  const { application } = useParishApplication()
  if (loading || application === undefined || parishAdminRecords.length > 0) return null
  return (
    <Link to="/add-parish"
      className={`flex items-center gap-3 px-4 py-3 rounded-xl border border-gold/50 bg-gold/10 shadow-sm min-h-[56px] hover:bg-gold/20 transition-colors ${className}`}>
      <span className="w-10 h-10 rounded-full bg-white flex items-center justify-center flex-shrink-0">
        <BuildingLibraryIcon className="w-5 h-5 text-navy" aria-hidden="true" />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-semibold text-navy">
          {application ? application.parish_name : t('bring.question', 'Pastor or parish admin?')}
        </span>
        <span className="block text-xs text-gray-700">
          {!application ? t('bring.title', 'Bring your parish to inFold')
            : application.created_parish_id ? t('bring.card_ready', 'Your parish is on inFold')
            : t('bring.card_received', "Application received. We'll email you soon.")}
        </span>
      </span>
      <ChevronRightIcon className="w-5 h-5 text-navy/60 flex-shrink-0" aria-hidden="true" />
    </Link>
  )
}
