import { useEffect, useState } from 'react'
import { useTranslation } from '../utils/i18n'
import { nextFromSchedule, describeNext } from '../utils/massTimes'

/** "Today 5:00 PM" in the person's language */
export function useNextLabel(schedule) {
  const { t, i18n } = useTranslation('parish')
  const [now, setNow] = useState(() => new Date())
  // Keep it right while the screen stays open
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(id)
  }, [])
  const d = describeNext(nextFromSchedule(schedule, now), now, i18n.language)
  if (!d) return null
  const when = d.when === 'today' ? t('parish:next.today', 'Today')
    : d.when === 'tomorrow' ? t('parish:next.tomorrow', 'Tomorrow')
    : d.when.charAt(0).toUpperCase() + d.when.slice(1)
  return `${when} ${d.time}`
}

