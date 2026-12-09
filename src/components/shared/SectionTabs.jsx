import { tx } from '../../utils/tx'
import { LockClosedIcon } from '@heroicons/react/24/outline'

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
 */
export default function SectionTabs({ tabs, active, onChange, isLocked, label = tx('Sections'), className = '' }) {
  return (
    <nav aria-label={label} className={`bg-white border-b border-gray-100 ${className}`}>
      <div role="tablist" className="max-w-4xl mx-auto grid grid-cols-[repeat(auto-fill,minmax(6.75rem,1fr))] sm:flex sm:flex-wrap gap-2 px-4 py-3">
        {tabs.map(({ id, label: text, Icon }) => {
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
      </div>
    </nav>
  )
}
