import { tx } from '../../utils/tx'
import { useDialog } from '../../hooks/useDialog'
import { XMarkIcon } from '@heroicons/react/24/outline'

// Full-width bottom sheet on phones, centered dialog from md up
const sizeMap = {
  sm: 'md:max-w-sm',
  md: 'md:max-w-md',
  lg: 'md:max-w-lg',
  full: 'md:max-w-full',
}

export default function Modal({ isOpen, onClose, title, size = 'md', children }) {
  const dialogRef = useDialog(isOpen, onClose)

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-navy bg-opacity-50 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Panel */}
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={[
          'relative w-full bg-white outline-none',
          // Mobile: sheet from bottom
          'rounded-t-2xl md:rounded-xl',
          // Desktop: constrained width
          sizeMap[size] ?? sizeMap.md,
          'max-h-[90vh] overflow-y-auto overscroll-contain safe-bottom',
          'shadow-xl',
          // Animate
          'animate-[slideUp_0.2s_ease-out]',
        ].join(' ')}
      >
        {/* Drag handle (mobile) */}
        <div className="md:hidden flex justify-center pt-3 pb-1">
          <div className="w-10 h-1 rounded-full bg-gray-300" />
        </div>

        {/* Header */}
        {title && (
          <div className="flex items-center justify-between px-4 py-1.5 border-b border-gray-100">
            <h2 className="text-lg font-semibold text-navy">{title}</h2>
            <button
              onClick={onClose}
              className="w-11 h-11 -mr-2 flex items-center justify-center rounded-full text-gray-500 hover:text-navy hover:bg-lightbg transition-colors"
              aria-label={tx('Close')}
            >
              <XMarkIcon className="w-5 h-5" />
            </button>
          </div>
        )}

        <div className="p-4">{children}</div>
      </div>

      <style>{`
        @keyframes slideUp {
          from { transform: translateY(40px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
      `}</style>
    </div>
  )
}
