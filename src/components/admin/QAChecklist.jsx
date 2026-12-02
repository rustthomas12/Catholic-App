import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatDistanceToNow } from 'date-fns'
import {
  CheckCircleIcon, XCircleIcon, MinusCircleIcon, ClipboardDocumentIcon, PlusIcon,
  ChevronDownIcon, ArrowTopRightOnSquareIcon, ChatBubbleLeftEllipsisIcon,
} from '@heroicons/react/24/outline'
import { supabase } from '../../lib/supabase'
import { platform as currentPlatform } from '../../lib/platform'
import { useAuth } from '../../hooks/useAuth.jsx'
import { QA_SECTIONS, QA_ITEMS, QA_ROLES } from '../../lib/qaChecklist'
import { toast } from '../shared/Toast'
import pkg from '../../../package.json'

const PLATFORMS = { web: 'Web', ios: 'iPhone', android: 'Android' }
const STATUS = {
  pass: { label: 'Pass', Icon: CheckCircleIcon, on: 'bg-green-600 text-white border-green-600', text: 'text-green-700' },
  fail: { label: 'Fail', Icon: XCircleIcon, on: 'bg-red-600 text-white border-red-600', text: 'text-red-700' },
  skip: { label: 'N/A', Icon: MinusCircleIcon, on: 'bg-gray-500 text-white border-gray-500', text: 'text-gray-500' },
}

