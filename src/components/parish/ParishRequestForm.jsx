import { tx } from '../../utils/tx'
import { useId, useState } from 'react'
import { CheckCircleIcon, ShareIcon } from '@heroicons/react/24/outline'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth.jsx'
import { useTranslation } from '../../utils/i18n'
import { US_STATES } from '../../utils/usStates'
import { toast } from '../shared/Toast'

const input = 'w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-navy bg-white'

// Two short forms: a parishioner asking for their parish, or someone who
// works there applying for it. Both reach Admin → Parishes; an application
// has no requested_by, so it isn't counted as a parishioner asking.
const ROLES = [['pastor', 'Pastor'], ['admin', 'Parish admin'], ['clergy', 'Other clergy'], ['staff', 'Parish staff']]

export default function ParishRequestForm({ staff, onClose, onSent }) {
  const { t } = useTranslation('auth')
  const { user, profile } = useAuth()
  const [form, setForm] = useState({ name: '', city: '', state: '', role: 'pastor', email: user?.email ?? '', phone: '' })
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [asked, setAsked] = useState(null) // how many have asked for it, them included
  const [error, setError] = useState('')
  const ids = { name: useId(), city: useId(), state: useId(), role: useId(), email: useId(), phone: useId() }
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))
  const ready = form.name.trim() && form.city.trim() && form.state && (!staff || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()))

  async function submit(e) {
    e.preventDefault()
    if (!ready || sending) return
    setSending(true)
    setError('')
    const { error: err } = await supabase.from('parish_applications').insert({
      parish_name: form.name.trim(),
      city: form.city.trim(),
      state: form.state,
      contact_name: profile?.full_name || null,
      ...(staff ? {
        contact_email: form.email.trim(),
        contact_phone: form.phone.trim() || null,
        applied_by: user?.id ?? null,
        notes: `${ROLES.find(r => r[0] === form.role)[1]}, applying from the app.`,
      } : {
        contact_email: user?.email || 'unknown@getinfold.app',
        requested_by: user?.id ?? null,
        notes: 'Asked for by a parishioner during sign-up.',
      }),
    })
    if (err) { setSending(false); setError(t('auth:onb.request_failed', "Couldn't send that. Please try again.")); return }
    if (staff) { setSending(false); setSent(true); onSent?.(); return }
    const { data: n } = await supabase.rpc('parish_request_count', { p_name: form.name.trim(), p_city: form.city.trim(), p_state: form.state })
    setAsked(typeof n === 'number' ? n : null)
    setSending(false)
    setSent(true)
  }

  // Parishioners asking their own parish is the fastest way in
  async function share() {
    const name = form.name.trim()
    const text = t('auth:onb.share_text', "I'd love for {{name}} to be on the inFold app. I think it would be a great asset for our parish communication.\n\nHere's more about it: https://getinfold.app/parishes", { name })
    try {
      if (navigator.share) { await navigator.share({ title: `${name} on inFold`, text }); return }
      await navigator.clipboard.writeText(text)
      toast.success(t('auth:onb.share_copied', 'Message copied. Paste it in an email or text to your parish office.'))
    } catch { /* closed the share sheet */ }
  }

  if (sent && staff) {
    return (
      <div className="rounded-xl bg-green-50 border border-green-200 p-3 flex gap-2" role="status">
        <CheckCircleIcon className="w-5 h-5 text-green-700 flex-shrink-0" />
        <p className="text-sm text-green-900">
          {t('auth:onb.staff_sent', "Thank you! We'll email {{email}} within 1–2 business days to set up {{name}}. You can keep using inFold in the meantime.", { email: form.email.trim(), name: form.name.trim() })}
        </p>
      </div>
    )
  }

  if (sent) {
    return (
      <div className="rounded-xl bg-green-50 border border-green-200 p-3 space-y-2.5" role="status">
        <div className="flex gap-2">
          <CheckCircleIcon className="w-5 h-5 text-green-700 flex-shrink-0" />
          <div className="text-sm text-green-900 space-y-1">
            <p>{t('auth:onb.request_sent', "Thanks! We'll reach out to {{name}}. When they join inFold, you'll follow them automatically and we'll let you know.", { name: form.name.trim() })}</p>
            {asked > 1 && <p className="font-semibold">{t('auth:onb.request_count', '{{count}} people have asked for this parish so far.', { count: asked })}</p>}
          </div>
        </div>
        <div className="border-t border-green-200 pt-2.5">
          <p className="text-sm font-semibold text-navy">{t('auth:onb.help_faster', 'Help us reach them faster')}</p>
          <p className="text-xs text-gray-600 mt-0.5">{t('auth:onb.help_faster_body', 'A note from a parishioner means the most. Send one to your pastor or parish office.')}</p>
          <button type="button" onClick={share}
            className="mt-2 w-full min-h-[44px] rounded-xl bg-navy text-white text-sm font-bold flex items-center justify-center gap-2">
            <ShareIcon className="w-4 h-4" aria-hidden="true" /> {t('auth:onb.share_btn', 'Send a message to my parish')}
          </button>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="rounded-xl bg-lightbg p-3 space-y-2.5">
      <p className="text-sm text-navy">
        {staff
          ? t('auth:onb.staff_intro', "Tell us about your parish and we'll set it up with you.")
          : t('auth:onb.request_intro', "They're probably not registered with us yet. Tell us which parish, and we'll reach out to them!")}
      </p>
      <div>
        <label htmlFor={ids.name} className="text-xs font-semibold text-gray-600 block mb-1">{t('auth:onb.parish_name', 'Parish name')}</label>
        <input id={ids.name} value={form.name} onChange={set('name')} required maxLength={150} className={input} placeholder={tx('St. Mary Parish')} />
      </div>
      <div className="grid grid-cols-[1fr_6rem] gap-2">
        <div>
          <label htmlFor={ids.city} className="text-xs font-semibold text-gray-600 block mb-1">{t('auth:onb.town_city', 'Town / city')}</label>
          <input id={ids.city} value={form.city} onChange={set('city')} required maxLength={100} className={input} autoComplete="address-level2" />
        </div>
        <div>
          <label htmlFor={ids.state} className="text-xs font-semibold text-gray-600 block mb-1">{t('auth:onb.state', 'State')}</label>
          <select id={ids.state} value={form.state} onChange={set('state')} required className={input}>
            <option value="">—</option>
            {US_STATES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>
      {staff && (
        <>
          <div>
            <label htmlFor={ids.role} className="text-xs font-semibold text-gray-600 block mb-1">{t('auth:onb.staff_role', 'Your role')}</label>
            <select id={ids.role} value={form.role} onChange={set('role')} className={input}>
              {ROLES.map(([k, label]) => <option key={k} value={k}>{t(`auth:onb.role_${k}`, label)}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={ids.email} className="text-xs font-semibold text-gray-600 block mb-1">{t('auth:onb.staff_email', 'Best email to reach you')}</label>
            <input id={ids.email} type="email" value={form.email} onChange={set('email')} required maxLength={254} className={input} autoComplete="email" />
          </div>
          <div>
            <label htmlFor={ids.phone} className="text-xs font-semibold text-gray-600 block mb-1">{t('auth:onb.staff_phone', 'Phone (optional)')}</label>
            <input id={ids.phone} type="tel" value={form.phone} onChange={set('phone')} maxLength={40} className={input} autoComplete="tel" />
          </div>
        </>
      )}
      {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
      <div className="flex gap-2">
        {onClose && (
          <button type="button" onClick={onClose} className="flex-1 text-sm text-gray-600 rounded-xl border border-gray-200 bg-white min-h-[44px]">
            {t('auth:onb.cancel', 'Cancel')}
          </button>
        )}
        <button type="submit" disabled={!ready || sending}
          className="flex-[2] text-sm font-bold text-white bg-navy rounded-xl min-h-[44px] disabled:opacity-50">
          {sending ? t('auth:onb.sending', 'Sending…') : staff ? t('auth:onb.staff_send', 'Send application') : t('auth:onb.send_request', 'Ask them to join')}
        </button>
      </div>
    </form>
  )
}
