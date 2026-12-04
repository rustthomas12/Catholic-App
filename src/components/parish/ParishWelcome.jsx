import LinkedText from '../shared/LinkedText'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { XMarkIcon, BuildingLibraryIcon } from '@heroicons/react/24/outline'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth.jsx'

// The parish's welcome message (parishes.welcome_message, migration 117),
// written by the parish team in Settings. People who follow the parish see
// it as a card at the top of their feed until they close it.

const key = (userId, parishId) => `infold-welcome-dismissed-${userId}-${parishId}`
function isDismissed(userId, parishId) {
  try { return localStorage.getItem(key(userId, parishId)) === '1' } catch { return false }
}
function dismiss(userId, parishId) {
  try { localStorage.setItem(key(userId, parishId), '1') } catch { /* private mode */ }
}

function Card({ parish, onClose, showLink, className = '' }) {
  const { t } = useTranslation('parish')
  return (
    <section className={`relative rounded-2xl border border-gold/40 bg-white shadow-sm p-4 pr-12 ${className}`}
      aria-label={t('welcome.label', 'Welcome from {{parish}}', { parish: parish.name })}>
      <button type="button" onClick={onClose} aria-label={t('welcome.close', 'Close welcome message')}
        className="absolute top-2 right-2 w-10 h-10 flex items-center justify-center text-gray-400 hover:text-navy">
        <XMarkIcon className="w-5 h-5" />
      </button>
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gold">
        <BuildingLibraryIcon className="w-4 h-4" aria-hidden="true" />
        {t('welcome.kicker', 'Welcome from {{parish}}', { parish: parish.name })}
      </p>
      <p className="mt-2 text-sm text-navy whitespace-pre-line leading-relaxed"><LinkedText>{parish.welcome_message}</LinkedText></p>
      {showLink && (
        <Link to={`/parish/${parish.id}`} className="mt-2 inline-block text-sm font-semibold text-navy underline underline-offset-2">
          {t('welcome.visit', 'Visit the parish page')}
        </Link>
      )}
    </section>
  )
}

/** On the parish page (shown only to followers by the caller). */
export function ParishWelcomeCard({ parish, className }) {
  const { user } = useAuth()
  const [closed, setClosed] = useState(() => !user?.id || !parish?.id || isDismissed(user?.id, parish?.id))
  if (closed || !parish?.welcome_message?.trim()) return null
  return <Card parish={parish} className={className} onClose={() => { dismiss(user.id, parish.id); setClosed(true) }} />
}

/** On Home: the first not-yet-closed welcome among the parishes you follow. */
export function HomeParishWelcome({ parishIds }) {
  const { user } = useAuth()
  const [parish, setParish] = useState(null)
  const ids = (parishIds ?? []).filter(Boolean).join(',')

  useEffect(() => {
    if (!user?.id || !ids) return
    const open = ids.split(',').filter(id => !isDismissed(user.id, id))
    if (!open.length) return
    let cancelled = false
    supabase.from('parishes').select('id, name, welcome_message').in('id', open).not('welcome_message', 'is', null)
      .then(({ data }) => {
        if (cancelled) return
        // Keep the order of your parishes (home parish first)
        const byId = Object.fromEntries((data ?? []).filter(p => p.welcome_message?.trim()).map(p => [p.id, p]))
        setParish(open.map(id => byId[id]).find(Boolean) ?? null)
      })
    return () => { cancelled = true }
  }, [user?.id, ids])

  if (!parish) return null
  return <Card parish={parish} showLink className="mx-4 mt-3" onClose={() => { dismiss(user.id, parish.id); setParish(null) }} />
}
