import { PencilIcon, TrashIcon } from '@heroicons/react/24/outline'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'
import { toast } from '../shared/Toast'
import ConfirmDeleteButton from '../shared/ConfirmDeleteButton'
import { isEventOver } from '../../utils/events'

// Edit and Delete for whoever runs the event
export default function EventAdminActions({ event, onEdit, onDeleted }) {
  const { t } = useTranslation('groups')
  async function remove() {
    // RLS turns a refused delete into 0 rows rather than an error
    const { data, error } = await supabase.from('events').delete().eq('id', event.id).select('id')
    if (error || !data?.length) { toast.error(t('event_delete_failed')); return }
    toast.success(t('event_deleted'))
    onDeleted?.()
  }
  const btn = 'w-11 h-11 flex items-center justify-center rounded-full'
  return (
    <div className="flex flex-shrink-0 -mr-2 -mt-2">
      <button type="button" onClick={onEdit} aria-label={`${t('event_edit')}: ${event.title}`} className={`${btn} text-navy hover:bg-lightbg`}>
        <PencilIcon className="w-5 h-5" />
      </button>
      <ConfirmDeleteButton
        title={t('event_delete_title')}
        message={isEventOver(event) ? t('event_delete_past_body') : t('event_delete_body')}
        aria-label={`${t('event_delete')}: ${event.title}`}
        onConfirm={remove}
        className={`${btn} text-red-600 hover:bg-red-50`}
      >
        <TrashIcon className="w-5 h-5" />
      </ConfirmDeleteButton>
    </div>
  )
}
