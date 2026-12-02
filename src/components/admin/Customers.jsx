import { cloneElement, useCallback, useEffect, useId, useMemo, useState } from 'react'
import { format, parseISO, differenceInCalendarDays } from 'date-fns'
import {
  MagnifyingGlassIcon, ArrowDownTrayIcon, PlusIcon, CheckIcon, UserPlusIcon,
} from '@heroicons/react/24/outline'
import { useAuth } from '../../hooks/useAuth.jsx'
import {
  STAGES, KIND_LABEL, stageInfo, suggestedStage, loadCustomers, loadDemand, listOpenTasks,
  setTaskDone, createLead, toCsv,
} from '../../lib/adminCrm'
import { saveTextFile } from '../../lib/saveFile'
import { toast } from '../shared/Toast'
import Modal from '../shared/Modal'
import CustomerDetail from './CustomerDetail'

const money = (cents) => `$${(cents / 100).toLocaleString(undefined, { maximumFractionDigits: 0 })}`
const daysLeft = (d) => d ? differenceInCalendarDays(parseISO(d), new Date()) : null

function StatusBadge({ row }) {
  if (!row.status) return <span className="text-[11px] text-gray-500">No plan</span>
  const tone = row.status === 'active' ? 'bg-green-100 text-green-800'
    : row.status === 'trialing' ? 'bg-amber-100 text-amber-800'
    : ['past_due', 'paused', 'unpaid'].includes(row.status) ? 'bg-orange-100 text-orange-800'
    : 'bg-gray-100 text-gray-600'
  const left = row.status === 'trialing' ? daysLeft(row.trial_ends_at) : null
  return (
    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${tone}`}>
      {row.status === 'trialing' ? `Trial${left != null ? ` · ${left}d left` : ''}` : row.status.replace('_', ' ')}
      {row.cancels_at && ' · ending'}
    </span>
  )
}

export function StageBadge({ stage }) {
  const s = stageInfo(stage)
  return <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${s.tone}`}>{s.label}</span>
}

