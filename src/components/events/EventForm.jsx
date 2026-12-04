import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth.jsx'
import { toast } from '../shared/Toast'
import { friendlyError } from '../../utils/errors'
import { toLocalInput } from '../../utils/events'

// Create an event, or edit one. Parish, group and organization events all use it.
// target: { parish_id } | { group_id } | { org_id } (new events)
export default function EventForm({ target, event = null, onSaved, onCancel }) {
  const { t } = useTranslation(['groups', 'common'])
  const { user } = useAuth()
  const [form, setForm] = useState({
    title: event?.title ?? '',
    description: event?.description ?? '',
    start_time: toLocalInput(event?.start_time),
    end_time: toLocalInput(event?.end_time),
    location: event?.location ?? '',
  })
  const [saving, setSaving] = useState(false)
  const set = (k, max) => (e) => setForm(f => ({ ...f, [k]: max ? e.target.value.slice(0, max) : e.target.value }))

  async function submit(e) {
    e.preventDefault()
    if (!form.title.trim() || !form.start_time || saving) return
    if (form.end_time && new Date(form.end_time) < new Date(form.start_time)) {
      toast.error(t('groups:event_end_before_start'))
      return
    }
    setSaving(true)
    const row = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      start_time: new Date(form.start_time).toISOString(),
      end_time: form.end_time ? new Date(form.end_time).toISOString() : null,
      location: form.location.trim() || null,
    }
    // Unchanged times keep their stored value (the field has no seconds)
    if (event) for (const k of ['start_time', 'end_time']) if (form[k] === toLocalInput(event[k])) delete row[k]
    const { data, error } = event
      ? await supabase.from('events').update(row).eq('id', event.id).select('id')
      : await supabase.from('events').insert({ ...target, ...row, creator_id: user.id }).select('id')
    setSaving(false)
    // RLS turns a refused change into 0 rows rather than an error
    if (error || !data?.length) {
      toast.error(friendlyError(error, t(event ? 'groups:event_save_failed' : 'groups:event_create_failed')))
      return
    }
    toast.success(t(event ? 'groups:event_saved' : 'groups:event_created'))
    onSaved?.()
  }

  const field = 'w-full border border-gray-200 rounded-xl px-3 py-2 text-sm text-navy focus:outline-none focus:border-navy'
  return (
    <form onSubmit={submit} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3 text-left">
      <h3 className="font-bold text-navy text-sm">{t(event ? 'groups:event_edit' : 'groups:new_event')}</h3>
      <input className={field} placeholder={t('groups:event_title')} aria-label={t('groups:event_title')} value={form.title} onChange={set('title', 120)} required />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="text-xs text-gray-500">{t('groups:event_starts')}
          <input type="datetime-local" className={field} value={form.start_time} onChange={set('start_time')} required />
        </label>
        <label className="text-xs text-gray-500">{t('groups:event_ends')}
          <input type="datetime-local" className={field} value={form.end_time} min={form.start_time || undefined} onChange={set('end_time')} />
        </label>
      </div>
      <input className={field} placeholder={t('groups:event_location')} aria-label={t('groups:event_location')} value={form.location} onChange={set('location', 200)} />
      <textarea className={field} rows={4} placeholder={t('groups:event_description')} aria-label={t('groups:event_description')} value={form.description} onChange={set('description', 5000)} />
      {event && <p className="text-xs text-gray-500">{t('groups:event_edit_note')}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-navy min-h-[44px]">
          {t('common:actions.cancel')}
        </button>
        <button type="submit" disabled={saving || !form.title.trim() || !form.start_time}
          className="px-4 py-2 text-sm font-semibold bg-navy text-white rounded-lg disabled:opacity-40 min-h-[44px]">
          {event ? t('common:actions.save') : t('groups:event_create')}
        </button>
      </div>
    </form>
  )
}
