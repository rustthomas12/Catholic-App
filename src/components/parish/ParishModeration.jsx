import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { FlagIcon, EyeSlashIcon, ArrowUturnLeftIcon } from '@heroicons/react/24/outline'
import { supabase } from '../../lib/supabase'
import { formatRelativeTime } from '../../utils/dates'
import { toast } from '../shared/Toast'
import LoadingSpinner from '../shared/LoadingSpinner'

// Parish moderation (migration 099). Used by the parish dashboard's
// Moderation tab and by /parish/:id/moderation for appointed moderators.
// Reporters stay anonymous here: reasons and counts only.

function excerpt(text, n = 220) {
  const s = (text || '').trim()
  return s.length > n ? s.slice(0, n).trimEnd() + '…' : s
}

export function FlagQueue({ parishId }) {
  const { t } = useTranslation('parish')
  const [rows, setRows] = useState(null)
  const [hidden, setHidden] = useState([])
  const [busy, setBusy] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const load = useCallback(() => setReloadKey(k => k + 1), [])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      supabase.rpc('parish_flag_queue', { p_parish_id: parishId }),
      supabase.from('posts')
        .select('id, content, created_at, author:profiles!author_id(full_name)')
        .eq('parish_id', parishId).is('group_id', null).is('org_id', null)
        .eq('is_removed', true)
        .order('created_at', { ascending: false }).limit(20),
    ]).then(([{ data, error }, { data: removed }]) => {
      if (cancelled) return
      setRows(error ? [] : (data ?? []))
      setHidden(removed ?? [])
    })
    return () => { cancelled = true }
  }, [parishId, reloadKey])

  async function act(postId, rpc, args, done) {
    setBusy(postId)
    const { error } = await supabase.rpc(rpc, args)
    setBusy(null)
    if (error) { toast.error(error.code === '42501' ? error.message : t('moderation.error', 'Something went wrong. Please try again.')); return }
    toast.success(done)
    load()
  }

  if (rows === null) return <LoadingSpinner />

  return (
    <div className="space-y-6">
      <section>
        <h3 className="font-bold text-navy mb-1 flex items-center gap-2">
          <FlagIcon className="w-4 h-4 text-red-500" /> {t('moderation.reported', 'Reported posts')}
          {rows.length > 0 && <span className="text-xs font-bold bg-red-100 text-red-600 px-2 py-0.5 rounded-full">{rows.length}</span>}
        </h3>
        <p className="text-xs text-gray-500 mb-3">
          {t('moderation.reported_help', 'Hide a post to take it down for everyone, or keep it to close the reports. Who reported it stays private.')}
        </p>
        {rows.length === 0 ? (
          <p className="text-sm text-gray-500 bg-white rounded-2xl border border-gray-100 p-4">{t('moderation.none', 'No open reports. All clear.')}</p>
        ) : (
          <div className="space-y-2">
            {rows.map(r => (
              <div key={r.post_id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="text-sm font-semibold text-navy truncate">{r.author_name || t('moderation.member', 'Parish member')}</p>
                  <span className="text-xs text-gray-500 flex-shrink-0">{formatRelativeTime(r.post_created_at)}</span>
                </div>
                <p className="text-sm text-gray-700 whitespace-pre-line break-words">{excerpt(r.content)}</p>
                {r.image_url && <p className="text-xs text-gray-500 mt-1">{t('moderation.has_photo', '(includes a photo)')}</p>}
                <p className="text-xs text-red-600 mt-2">
                  {t('moderation.report_count', { count: Number(r.flag_count), defaultValue: '{{count}} report(s)' })}: {(r.reasons ?? []).filter(Boolean).join(', ') || t('moderation.no_reason', 'no reason given')}
                </p>
                <div className="flex flex-wrap gap-2 mt-3">
                  <button disabled={busy === r.post_id}
                    onClick={() => act(r.post_id, 'moderate_post', { p_post_id: r.post_id, p_action: 'hide' }, t('moderation.hidden_ok', 'Post hidden'))}
                    className="flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg bg-red-600 text-white disabled:opacity-50">
                    <EyeSlashIcon className="w-4 h-4" /> {t('moderation.hide', 'Hide post')}
                  </button>
                  <button disabled={busy === r.post_id}
                    onClick={() => act(r.post_id, 'dismiss_post_flags', { p_post_id: r.post_id }, t('moderation.kept_ok', 'Reports closed'))}
                    className="text-xs font-semibold px-3 py-2 rounded-lg border border-gray-200 text-gray-700 disabled:opacity-50">
                    {t('moderation.keep', 'Keep post')}
                  </button>
                  <Link to={`/post/${r.post_id}`} className="text-xs font-semibold px-3 py-2 text-navy hover:underline">
                    {t('moderation.open', 'Open')}
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {hidden.length > 0 && (
        <section>
          <h3 className="font-bold text-navy mb-1">{t('moderation.recently_hidden', 'Recently hidden')}</h3>
          <p className="text-xs text-gray-500 mb-3">{t('moderation.recently_hidden_help', 'Restore a post if it was hidden by mistake.')}</p>
          <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
            {hidden.map(p => (
              <div key={p.id} className="flex items-start gap-3 px-4 py-3">
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-navy">{p.author?.full_name || t('moderation.member', 'Parish member')}</p>
                  <p className="text-xs text-gray-500 truncate">{excerpt(p.content, 120)}</p>
                </div>
                <button disabled={busy === p.id}
                  onClick={() => act(p.id, 'moderate_post', { p_post_id: p.id, p_action: 'restore' }, t('moderation.restored_ok', 'Post restored'))}
                  className="flex items-center gap-1 text-xs font-semibold text-navy hover:underline disabled:opacity-50 flex-shrink-0">
                  <ArrowUturnLeftIcon className="w-3.5 h-3.5" /> {t('moderation.restore', 'Restore')}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
