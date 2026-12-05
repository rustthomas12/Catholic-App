import { useEffect, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { DocumentTextIcon } from '@heroicons/react/24/outline'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { listBulletins } from '../../lib/bulletins'

/** Parish page → About: this week's bulletin first, then older ones. */
export default function ParishBulletins({ parishId }) {
  const { t } = useTranslation('parish')
  const [bulletins, setBulletins] = useState(null)
  useEffect(() => {
    let cancelled = false
    listBulletins(parishId, 6).then(({ bulletins: list }) => { if (!cancelled) setBulletins(list) })
    return () => { cancelled = true }
  }, [parishId])

  if (!bulletins?.length) return null
  const [latest, ...older] = bulletins

  return (
    <section id="bulletin" className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="bg-navy px-4 py-3">
        <h2 className="text-white font-bold text-sm">{t('bulletin.title', 'Bulletin')}</h2>
      </div>
      <Link to={`/bulletin/${latest.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-lightbg">
        <DocumentTextIcon className="w-6 h-6 text-gold flex-shrink-0" aria-hidden="true" />
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-semibold text-navy truncate">{latest.title}</span>
          <span className="block text-xs text-gray-500">{t('bulletin.week_of', 'Week of {{date}}', { date: format(parseISO(latest.published_on), 'MMMM d, yyyy') })}</span>
        </span>
        <span className="text-xs font-semibold text-navy">{t('bulletin.read', 'Read')} →</span>
      </Link>
      {older.length > 0 && (
        <ul className="border-t border-gray-50 divide-y divide-gray-50">
          {older.map(b => (
            <li key={b.id}>
              <Link to={`/bulletin/${b.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm text-navy hover:bg-lightbg">
                <span className="truncate">{b.title}</span>
                <span className="text-xs text-gray-500 flex-shrink-0">{format(parseISO(b.published_on), 'MMM d')}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Parish page header, beside Contact and Give: the newest bulletin. */
export function BulletinButton({ parishId, className }) {
  const { t } = useTranslation('parish')
  const [latest, setLatest] = useState(null)
  useEffect(() => {
    let cancelled = false
    setLatest(null)
    listBulletins(parishId, 1).then(({ bulletins: [b] }) => { if (!cancelled) setLatest(b ?? null) })
    return () => { cancelled = true }
  }, [parishId])
  if (!latest) return null
  return (
    <Link to={`/bulletin/${latest.id}`} className={className}>
      <DocumentTextIcon className="w-4 h-4" aria-hidden="true" />
      {t('bulletin.title', 'Bulletin')}
    </Link>
  )
}
