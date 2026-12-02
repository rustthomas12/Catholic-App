import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { toast } from '../shared/Toast'
import { publicOrigin } from '../../lib/platform'

// The code parishioners enter when they join inFold (migration 121).
// Shown on the parish dashboard and in Admin → Parishes.
export default function ParishJoinCode({ parishId, parishName, compact = false }) {
  const [code, setCode] = useState(null)

  useEffect(() => {
    let live = true
    supabase.from('parishes').select('join_code').eq('id', parishId).maybeSingle()
      .then(({ data }) => { if (live) setCode(data?.join_code ?? null) })
    return () => { live = false }
  }, [parishId])

  if (!code) return null

  const invite = `Join ${parishName || 'our parish'} on inFold! Sign up here and you'll land right in our parish: ${publicOrigin()}/signup?code=${code}\n\nUsing the app? Enter parish code ${code} when you sign up.`

  async function copy(text, what) {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(`${what} copied`)
    } catch {
      toast.error('Copy failed. Select the text and copy it instead.')
    }
  }

  if (compact) {
    return (
      <span className="inline-flex items-center gap-2 text-sm">
        <span className="text-gray-500">Join code</span>
        <button type="button" onClick={() => copy(code, 'Code')} title="Copy code"
          className="font-mono font-bold tracking-widest text-navy bg-lightbg rounded-lg px-2 py-0.5 hover:bg-gold/20">
          {code}
        </button>
      </span>
    )
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex flex-wrap items-center gap-4">
      <div className="flex-1 min-w-[14rem]">
        <h2 className="font-bold text-navy text-sm">Parish join code</h2>
        <p className="text-xs text-gray-500 mt-0.5">
          Put this in the bulletin or announce it at Mass. New parishioners enter it when they sign up and land straight in your parish.
        </p>
      </div>
      <p className="font-mono text-2xl font-bold tracking-[0.3em] text-navy select-all" aria-label={`Join code ${code.split('').join(' ')}`}>{code}</p>
      <div className="flex gap-2 w-full sm:w-auto">
        <button type="button" onClick={() => copy(code, 'Code')}
          className="flex-1 sm:flex-none text-sm font-semibold border border-gray-200 rounded-xl px-3 py-2 hover:border-navy min-h-[40px]">
          Copy code
        </button>
        <button type="button" onClick={() => copy(invite, 'Invite message')}
          className="flex-1 sm:flex-none text-sm font-semibold bg-navy text-white rounded-xl px-3 py-2 hover:bg-navy/90 min-h-[40px]">
          Copy invite message
        </button>
      </div>
    </div>
  )
}
