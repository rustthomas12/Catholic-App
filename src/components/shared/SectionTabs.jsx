import { useState } from 'react'
import { tx } from '../../utils/tx'
import { LockClosedIcon, ChevronDownIcon, ChevronUpIcon } from '@heroicons/react/24/outline'
import useMediaQuery from '../../hooks/useMediaQuery'
import { useTourActive } from '../../lib/tour'

/**
 * Section switcher for the parish and organization dashboards. The sections
 * wrap onto several lines instead of scrolling sideways, so every one of
 * them is visible on a phone (a sideways strip hid most of them). Phones get
 * a compact grid without icons, to leave room for the section itself.
 *
 *   tabs:      [{ id, label, Icon }]
 *   active:    current id
 *   onChange:  (id) => void
 *   isLocked:  optional (id) => boolean — shows a lock (pending verification)
 *   primary:   optional ids shown on phones; the rest sit behind "More"
 *              (all show on wider screens, during the tour, and when the
 *              open section is one of the rest)
 */
export default function SectionTabs({ tabs, active, onChange, isLocked, primary, label = tx('Sections'), className = '' }) {
  const wide = useMediaQuery('(min-width: 640px)')
  const touring = useTourActive()
  const [more, setMore] = useState(false)
  const canCollapse = !!primary?.length && !wide && !touring && primary.includes(active)
  const shown = canCollapse && !more ? tabs.filter(t => primary.includes(t.id)) : tabs
  return (
    <nav aria-label={label} className={`bg-white border-b border-gray-100 ${className}`}>
      <div role="tablist" className="max-w-4xl mx-auto grid grid-cols-[repeat(auto-fill,minmax(6.75rem,1fr))] sm:flex sm:flex-wrap gap-2 px-4 py-3">
        {shown.map(({ id, label: text, Icon }) => {
          const selected = active === id
          const locked = isLocked?.(id)
          return (
            <button
              key={id}
              type="button"
              role="tab"
              data-tour={`tab-${id}`}
              aria-selected={selected}
              onClick={() => onChange(id)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl sm:rounded-full px-1 sm:px-3 min-h-[40px] text-xs sm:text-sm leading-tight font-semibold border transition-colors ${
                selected
                  ? 'bg-navy text-white border-navy'
                  : 'bg-white text-navy border-gray-200 hover:border-navy/40'
              }`}
            >
              {Icon && <Icon className={`hidden sm:block w-4 h-4 ${selected ? 'text-gold' : 'text-gray-500'}`} aria-hidden="true" />}
              {text}
              {locked && <LockClosedIcon className="w-3.5 h-3.5 opacity-70" aria-label={tx('Unlocks after verification')} />}
            </button>
          )
        })}
        {canCollapse && (
          <button type="button" onClick={() => setMore(m => !m)} aria-expanded={more}
            className="inline-flex items-center justify-center gap-1 rounded-xl px-1 min-h-[40px] text-xs leading-tight font-semibold border border-dashed border-gray-300 text-gray-600 hover:border-navy/40">
            {more ? tx('Fewer') : tx('More')}
            {more ? <ChevronUpIcon className="w-3.5 h-3.5" aria-hidden="true" /> : <ChevronDownIcon className="w-3.5 h-3.5" aria-hidden="true" />}
          </button>
        )}
      </div>
    </nav>
  )
}
