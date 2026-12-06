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

/**
 * On the plan screens (website only): plans are paid for on a computer.
 * The free trial starts on any device with no card. Testers asked for this
 * to be unmistakable. Never shown in the phone apps (store rules).
 */
export function PlanFromComputer({ kind = 'organization', className = '' }) {
  if (isNative) return null
  return (
    <div role="note" className={`flex items-start gap-3 rounded-xl border border-navy/15 bg-navy/[0.04] p-3 text-left ${className}`}>
      <ComputerDesktopIcon className="w-6 h-6 flex-shrink-0 text-navy" aria-hidden="true" />
      <div className="text-sm text-gray-700">
        <p className="font-bold text-navy">
          {kind === 'parish' ? tx('Parish plans are paid for on a computer') : tx('Organization plans are paid for on a computer')}
        </p>
        <p className="mt-0.5">
          {tx('You can start the free trial on any device, with no card. To keep the plan after the trial, sign in at')}{' '}
          <strong>app.getinfold.app</strong>{' '}{tx('on a laptop or desktop computer and add a card under Billing. Cards can’t be added on a phone or tablet.')}
        </p>
      </div>
    </div>
  )
}
