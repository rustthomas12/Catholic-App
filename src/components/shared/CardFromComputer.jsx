import { tx } from '../../utils/tx'
import { ComputerDesktopIcon } from '@heroicons/react/24/outline'
import { isNative } from '../../lib/platform'

/**
 * Shown instead of "Add a card" / "Manage subscription" where cards can't be
 * entered (see canEnterCard). Nothing in the iOS / Android apps: store rules
 * don't let the apps point people to pay elsewhere.
 */
export default function CardFromComputer({ action = 'add a card', className = '' }) {
  if (isNative) return null
  return (
    <p className={`flex items-start gap-2 text-xs text-gray-600 ${className}`}>
      <ComputerDesktopIcon className="w-4 h-4 flex-shrink-0 mt-0.5 text-gray-500" aria-hidden="true" />
      <span>
        {tx('To')}{' '}{action}{tx(', sign in at')}{' '}<strong>app.getinfold.app</strong>{' '}{tx('on a computer and open Billing. Cards can only be added from a computer.')}
      </span>
    </p>
  )
}
