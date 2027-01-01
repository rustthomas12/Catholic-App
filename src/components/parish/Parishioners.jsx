import { useCallback, useEffect, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { useTranslation } from 'react-i18next'
import { EllipsisVerticalIcon, NoSymbolIcon, SpeakerXMarkIcon, UserPlusIcon, UserMinusIcon } from '@heroicons/react/24/outline'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth.jsx'
import { friendlyError } from '../../utils/errors'
import { saveTextFile } from '../../lib/saveFile'
import { toast } from '../shared/Toast'
import Modal from '../shared/Modal'
import LoadingSpinner from '../shared/LoadingSpinner'

const PAGE = 1000 // the most the server returns at once
const SHOWN = 100 // rows on screen before "Show more"

async function loadEveryone(parishId) {
  const all = []
  for (;;) {
    const { data, error } = await supabase.rpc('parish_people', { p_parish_id: parishId }).range(all.length, all.length + PAGE - 1)
    if (error) throw error
    all.push(...data)
    if (data.length < PAGE) return all
  }
}

// Dashboard → Parishioners: everyone who follows the parish, its staff, and
// the people muted (147) or blocked (113)
export default function Parishioners({ parishId, adminRole }) {
  const { t } = useTranslation(['parish', 'common'])
  const { user } = useAuth()
  const [people, setPeople] = useState([])
  const [blocked, setBlocked] = useState([])
  const [muted, setMuted] = useState([]) // user_ids
  const [status, setStatus] = useState('loading') // loading | ready | failed
  const [search, setSearch] = useState('')
  const [shown, setShown] = useState(SHOWN)
  const [chosen, setChosen] = useState(null) // whose options are open
  const [confirm, setConfirm] = useState(null) // 'mute' | 'block' | 'staff' | 'unstaff'
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      // People blocked from the parish (migration 113)
      const [everyone, { data: bans }, { data: mutes }] = await Promise.all([
        loadEveryone(parishId),
        supabase.from('parish_bans').select('user_id, created_at').eq('parish_id', parishId).order('created_at', { ascending: false }),
        supabase.from('parish_mutes').select('user_id').eq('parish_id', parishId),
      ])
      setMuted((mutes ?? []).map(m => m.user_id))
      let names = {}
      if (bans?.length) {
        const { data } = await supabase.from('profiles').select('id, full_name').in('id', bans.slice(0, 200).map(b => b.user_id))
        names = Object.fromEntries((data ?? []).map(p => [p.id, p.full_name]))
      }
      setBlocked((bans ?? []).map(b => ({ ...b, full_name: names[b.user_id] ?? t('people.former') })))
      setPeople(everyone)
      setStatus('ready')
    } catch {
      setStatus(s => s === 'ready' ? s : 'failed')
    }
  }, [parishId, t])
  useEffect(() => { load() }, [load])

  const close = () => { setChosen(null); setConfirm(null) }
  const nameOf = (p) => p?.full_name || t('people.someone')

  async function act() {
    setBusy(true)
    const { error } = confirm === 'block' || confirm === 'mute'
      ? await supabase.rpc(confirm === 'mute' ? 'mute_in_parish' : 'block_from_parish', { p_parish_id: parishId, p_user_id: chosen.user_id })
      : await supabase.rpc('set_parish_staff', { p_parish_id: parishId, p_user_id: chosen.user_id, p_on: confirm === 'staff' })
    setBusy(false)
    if (error) { toast.error(friendlyError(error, t('common:status.error'))); return }
    toast.success(t(`people.${confirm}_done`, { name: nameOf(chosen) }))
    close()
    load()
  }

  async function unmute(p) {
    const { error } = await supabase.rpc('unmute_in_parish', { p_parish_id: parishId, p_user_id: p.user_id })
    if (error) { toast.error(t('common:status.error')); return }
    toast.success(t('people.unmuted', { name: nameOf(p) }))
    load()
  }

  async function unblock(b) {
    const { error } = await supabase.rpc('unblock_from_parish', { p_parish_id: parishId, p_user_id: b.user_id })
    if (error) { toast.error(t('common:status.error')); return }
    toast.success(t('people.unblocked', { name: b.full_name }))
    load()
  }

  const q = search.trim().toLowerCase()
  const found = q ? people.filter(p => p.full_name?.toLowerCase().includes(q)) : people

  function exportCsv() {
    const cell = (v) => {
      const s = String(v ?? '')
      // A name starting with = + - @ would run as a formula in a spreadsheet
      return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`
    }
    const rows = [['name', 'vocation', 'role', 'joined'].map(k => t(`people.csv_${k}`)),
      ...people.map(p => [p.full_name, p.vocation_state ? t(`people.voc_${p.vocation_state}`) : '', t(`people.role_${p.role ?? 'member'}`), format(parseISO(p.joined_at), 'yyyy-MM-dd')])]
    saveTextFile(`parishioners-${format(new Date(), 'yyyy-MM-dd')}.csv`, rows.map(r => r.map(cell).join(',')).join('\n'), 'text/csv')
  }

  if (status === 'loading') return <LoadingSpinner />
  if (status === 'failed') {
    return (
      <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center">
        <p className="text-gray-600 text-sm mb-3">{t('people.load_failed')}</p>
        <button type="button" onClick={() => { setStatus('loading'); load() }} className="bg-navy text-white text-sm font-semibold px-4 min-h-[44px] rounded-xl">{t('common:eventpage.retry')}</button>
      </div>
    )
  }

  const canStaff = adminRole === 'admin'
  const option = 'w-full flex items-center gap-3 px-4 min-h-[52px] text-base text-left'
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-x-3 gap-y-2 flex-wrap">
        <h2 className="font-bold text-navy">{t('people.title')} ({people.length})</h2>
        {people.length > 0 && (
          <button type="button" onClick={exportCsv} className="text-sm font-semibold text-navy border border-navy/20 px-3 min-h-[40px] rounded-xl hover:bg-navy/5">
            {t('people.export')}
          </button>
        )}
        <input type="search" value={search} onChange={e => { setSearch(e.target.value); setShown(SHOWN) }}
          placeholder={t('people.search')} aria-label={t('people.search')}
          className="w-full border border-gray-200 rounded-xl px-3 min-h-[44px] text-sm text-navy focus:outline-none focus:border-navy" />
      </div>
      {canStaff && <p className="text-xs text-gray-600">{t('people.staff_hint')}</p>}

      {found.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center">
          <p className="text-gray-500 text-sm">{q ? t('people.no_results') : t('people.none')}</p>
        </div>
      ) : (
        <ul className="bg-white rounded-2xl border border-gray-100 shadow-sm divide-y divide-gray-50 overflow-hidden">
          {found.slice(0, shown).map(p => {
            const canAct = p.role !== 'admin' && p.user_id !== user?.id && (!p.role || canStaff)
            return (
              <li key={p.user_id} className="pl-4 pr-2 py-2 min-h-[56px] flex items-center gap-3">
                <div aria-hidden="true" className="w-8 h-8 rounded-full bg-navy/10 flex items-center justify-center text-xs font-bold text-navy flex-shrink-0">
                  {p.full_name?.[0] ?? '?'}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-navy break-words">{nameOf(p)}</p>
                  <p className="text-xs text-gray-600">
                    {[p.role && t(`people.role_${p.role}`), muted.includes(p.user_id) && t('people.muted'), p.is_verified_clergy && t('people.clergy'),
                      p.vocation_state && t(`people.voc_${p.vocation_state}`), format(parseISO(p.joined_at), 'MMM yyyy')].filter(Boolean).join(' · ')}
                  </p>
                </div>
                {canAct && (
                  <button type="button" onClick={() => setChosen(p)} aria-haspopup="dialog" aria-label={t('people.options_for', { name: nameOf(p) })}
                    className="w-11 h-11 flex items-center justify-center rounded-full text-gray-600 hover:bg-lightbg flex-shrink-0">
                    <EllipsisVerticalIcon className="w-5 h-5" />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {found.length > shown && (
        <button type="button" onClick={() => setShown(n => n + SHOWN)} className="block mx-auto px-4 min-h-[44px] text-sm font-semibold text-navy hover:underline">
          {t('people.more', { count: found.length - shown })}
        </button>
      )}

      {muted.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-navy">{t('people.muted')} ({muted.length})</h3>
          <p className="text-xs text-gray-600">{t('people.muted_hint')}</p>
          <ul className="bg-white rounded-2xl border border-gray-100 shadow-sm divide-y divide-gray-50 overflow-hidden">
            {muted.map(id => {
              const p = people.find(x => x.user_id === id) ?? { user_id: id }
              return (
                <li key={id} className="px-4 py-2 flex items-center gap-3">
                  <p className="flex-1 min-w-0 text-sm text-navy break-words">{p.full_name ?? t('people.former')}</p>
                  <button type="button" onClick={() => unmute(p)}
                    className="text-sm font-semibold text-navy border border-navy/20 px-3 min-h-[40px] rounded-xl hover:bg-navy/5 flex-shrink-0">
                    {t('people.unmute')}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {blocked.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-navy">{t('people.blocked')} ({blocked.length})</h3>
          <p className="text-xs text-gray-600">{t('people.blocked_hint')}</p>
          <ul className="bg-white rounded-2xl border border-gray-100 shadow-sm divide-y divide-gray-50 overflow-hidden">
            {blocked.map(b => (
              <li key={b.user_id} className="px-4 py-2 flex items-center gap-3">
                <p className="flex-1 min-w-0 text-sm text-navy break-words">{b.full_name}</p>
                <button type="button" onClick={() => unblock(b)}
                  className="text-sm font-semibold text-navy border border-navy/20 px-3 min-h-[40px] rounded-xl hover:bg-navy/5 flex-shrink-0">
                  {t('people.unblock')}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Modal isOpen={!!chosen} onClose={() => !busy && close()} size="sm"
        title={confirm ? t(`people.${confirm}_title`, { name: nameOf(chosen) }) : nameOf(chosen)}>
        {!confirm ? (
          <div className="-mx-4 -my-2">
            {canStaff && (chosen?.role === 'staff' ? (
              <button type="button" onClick={() => setConfirm('unstaff')} className={`${option} text-navy hover:bg-lightbg`}><UserMinusIcon className="w-5 h-5" /> {t('people.unstaff')}</button>
            ) : (
              <button type="button" onClick={() => setConfirm('staff')} className={`${option} text-navy hover:bg-lightbg`}><UserPlusIcon className="w-5 h-5" /> {t('people.staff')}</button>
            ))}
            {!chosen?.role && (muted.includes(chosen?.user_id) ? (
              <button type="button" onClick={() => { const p = chosen; close(); unmute(p) }} className={`${option} text-navy hover:bg-lightbg`}><SpeakerXMarkIcon className="w-5 h-5" /> {t('people.unmute')}</button>
            ) : (
              <button type="button" onClick={() => setConfirm('mute')} className={`${option} text-navy hover:bg-lightbg`}><SpeakerXMarkIcon className="w-5 h-5" /> {t('people.mute')}</button>
            ))}
            {!chosen?.role && (
              <button type="button" onClick={() => setConfirm('block')} className={`${option} text-red-600 hover:bg-red-50`}><NoSymbolIcon className="w-5 h-5" /> {t('people.block')}</button>
            )}
          </div>
        ) : (
          <>
            <p className="text-sm text-gray-700 mb-4">{t(`people.${confirm}_body`)}</p>
            <div className="flex gap-3">
              <button type="button" disabled={busy} onClick={() => setConfirm(null)} className="flex-1 min-h-[44px] border border-gray-200 rounded-xl text-sm font-semibold text-gray-600">{t('common:actions.cancel')}</button>
              <button type="button" disabled={busy} onClick={act}
                className={`flex-1 min-h-[44px] text-white rounded-xl text-sm font-semibold disabled:opacity-60 ${confirm === 'staff' ? 'bg-navy' : 'bg-red-600'}`}>
                {t(`people.${confirm}`)}
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  )
}
