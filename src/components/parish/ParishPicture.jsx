import { BuildingLibraryIcon } from '@heroicons/react/24/outline'

// The parish's picture, or the church icon when it has none.
// className: size, corners and the icon's background
export default function ParishPicture({ src, className = '', iconClass = 'w-5 h-5 text-navy', icon: Icon = BuildingLibraryIcon }) { // eslint-disable-line no-unused-vars -- JSX tag
  return (
    <span className={`flex items-center justify-center flex-shrink-0 overflow-hidden ${className}`}>
      {src ? <img src={src} alt="" decoding="async" className="w-full h-full object-cover" /> : <Icon className={iconClass} aria-hidden="true" />}
    </span>
  )
}