// Admin → QA checklist: walk through every feature on one platform, mark it
// pass / fail / N/A with a note. Each round is a "run" so you can compare
// web vs iPhone vs Android, or this release vs the last.
export default function QAChecklist() {
  const { user } = useAuth()
  const [runs, setRuns] = useState([])
  const [runId, setRunId] = useState(null)
  const [results, setResults] = useState({}) // item_id -> row
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all') // all | todo | fail
  const [role, setRole] = useState('all')
  const [open, setOpen] = useState(() => new Set())
  const [creating, setCreating] = useState(false)

  const loadRuns = useCallback(async () => {
    const { data, error } = await supabase.from('admin_qa_runs')
      .select('id, name, platform, app_version, started_at, closed_at')
      .order('started_at', { ascending: false }).limit(30)
    if (error) { toast.error('Could not load checklist runs.'); setLoading(false); return }
    setRuns(data ?? [])
    setRunId(prev => prev ?? data?.[0]?.id ?? null)
    setLoading(false)
  }, [])
  useEffect(() => { loadRuns() }, [loadRuns])

  useEffect(() => {
    if (!runId) { setResults({}); return }
    let live = true
    supabase.from('admin_qa_results').select('item_id, status, note, checked_at').eq('run_id', runId)
      .then(({ data }) => { if (live) setResults(Object.fromEntries((data ?? []).map(r => [r.item_id, r]))) })
    return () => { live = false }
  }, [runId])

  const run = runs.find(r => r.id === runId)

  async function newRun(platformKey) {
    const name = `${PLATFORMS[platformKey]} · v${pkg.version} · ${new Date().toLocaleDateString()}`
    const { data, error } = await supabase.from('admin_qa_runs')
      .insert({ name, platform: platformKey, app_version: pkg.version, started_by: user.id })
      .select('id, name, platform, app_version, started_at, closed_at').single()
    if (error) { toast.error('Could not start a run.'); return }
    setRuns(rs => [data, ...rs]); setRunId(data.id); setCreating(false)
  }

  async function mark(itemId, status, note) {
    const prev = results[itemId]
    // Tapping the active status again clears it
    if (status && prev?.status === status && note === undefined) {
      setResults(r => { const n = { ...r }; delete n[itemId]; return n })
      const { error } = await supabase.from('admin_qa_results').delete().match({ run_id: runId, item_id: itemId })
      if (error) { toast.error('Could not save.'); setResults(r => ({ ...r, [itemId]: prev })) }
      return
    }
    const row = { status: status ?? prev?.status ?? 'fail', note: note !== undefined ? (note.trim() || null) : prev?.note ?? null }
    setResults(r => ({ ...r, [itemId]: { ...row, item_id: itemId, checked_at: new Date().toISOString() } }))
    const { error } = await supabase.from('admin_qa_results')
      .upsert({ run_id: runId, item_id: itemId, ...row, checked_by: user.id, checked_at: new Date().toISOString() })
    if (error) { toast.error('Could not save.'); setResults(r => ({ ...r, [itemId]: prev })) }
  }

  async function toggleClosed() {
    const closed_at = run.closed_at ? null : new Date().toISOString()
    const { error } = await supabase.from('admin_qa_runs').update({ closed_at }).eq('id', run.id)
    if (error) { toast.error('Could not update the run.'); return }
    setRuns(rs => rs.map(r => r.id === run.id ? { ...r, closed_at } : r))
  }

  const counts = useMemo(() => {
    const c = { pass: 0, fail: 0, skip: 0 }
    QA_ITEMS.forEach(i => { const s = results[i.id]?.status; if (s) c[s]++ })
    return { ...c, done: c.pass + c.fail + c.skip, total: QA_ITEMS.length }
  }, [results])

  function copyFailures() {
    const fails = QA_ITEMS.filter(i => results[i.id]?.status === 'fail')
    if (!fails.length) { toast.success('No failures to copy.'); return }
    const text = [`inFold QA failures: ${run.name}`, '',
      ...fails.map(i => `- [${i.sectionTitle}] ${i.title}: ${results[i.id].note || '(no note)'}\n  Expected: ${i.steps}`)].join('\n')
    navigator.clipboard?.writeText(text).then(() => toast.success(`Copied ${fails.length} failure${fails.length === 1 ? '' : 's'}.`),
      () => toast.error('Could not copy.'))
  }

  if (loading) return <p className="text-sm text-gray-500">Loading…</p>

  if (!run || creating) {
    return (
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
        <h2 className="font-bold text-navy">Start a checklist run</h2>
        <p className="text-sm text-gray-600">A run is one pass through all {QA_ITEMS.length} checks on one platform. Your results save as you go, so you can stop and come back.</p>
        <div className="flex flex-wrap gap-2">
          {Object.entries(PLATFORMS).map(([k, label]) => (
            <button key={k} type="button" onClick={() => newRun(k)}
              className={`px-4 min-h-[44px] rounded-xl text-sm font-bold border ${k === currentPlatform ? 'bg-gold text-navy border-gold' : 'bg-white text-navy border-gray-200 hover:border-navy/40'}`}>
              Test on {label}
            </button>
          ))}
          {runs.length > 0 && <button type="button" onClick={() => setCreating(false)} className="px-4 min-h-[44px] text-sm text-gray-500">Cancel</button>}
        </div>
      </div>
    )
  }

  const pct = Math.round((counts.done / counts.total) * 100)
  const visible = (item) => {
    const s = results[item.id]?.status
    if (filter === 'todo' && s) return false
    if (filter === 'fail' && s !== 'fail') return false
    if (role !== 'all' && item.role !== role) return false
    return true
  }

  return (
    <div className="space-y-4">
      {/* Run header */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="qa-run" className="sr-only">Checklist run</label>
          <select id="qa-run" value={runId} onChange={e => setRunId(e.target.value)}
            className="flex-1 min-w-0 border border-gray-200 rounded-xl px-3 min-h-[40px] text-sm font-semibold text-navy bg-white">
            {runs.map(r => <option key={r.id} value={r.id}>{r.name}{r.closed_at ? ' (done)' : ''}</option>)}
          </select>
          <button type="button" onClick={() => setCreating(true)} className="inline-flex items-center gap-1 px-3 min-h-[40px] rounded-xl border border-gray-200 text-sm font-semibold text-navy hover:border-navy/40">
            <PlusIcon className="w-4 h-4" aria-hidden="true" /> New run
          </button>
        </div>
        <div>
          <div className="flex justify-between text-xs text-gray-600 mb-1">
            <span>{counts.done} of {counts.total} checked · <span className="text-green-700 font-semibold">{counts.pass} pass</span> · <span className="text-red-700 font-semibold">{counts.fail} fail</span> · {counts.skip} N/A</span>
            <span className="font-semibold">{pct}%</span>
          </div>
          <div className="h-2 rounded-full bg-gray-100 overflow-hidden flex" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Checklist progress">
            <div className="bg-green-500" style={{ width: `${(counts.pass / counts.total) * 100}%` }} />
            <div className="bg-red-500" style={{ width: `${(counts.fail / counts.total) * 100}%` }} />
            <div className="bg-gray-400" style={{ width: `${(counts.skip / counts.total) * 100}%` }} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[['all', 'All'], ['todo', 'Not checked'], ['fail', 'Failing']].map(([k, label]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k}
              className={`text-xs px-3 min-h-[32px] rounded-full border font-semibold ${filter === k ? 'bg-navy text-white border-navy' : 'bg-white text-gray-600 border-gray-200'}`}>
              {label}
            </button>
          ))}
          <label htmlFor="qa-role" className="sr-only">Signed in as</label>
          <select id="qa-role" value={role} onChange={e => setRole(e.target.value)} className="text-xs border border-gray-200 rounded-full px-3 min-h-[32px] bg-white text-gray-700">
            <option value="all">Any role</option>
            {Object.entries(QA_ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <span className="flex-1" />
          <button type="button" onClick={copyFailures} className="inline-flex items-center gap-1 text-xs px-3 min-h-[32px] rounded-full border border-gray-200 text-navy font-semibold">
            <ClipboardDocumentIcon className="w-4 h-4" aria-hidden="true" /> Copy failures
          </button>
          <button type="button" onClick={toggleClosed} className="text-xs px-3 min-h-[32px] rounded-full border border-gray-200 text-navy font-semibold">
            {run.closed_at ? 'Reopen run' : 'Mark run done'}
          </button>
        </div>
      </div>

      {/* Sections */}
      {QA_SECTIONS.map(section => {
        const items = section.items.filter(visible)
        if (!items.length) return null
        const done = section.items.filter(i => results[i.id]).length
        const fails = section.items.filter(i => results[i.id]?.status === 'fail').length
        return (
          <section key={section.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm">
            <h3 className="px-4 py-3 border-b border-gray-50 flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-navy">{section.title}</span>
              <span className="text-xs text-gray-500">{fails > 0 && <span className="text-red-700 font-semibold">{fails} failing · </span>}{done}/{section.items.length}</span>
            </h3>
            <ul className="divide-y divide-gray-50">
              {items.map(item => (
                <QAItem key={item.id} item={item} result={results[item.id]} expanded={open.has(item.id)} readOnly={!!run.closed_at}
                  onToggle={() => setOpen(s => { const n = new Set(s); n.has(item.id) ? n.delete(item.id) : n.add(item.id); return n })}
                  onMark={(status) => mark(item.id, status)} onNote={(note) => mark(item.id, null, note)} />
              ))}
            </ul>
          </section>
        )
      })}
      {QA_SECTIONS.every(s => !s.items.some(visible)) && (
        <p className="text-sm text-gray-500 text-center py-6">{filter === 'fail' ? 'Nothing failing.' : 'Everything here is checked.'}</p>
      )}
    </div>
  )
}

function QAItem({ item, result, expanded, readOnly, onToggle, onMark, onNote }) {
  const [note, setNote] = useState(result?.note ?? '')
  useEffect(() => { setNote(result?.note ?? '') }, [result?.note])
  const status = result?.status
  // A note belongs to a result, so the box appears once the item is marked
  const showNote = !!status && (expanded || status === 'fail')

  return (
    <li className="px-4 py-3">
      <div className="flex items-start gap-3">
        <button type="button" onClick={onToggle} aria-expanded={expanded} className="flex-1 min-w-0 text-left">
          <span className="flex items-center gap-1.5">
            {status && (() => { const S = STATUS[status]; return <S.Icon className={`w-4 h-4 flex-shrink-0 ${S.text}`} aria-label={S.label} /> })()}
            <span className={`text-sm font-semibold ${status === 'pass' ? 'text-gray-500' : 'text-navy'}`}>{item.title}</span>
            <ChevronDownIcon className={`w-3.5 h-3.5 text-gray-400 flex-shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
          </span>
          <span className="block text-[11px] text-gray-500 mt-0.5">
            {QA_ROLES[item.role]}
            {result?.checked_at && ` · checked ${formatDistanceToNow(new Date(result.checked_at), { addSuffix: true })}`}
            {result?.note && !showNote && <ChatBubbleLeftEllipsisIcon className="inline w-3 h-3 ml-1" aria-label="Has a note" />}
          </span>
        </button>
        <div className="flex gap-1 flex-shrink-0" role="group" aria-label={`Result for ${item.title}`}>
          {Object.entries(STATUS).map(([k, S]) => (
            <button key={k} type="button" disabled={readOnly} onClick={() => onMark(k)} aria-pressed={status === k}
              className={`text-xs font-bold px-2.5 min-h-[36px] min-w-[44px] rounded-lg border disabled:opacity-50 ${status === k ? S.on : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'}`}>
              {S.label}
            </button>
          ))}
        </div>
      </div>
      {expanded && (
        <div className="mt-2 text-sm text-gray-700 bg-gray-50 rounded-xl px-3 py-2">
          {item.steps}
          {item.path && (
            <Link to={item.path} target="_blank" className="ml-2 inline-flex items-center gap-0.5 text-xs font-semibold text-navy underline">
              Open <ArrowTopRightOnSquareIcon className="w-3 h-3" aria-hidden="true" />
            </Link>
          )}
        </div>
      )}
      {showNote && !readOnly && (
        <textarea value={note} onChange={e => setNote(e.target.value.slice(0, 2000))}
          onBlur={() => { if ((note.trim() || null) !== (result?.note ?? null)) onNote(note) }}
          rows={2} placeholder={status === 'fail' ? 'What went wrong? (saved when you click away)' : 'Note (optional)'}
          aria-label={`Note for ${item.title}`}
          className="mt-2 w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-navy" />
      )}
      {showNote && readOnly && result?.note && <p className="mt-2 text-sm text-gray-600 italic">{result.note}</p>}
    </li>
  )
}
