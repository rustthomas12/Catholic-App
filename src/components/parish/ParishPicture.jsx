import { BuildingLibraryIcon } from '@heroicons/react/24/outline'

// The parish's picture, or the church icon when it has none.
// className: size, corners and the icon's background
// logo: show the whole picture on white (wide logos would be cropped)
export default function ParishPicture({ src, className = '', iconClass = 'w-5 h-5 text-navy', icon: Icon = BuildingLibraryIcon, logo = false }) { // eslint-disable-line no-unused-vars -- JSX tag
  return (
    <span className={`flex items-center justify-center flex-shrink-0 overflow-hidden ${className} ${src && logo ? '!bg-white border border-gray-100' : ''}`}>
      {src ? <img src={src} alt="" decoding="async" className={`w-full h-full ${logo ? 'object-contain p-0.5' : 'object-cover'}`} /> : <Icon className={iconClass} aria-hidden="true" />}
    </span>
  )
}
