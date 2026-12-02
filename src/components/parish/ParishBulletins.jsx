import { useEffect, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { DocumentTextIcon } from '@heroicons/react/24/outline'
import { useTranslation } from 'react-i18next'
import { listBulletins, bulletinUrl } from '../../lib/bulletins'
import { openExternal } from '../../lib/platform'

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
  const open = (b) => (e) => { e.preventDefault(); openExternal(bulletinUrl(b.file_path)) }

  return (
    <section id="bulletin" className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="bg-navy px-4 py-3">
        <h2 className="text-white font-bold text-sm">{t('bulletin.title', 'Bulletin')}</h2>
      </div>
      <a href={bulletinUrl(latest.file_path)} onClick={open(latest)} className="flex items-center gap-3 px-4 py-3 hover:bg-lightbg">
        <DocumentTextIcon className="w-6 h-6 text-gold flex-shrink-0" aria-hidden="true" />
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-semibold text-navy truncate">{latest.title}</span>
          <span className="block text-xs text-gray-500">{t('bulletin.week_of', 'Week of {{date}}', { date: format(parseISO(latest.published_on), 'MMMM d, yyyy') })}</span>
        </span>
        <span className="text-xs font-semibold text-navy">{t('bulletin.read', 'Read')} →</span>
      </a>
      {older.length > 0 && (
        <ul className="border-t border-gray-50 divide-y divide-gray-50">
          {older.map(b => (
            <li key={b.id}>
              <a href={bulletinUrl(b.file_path)} onClick={open(b)} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm text-navy hover:bg-lightbg">
                <span className="truncate">{b.title}</span>
                <span className="text-xs text-gray-500 flex-shrink-0">{format(parseISO(b.published_on), 'MMM d')}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