// Admin → Customers: every parish / org / diocese with a plan or a team,
// plus leads, with pipeline stage, notes, tasks and follow-ups.
export default function Customers() {
  const { user } = useAuth()
  const [view, setView] = useState('accounts') // accounts | followups | demand
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('all')
  const [stage, setStage] = useState('all')
  const [selected, setSelected] = useState(null)
  const [addingLead, setAddingLead] = useState(false)

  const reload = useCallback(async () => {
    const { rows: data, error } = await loadCustomers()
    if (error) toast.error('Could not load customers.')
    setRows(data)
    setLoading(false)
  }, [])
  useEffect(() => { reload() }, [reload])

  const summary = useMemo(() => {
    const paying = rows.filter(r => r.status === 'active')
    const trials = rows.filter(r => r.status === 'trialing')
    const soonNoCard = trials.filter(r => !r.has_payment_method && daysLeft(r.trial_ends_at) != null && daysLeft(r.trial_ends_at) <= 14)
    const due = rows.filter(r => r.next_follow_up && daysLeft(r.next_follow_up) <= 0)
    const mrr = paying.reduce((s, r) => s + (r.mrr_cents || 0), 0)
    return { mrr, paying: paying.length, trials: trials.length, soonNoCard: soonNoCard.length, due: due.length,
      tasks: rows.reduce((s, r) => s + (r.open_tasks || 0), 0) }
  }, [rows])

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return rows
      .filter(r => kind === 'all' || r.kind === kind)
      .filter(r => stage === 'all' || suggestedStage(r) === stage)
      .filter(r => !needle || [r.name, r.city, r.state, ...(r.tags || [])].some(v => v?.toLowerCase().includes(needle)))
      .sort((a, b) => (b.mrr_cents - a.mrr_cents) || (a.status === 'trialing' ? -1 : 0) - (b.status === 'trialing' ? -1 : 0) || a.name.localeCompare(b.name))
  }, [rows, q, kind, stage])

  async function exportCsv() {
    await saveTextFile(`infold-customers-${format(new Date(), 'yyyy-MM-dd')}.csv`, toCsv(filtered), 'text/csv')
  }

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Tile label="Monthly revenue" value={money(summary.mrr)} hint={`${money(summary.mrr * 12)}/yr`} />
        <Tile label="Paying" value={summary.paying} />
        <Tile label="On trial" value={summary.trials} />
        <Tile label="Trial ends ≤14d, no card" value={summary.soonNoCard} warn={summary.soonNoCard > 0} />
        <Tile label="Follow-ups due" value={summary.due + summary.tasks} hint={`${summary.due} date${summary.due === 1 ? '' : 's'} · ${summary.tasks} open task${summary.tasks === 1 ? '' : 's'}`} warn={summary.due > 0}
          onClick={() => setView('followups')} />
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Customer views">
        {[['accounts', 'Accounts'], ['followups', 'Follow-ups'], ['demand', 'Demand & leads']].map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)}
            className={`text-sm px-4 min-h-[36px] rounded-full border font-semibold ${view === k ? 'bg-navy text-white border-navy' : 'bg-white text-navy border-gray-200'}`}>
            {label}
          </button>
        ))}
        <span className="flex-1" />
        <button type="button" onClick={() => setAddingLead(true)} className="inline-flex items-center gap-1 text-sm px-3 min-h-[36px] rounded-full bg-gold text-navy font-bold">
          <PlusIcon className="w-4 h-4" aria-hidden="true" /> Add lead
        </button>
      </div>

      {view === 'accounts' && (
        <>
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <MagnifyingGlassIcon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" aria-hidden="true" />
              <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, city or tag…" aria-label="Search customers"
                className="w-full pl-9 pr-3 min-h-[40px] text-sm rounded-xl border border-gray-200 bg-white focus:outline-none focus:border-navy" />
            </div>
            <select value={kind} onChange={e => setKind(e.target.value)} aria-label="Filter by type" className="text-sm border border-gray-200 rounded-xl px-3 min-h-[40px] bg-white">
              <option value="all">All types</option>
              {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select value={stage} onChange={e => setStage(e.target.value)} aria-label="Filter by stage" className="text-sm border border-gray-200 rounded-xl px-3 min-h-[40px] bg-white">
              <option value="all">All stages</option>
              {STAGES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
            <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1 text-sm px-3 min-h-[40px] rounded-xl border border-gray-200 bg-white text-navy font-semibold">
              <ArrowDownTrayIcon className="w-4 h-4" aria-hidden="true" /> CSV
            </button>
          </div>

          {/* Pipeline strip */}
          <div className="flex flex-wrap gap-1.5">
            {STAGES.map(s => {
              const n = rows.filter(r => suggestedStage(r) === s.key).length
              if (!n) return null
              return (
                <button key={s.key} type="button" onClick={() => setStage(stage === s.key ? 'all' : s.key)} aria-pressed={stage === s.key}
                  className={`text-xs px-2.5 py-1 rounded-full font-semibold ${s.tone} ${stage === s.key ? 'ring-2 ring-navy' : ''}`}>
                  {s.label} {n}
                </button>
              )
            })}
          </div>

          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm">
            {loading ? <p className="p-4 text-sm text-gray-500">Loading…</p>
              : filtered.length === 0 ? <p className="p-6 text-sm text-gray-500 text-center">No accounts match.</p>
              : (
                <ul className="divide-y divide-gray-50">
                  {filtered.map(r => (
                    <li key={r.crm_id || `${r.kind}-${r.entity_id}`}>
                      <button type="button" onClick={() => setSelected(r)} className="w-full text-left px-4 py-3 hover:bg-gray-50 flex items-start gap-3">
                        <div className="flex-1 min-w-0">
                          <p className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-navy truncate">{r.name}</span>
                            <span className="text-[11px] text-gray-500">{KIND_LABEL[r.kind]}</span>
                            <StageBadge stage={suggestedStage(r)} />
                            <StatusBadge row={r} />
                          </p>
                          <p className="text-xs text-gray-500 mt-0.5 truncate">
                            {[r.city && `${r.city}${r.state ? `, ${r.state}` : ''}`, r.plan && `Plan: ${r.plan}`,
                              r.kind !== 'lead' && `${r.team_count} team`, r.kind === 'parish' && `${r.audience_count} followers`,
                              r.kind === 'org' && `${r.audience_count} members`, r.kind === 'parish' && `${r.posts_30d} posts/30d`,
                              r.status === 'trialing' && (r.has_payment_method ? 'card on file' : 'no card'),
                              ...(r.tags || []).map(t => `#${t}`)].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <p className="text-sm font-bold text-navy tabular-nums">{r.mrr_cents ? `${money(r.mrr_cents)}/mo` : '—'}</p>
                          {(r.next_follow_up || r.open_tasks > 0) && (
                            <p className={`text-[11px] ${r.next_follow_up && daysLeft(r.next_follow_up) <= 0 ? 'text-red-700 font-semibold' : 'text-gray-500'}`}>
                              {r.next_follow_up && `Follow up ${format(parseISO(r.next_follow_up), 'MMM d')}`}
                              {r.open_tasks > 0 && ` · ${r.open_tasks} task${r.open_tasks === 1 ? '' : 's'}`}
                            </p>
                          )}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
          </div>
        </>
      )}

      {view === 'followups' && <FollowUps rows={rows} onOpen={setSelected} />}
      {view === 'demand' && <Demand onTracked={reload} userId={user?.id} />}

      {selected && (
        <CustomerDetail row={selected} onClose={() => setSelected(null)} onChanged={reload} />
      )}
      <AddLeadModal open={addingLead} onClose={() => setAddingLead(false)} userId={user?.id}
        onCreated={() => { setAddingLead(false); reload(); setView('accounts') }} />
    </div>
  )
}

function Tile({ label, value, hint, warn, onClick }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick}
      className={`text-left bg-white rounded-xl border shadow-sm p-3 ${warn ? 'border-orange-300' : 'border-gray-100'}`}>
      <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">{label}</p>
      <p className={`text-xl font-bold tabular-nums ${warn ? 'text-orange-700' : 'text-navy'}`}>{value}</p>
      {hint && <p className="text-[11px] text-gray-500">{hint}</p>}
    </Tag>
  )
}

function FollowUps({ rows, onOpen }) {
  const [tasks, setTasks] = useState(null)
  const load = useCallback(async () => {
    const { tasks: t, error } = await listOpenTasks()
    if (error) toast.error('Could not load tasks.')
    setTasks(t)
  }, [])
  useEffect(() => { load() }, [load])

  const dated = rows.filter(r => r.next_follow_up).sort((a, b) => a.next_follow_up.localeCompare(b.next_follow_up))
  const trialsNoCard = rows.filter(r => r.status === 'trialing' && !r.has_payment_method)
    .sort((a, b) => (a.trial_ends_at || '').localeCompare(b.trial_ends_at || ''))
  const quiet = rows.filter(r => r.kind === 'parish' && (r.status === 'active' || r.status === 'trialing') && r.posts_30d === 0)
  const rowFor = (acc) => rows.find(r => r.crm_id === acc.id) || { kind: acc.kind, name: acc.name, crm_id: acc.id,
    entity_id: acc.parish_id || acc.org_id || acc.diocese_id }

  async function complete(t) {
    const { error } = await setTaskDone(t.id, true)
    if (error) { toast.error('Could not update the task.'); return }
    setTasks(ts => ts.filter(x => x.id !== t.id))
  }

  return (
    <div className="space-y-4">
      <Panel title="Open tasks" empty="No open tasks.">
        {tasks === null ? null : tasks.map(t => {
          const overdue = t.due_on && daysLeft(t.due_on) < 0
          return (
            <li key={t.id} className="flex items-center gap-3 px-4 py-2.5">
              <button type="button" onClick={() => complete(t)} aria-label={`Mark "${t.body}" done`}
                className="w-6 h-6 rounded-md border border-gray-300 flex items-center justify-center hover:border-green-600 flex-shrink-0">
                <CheckIcon className="w-4 h-4 text-transparent hover:text-green-600" aria-hidden="true" />
              </button>
              <button type="button" onClick={() => onOpen(rowFor(t.account))} className="flex-1 min-w-0 text-left">
                <p className="text-sm text-navy truncate">{t.body}</p>
                <p className="text-[11px] text-gray-500">{t.account?.name}</p>
              </button>
              {t.due_on && <span className={`text-xs flex-shrink-0 ${overdue ? 'text-red-700 font-semibold' : 'text-gray-500'}`}>{format(parseISO(t.due_on), 'MMM d')}</span>}
            </li>
          )
        })}
      </Panel>
      <Panel title="Follow-up dates" empty="No follow-up dates set.">
        {dated.map(r => <RowLink key={r.crm_id} r={r} onOpen={onOpen}
          right={<span className={daysLeft(r.next_follow_up) <= 0 ? 'text-red-700 font-semibold' : ''}>{format(parseISO(r.next_follow_up), 'MMM d')}</span>} />)}
      </Panel>
      <Panel title="Trials with no card" empty="Every trial has a card on file.">
        {trialsNoCard.map(r => <RowLink key={`${r.kind}-${r.entity_id}`} r={r} onOpen={onOpen}
          right={r.trial_ends_at ? `${daysLeft(r.trial_ends_at)}d left` : ''} />)}
      </Panel>
      <Panel title="Paying or on trial, but no posts in 30 days" empty="Every active parish posted this month.">
        {quiet.map(r => <RowLink key={r.entity_id} r={r} onOpen={onOpen}
          right={r.last_post_at ? `last ${format(new Date(r.last_post_at), 'MMM d')}` : 'never posted'} />)}
      </Panel>
    </div>
  )
}

function Panel({ title, empty, children }) {
  const has = Array.isArray(children) ? children.length > 0 : !!children
  return (
    <section className="bg-white rounded-2xl border border-gray-100 shadow-sm">
      <h3 className="px-4 py-3 border-b border-gray-50 text-sm font-bold text-navy">{title}</h3>
      {has ? <ul className="divide-y divide-gray-50">{children}</ul> : <p className="px-4 py-3 text-sm text-gray-500">{empty}</p>}
    </section>
  )
}

function RowLink({ r, onOpen, right }) {
  return (
    <li>
      <button type="button" onClick={() => onOpen(r)} className="w-full text-left flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50">
        <span className="flex-1 min-w-0 text-sm text-navy truncate">{r.name} <span className="text-[11px] text-gray-500">{KIND_LABEL[r.kind]}</span></span>
        <span className="text-xs text-gray-500 flex-shrink-0">{right}</span>
      </button>
    </li>
  )
}

const SOURCE_LABEL = { inquiry: 'Parishioners asked for it', application: 'Parish application', contact: 'Contact form' }

function Demand({ onTracked, userId }) {
  const [rows, setRows] = useState(null)
  const load = useCallback(async () => {
    const { rows: data, error } = await loadDemand()
    if (error) toast.error('Could not load demand.')
    setRows(data)
  }, [])
  useEffect(() => { load() }, [load])

  async function track(d) {
    const { error } = await createLead({
      name: d.name, parish_id: d.parish_id, contact_name: d.contact_name, contact_email: d.contact_email,
      note: [SOURCE_LABEL[d.source], d.detail, d.requests > 1 ? `${d.requests} requests` : null].filter(Boolean).join(' · '),
    }, userId)
    if (error) { toast.error(error.code === '23505' ? 'Already tracked.' : 'Could not add the lead.'); return }
    toast.success(`${d.name} added to Customers as a lead.`)
    load(); onTracked()
  }

  if (rows === null) return <p className="text-sm text-gray-500">Loading…</p>
  return (
    <div className="space-y-2">
      <p className="text-sm text-gray-600">Warm leads: parishes people asked to have on inFold, parish applications, and contact-form messages. Track one to add it to your pipeline.</p>
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm">
        {rows.length === 0 ? <p className="p-6 text-sm text-gray-500 text-center">Nothing yet.</p> : (
          <ul className="divide-y divide-gray-50">
            {rows.map((d, i) => (
              <li key={`${d.source}-${d.ref_id || d.parish_id || i}`} className="px-4 py-3 flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-navy">
                    {d.name}
                    {d.requests > 1 && <span className="ml-2 text-[11px] font-bold bg-gold/20 text-navy px-1.5 py-0.5 rounded-full">{d.requests} asks</span>}
                  </p>
                  <p className="text-[11px] text-gray-500">{SOURCE_LABEL[d.source]} · {format(new Date(d.latest_at), 'MMM d, yyyy')}</p>
                  {d.detail && <p className="text-xs text-gray-600 mt-1 line-clamp-3 whitespace-pre-wrap">{d.detail}</p>}
                  {(d.contact_name || d.contact_email) && (
                    <p className="text-xs text-gray-600 mt-1">
                      {d.contact_name}{d.contact_email && <> · <a href={`mailto:${d.contact_email}`} className="underline">{d.contact_email}</a></>}
                    </p>
                  )}
                </div>
                {d.crm_id
                  ? <span className="text-xs text-green-700 font-semibold flex-shrink-0">Tracked</span>
                  : <button type="button" onClick={() => track(d)} className="inline-flex items-center gap-1 text-xs px-3 min-h-[36px] rounded-lg border border-gray-200 text-navy font-semibold flex-shrink-0">
                      <UserPlusIcon className="w-4 h-4" aria-hidden="true" /> Track
                    </button>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function AddLeadModal({ open, onClose, onCreated, userId }) {
  const [f, setF] = useState({ name: '', contact_name: '', contact_email: '', contact_phone: '', note: '' })
  const [saving, setSaving] = useState(false)
  useEffect(() => { if (open) setF({ name: '', contact_name: '', contact_email: '', contact_phone: '', note: '' }) }, [open])
  const set = (k) => (e) => setF(s => ({ ...s, [k]: e.target.value }))

  async function save(e) {
    e.preventDefault()
    if (!f.name.trim()) return
    setSaving(true)
    const { error } = await createLead({ ...f, name: f.name.trim(), note: f.note.trim() }, userId)
    setSaving(false)
    if (error) { toast.error('Could not add the lead.'); return }
    toast.success('Lead added.')
    onCreated()
  }

  const input = 'w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-navy'
  return (
    <Modal isOpen={open} onClose={onClose} title="Add a lead">
      <form onSubmit={save} className="space-y-3">
        <Field label="Parish, organization or diocese *"><input required value={f.name} onChange={set('name')} maxLength={200} className={input} /></Field>
        <Field label="Contact name"><input value={f.contact_name} onChange={set('contact_name')} maxLength={200} className={input} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Email"><input type="email" value={f.contact_email} onChange={set('contact_email')} maxLength={320} className={input} /></Field>
          <Field label="Phone"><input type="tel" value={f.contact_phone} onChange={set('contact_phone')} maxLength={40} className={input} /></Field>
        </div>
        <Field label="First note"><textarea rows={3} value={f.note} onChange={set('note')} maxLength={5000} className={input} /></Field>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 min-h-[40px] text-sm text-gray-500">Cancel</button>
          <button type="submit" disabled={saving || !f.name.trim()} className="px-5 min-h-[40px] bg-gold text-navy text-sm font-bold rounded-xl disabled:opacity-50">
            {saving ? 'Saving…' : 'Add lead'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// Label + one input. The input gets its own id so its accessible name is
// just the label (wrapping a <select> would read out every option too).
export function Field({ label, children }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="text-xs font-semibold text-gray-500 mb-1 block">{label}</label>
      {cloneElement(children, { id })}
    </div>
  )
}
