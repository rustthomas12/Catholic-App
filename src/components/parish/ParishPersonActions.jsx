import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NoSymbolIcon, SpeakerXMarkIcon } from '@heroicons/react/24/outline'
import { supabase } from '../../lib/supabase'
import { toast } from '../shared/Toast'
import Modal from '../shared/Modal'

// The parish team's actions on a person, from a post or comment's menu:
// mute (can't post or comment in the parish, migration 147) or block from
// the parish (migration 113). Parish Admin -> Parishioners lists both.
export default function ParishPersonActions({ parishId, person, onClose }) {
  const { t } = useTranslation(['parish', 'common'])
  const [confirm, setConfirm] = useState(null) // 'mute' | 'block'
  const [busy, setBusy] = useState(false)
  const name = person?.full_name || t('people.someone')

  function close() {
    if (busy) return
    setConfirm(null)
    onClose()
  }

  async function act() {
    setBusy(true)
    const { error } = await supabase.rpc(confirm === 'mute' ? 'mute_in_parish' : 'block_from_parish',
      { p_parish_id: parishId, p_user_id: person.id })
    setBusy(false)
    if (error) {
      // The team can't be muted or blocked: the server says so in words
      toast.error(['P0001', '22023'].includes(error.code) ? error.message : t('common:status.error'))
      return
    }
    toast.success(t(`people.${confirm}_done`, { name }))
    setConfirm(null)
    onClose()
  }

  const option = 'w-full flex items-center gap-3 px-4 min-h-[52px] text-base text-left'
  return (
    <Modal isOpen={!!person} onClose={close} size="sm"
      title={confirm ? t(`people.${confirm}_title`, { name }) : name}>
      {!confirm ? (
        <div className="-mx-4 -my-2">
          <button type="button" onClick={() => setConfirm('mute')} className={`${option} text-navy hover:bg-lightbg`}>
            <SpeakerXMarkIcon className="w-5 h-5" /> {t('people.mute')}
          </button>
          <button type="button" onClick={() => setConfirm('block')} className={`${option} text-red-600 hover:bg-red-50`}>
            <NoSymbolIcon className="w-5 h-5" /> {t('people.block')}
          </button>
        </div>
      ) : (
        <>
          <p className="text-sm text-gray-700 mb-4">{t(`people.${confirm}_body`)}</p>
          <div className="flex gap-3">
            <button type="button" disabled={busy} onClick={() => setConfirm(null)} className="flex-1 min-h-[44px] border border-gray-200 rounded-xl text-sm font-semibold text-gray-600">{t('common:actions.cancel')}</button>
            <button type="button" disabled={busy} onClick={act}
              className="flex-1 min-h-[44px] text-white rounded-xl text-sm font-semibold disabled:opacity-60 bg-red-600">
              {t(`people.${confirm}`)}
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}
