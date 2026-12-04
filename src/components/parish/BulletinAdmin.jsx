import { tx } from '../../utils/tx'
import { useCallback, useEffect, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { DocumentArrowUpIcon, DocumentTextIcon, TrashIcon } from '@heroicons/react/24/outline'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth.jsx'
import { listBulletins, uploadBulletin, deleteBulletin, bulletinUrl } from '../../lib/bulletins'
import { toast } from '../shared/Toast'
import ConfirmDeleteButton from '../shared/ConfirmDeleteButton'

// Parish dashboard → Bulletin: upload this week's bulletin PDF. It shows on
// the parish page, and (optionally) an announcement tells followers it's up.
export default function BulletinAdmin({ parishId, parish }) {
  const { user } = useAuth()
  const [bulletins, setBulletins] = useState([])
  const [loading, setLoading] = useState(true)
  const [file, setFile] = useState(null)
  const [title, setTitle] = useState('')
  const [publishedOn, setPublishedOn] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const [announce, setAnnounce] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const { bulletins: list } = await listBulletins(parishId, 20)
    setBulletins(list)
    setLoading(false)
  }, [parishId])
  useEffect(() => { load() }, [load])

  function pick(e) {
    const f = e.target.files?.[0]
    e.target.value = ''
    setError('')
    if (!f) return
    if (f.type !== 'application/pdf') { setError(tx('Please choose a PDF file.')); return }
    setFile(f)
    if (!title) setTitle(`Bulletin for ${format(parseISO(publishedOn), 'MMMM d, yyyy')}`)
  }

  async function publish() {
    if (!file || !title.trim()) return
    setSaving(true)
    setError('')
    const { bulletin, error: err } = await uploadBulletin({ parishId, userId: user.id, file, title, publishedOn })
    if (err) { setError(err); setSaving(false); return }
    if (announce) {
      const { error: postErr } = await supabase.from('posts').insert({
        parish_id: parishId,
        author_id: user.id,
        is_announcement: true,
        bulletin_id: bulletin.id,
        content: `${bulletin.title}\n\nThis week's bulletin is up. Read it here, or any time on the ${parish?.name || 'parish'} page.`,
      })
      if (postErr) toast.error(tx('The bulletin is up, but the announcement could not be sent.'))
    }
    toast.success(announce ? 'Bulletin published and parishioners told.' : 'Bulletin published.')
    setFile(null); setTitle(''); setSaving(false)
    load()
  }

  async function remove(b) {
    const { error: err } = await deleteBulletin(b)
    if (err) { toast.error(err); return }
    toast.success(tx('Bulletin deleted.'))
    load()
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-bold text-navy">{tx('Bulletin')}</h2>
        <p className="text-sm text-gray-500">{tx('Upload the weekly bulletin PDF. Parishioners find it on the parish page under Bulletin.')}</p>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3">
        <label className={`flex items-center justify-center gap-2 border-2 border-dashed rounded-xl min-h-[64px] px-3 text-sm font-semibold cursor-pointer ${file ? 'border-gold bg-gold/5 text-navy' : 'border-gray-200 text-navy hover:border-navy/40'}`}>
          <input type="file" accept="application/pdf" className="sr-only" onChange={pick} />
          <DocumentArrowUpIcon className="w-5 h-5" aria-hidden="true" />
          {file ? file.name : tx('Choose the bulletin PDF (up to 15 MB)')}
        </label>
        {file && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="bulletin-title" className="text-xs font-semibold text-gray-500 mb-1 block">{tx('Title')}</label>
                <input id="bulletin-title" value={title} onChange={e => setTitle(e.target.value.slice(0, 120))}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-navy" />
              </div>
              <div>
                <label htmlFor="bulletin-date" className="text-xs font-semibold text-gray-500 mb-1 block">{tx('Week of')}</label>
                <input id="bulletin-date" type="date" value={publishedOn} onChange={e => setPublishedOn(e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-navy" />
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm text-navy">
              <input type="checkbox" checked={announce} onChange={e => setAnnounce(e.target.checked)} className="w-4 h-4" />
              {tx("Also post an announcement so followers know it's up")}
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { setFile(null); setTitle('') }} className="px-4 min-h-[40px] text-sm text-gray-500">{tx('Cancel')}</button>
              <button type="button" onClick={publish} disabled={saving || !title.trim()}
                className="px-5 min-h-[40px] bg-gold text-navy text-sm font-bold rounded-xl disabled:opacity-50">
                {saving ? 'Uploading…' : tx('Publish bulletin')}
              </button>
            </div>
          </>
        )}
        {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{error}</p>}
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm">
        <p className="px-4 py-3 border-b border-gray-50 text-sm font-semibold text-navy">{tx('Published')}</p>
        {loading ? <p className="p-4 text-sm text-gray-500">{tx('Loading…')}</p>
          : bulletins.length === 0 ? <p className="p-4 text-sm text-gray-500">{tx('No bulletins yet.')}</p>
          : (
            <ul className="divide-y divide-gray-50">
              {bulletins.map(b => (
                <li key={b.id} className="flex items-center gap-3 px-4 py-2.5">
                  <DocumentTextIcon className="w-5 h-5 text-navy flex-shrink-0" aria-hidden="true" />
                  <a href={bulletinUrl(b.file_path)} target="_blank" rel="noopener noreferrer" className="flex-1 min-w-0 text-sm text-navy hover:underline truncate">
                    {b.title}
                  </a>
                  <span className="text-xs text-gray-500 flex-shrink-0">{format(parseISO(b.published_on), 'MMM d')}</span>
                  <ConfirmDeleteButton title={tx('Delete this bulletin?')} message={tx('It will be removed from the parish page.')} aria-label={`Delete ${b.title}`}
                    onConfirm={() => remove(b)} className="text-gray-400 hover:text-red-600 p-2">
                    <TrashIcon className="w-4 h-4" aria-hidden="true" />
                  </ConfirmDeleteButton>
                </li>
              ))}
            </ul>
          )}
      </div>
    </div>
  )
}
