import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { format, formatDistanceToNow, parseISO } from 'date-fns'
import {
  EnvelopeIcon, ArrowTopRightOnSquareIcon, TrashIcon, CheckCircleIcon, PhoneIcon,
} from '@heroicons/react/24/outline'
import { CheckCircleIcon as CheckSolid } from '@heroicons/react/24/solid'
import { useAuth } from '../../hooks/useAuth.jsx'
import {
  STAGES, KIND_LABEL, ACTIVITY_KINDS, suggestedStage, stripeCustomerUrl, entityLinks,
  ensureAccount, updateAccount, deleteAccount, listActivities, addActivity, setTaskDone, deleteActivity, loadContacts,
} from '../../lib/adminCrm'
import Modal from '../shared/Modal'
import ConfirmDeleteButton from '../shared/ConfirmDeleteButton'
import { toast } from '../shared/Toast'
import { Field } from './Customers'

const input = 'w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-navy bg-white'

export default function CustomerDetail({ row, onClose, onChanged }) {
  const { user } = useAuth()
  const [account, setAccount] = useState(null)
  const [contacts, setContacts] = useState([])
  const [activities, setActivities] = useState([])
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [draft, setDraft] = useState({ kind: 'note', body: '', due_on: '' })

  // Only accounts already in the CRM load their record; others are created
  // the first time something is saved, so browsing doesn't fill the CRM
  useEffect(() => {
    let live = true
    ;(async () => {
      const [{ contacts: c }, acc] = await Promise.all([
        loadContacts(row.kind, row.entity_id),
        row.crm_id ? ensureAccount(row, user.id) : Promise.resolve({ account: null }),
      ])
      if (!live) return
      setContacts(c)
      setAccount(acc.account)
      setForm(formFrom(acc.account, row))
      if (acc.account) {
        const { activities: a } = await listActivities(acc.account.id)
        if (live) setActivities(a)
      }
    })()
    return () => { live = false }
  }, [row, user.id])

  async function getAccount() {
    if (account) return account
    const { account: acc, error } = await ensureAccount(row, user.id)
    if (error) { toast.error('Could not create the CRM record.'); return null }
    setAccount(acc)
    return acc
  }

  async function saveDetails(e) {
    e?.preventDefault()
    setSaving(true)
    const acc = await getAccount()
    if (!acc) { setSaving(false); return }
    const patch = {
      stage: form.stage,
      next_follow_up: form.next_follow_up || null,
      contact_name: form.contact_name.trim() || null,
      contact_email: form.contact_email.trim() || null,
      contact_phone: form.contact_phone.trim() || null,
      tags: form.tags.split(',').map(t => t.trim().toLowerCase()).filter(Boolean).slice(0, 12),
      ...(row.kind === 'lead' ? { name: form.name.trim() || acc.name } : {}),
    }
    const { account: updated, error } = await updateAccount(acc.id, patch)
    setSaving(false)
    if (error) { toast.error('Could not save.'); return }
    if (acc.stage !== updated.stage) {
      const { activity } = await addActivity(acc.id, { kind: 'stage', body: `Stage: ${label(acc.stage)} → ${label(updated.stage)}` }, user.id)
      if (activity) setActivities(a => [activity, ...a])
    }
    setAccount(updated)
    toast.success('Saved.')
    onChanged()
  }

  async function addEntry(e) {
    e.preventDefault()
    if (!draft.body.trim()) return
    const acc = await getAccount()
    if (!acc) return
    const { activity, error } = await addActivity(acc.id, draft, user.id)
    if (error) { toast.error('Could not add it.'); return }
    setActivities(a => [activity, ...a])
    setDraft(d => ({ kind: d.kind, body: '', due_on: '' }))
    if (activity.kind === 'task') onChanged()
  }

  async function toggleTask(t) {
    const done = !t.done_at
    const { error } = await setTaskDone(t.id, done)
    if (error) { toast.error('Could not update the task.'); return }
    setActivities(a => a.map(x => x.id === t.id ? { ...x, done_at: done ? new Date().toISOString() : null } : x))
    onChanged()
  }

  async function removeActivity(t) {
    const { error } = await deleteActivity(t.id)
    if (error) { toast.error('Could not delete.'); return }
    setActivities(a => a.filter(x => x.id !== t.id))
  }

  async function removeAccount() {
    const { error } = await deleteAccount(account.id)
    if (error) { toast.error('Could not delete.'); return }
    toast.success(row.kind === 'lead' ? 'Lead deleted.' : 'CRM notes cleared.')
    onChanged(); onClose()
  }

  const links = entityLinks(row)
  const stripe = stripeCustomerUrl(row.stripe_customer_id)
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))

  return (
    <Modal isOpen onClose={onClose} title={row.name} size="lg">
      {!form ? <p className="text-sm text-gray-500">Loading…</p> : (
        <div className="space-y-5 max-h-[75vh] overflow-y-auto pr-1">
          {/* Facts */}
          <div className="text-sm text-gray-700 space-y-1">
            <p className="text-xs text-gray-500">{KIND_LABEL[row.kind]}{row.city ? ` · ${row.city}${row.state ? `, ${row.state}` : ''}` : ''}</p>
            {row.kind !== 'lead' && (
              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1 text-xs">
                <Fact k="Plan" v={row.plan || '—'} />
                <Fact k="Status" v={row.status ? row.status.replace('_', ' ') : 'No plan'} />
                <Fact k="Revenue" v={row.mrr_cents ? `$${(row.mrr_cents / 100).toFixed(0)}/mo` : '—'} />
                {row.trial_ends_at && <Fact k="Trial ends" v={format(new Date(row.trial_ends_at), 'MMM d, yyyy')} />}
                {row.current_period_end && <Fact k="Renews" v={format(new Date(row.current_period_end), 'MMM d, yyyy')} />}
                {row.cancels_at && <Fact k="Cancels" v={format(new Date(row.cancels_at), 'MMM d, yyyy')} warn />}
                {row.has_payment_method != null && <Fact k="Card on file" v={row.has_payment_method ? 'Yes' : 'No'} warn={!row.has_payment_method} />}
                <Fact k={row.kind === 'parish' ? 'Followers' : row.kind === 'org' ? 'Members' : 'Parishes'} v={row.audience_count} />
                {row.kind === 'parish' && <Fact k="Posts (30d)" v={row.posts_30d} />}
                {row.last_post_at && <Fact k="Last post" v={formatDistanceToNow(new Date(row.last_post_at), { addSuffix: true })} />}
              </dl>
            )}
            <div className="flex flex-wrap gap-2 pt-2">
              {links.page && <ExtLink to={links.page}>Public page</ExtLink>}
              {links.dashboard && <ExtLink to={links.dashboard}>Their dashboard</ExtLink>}
              {stripe && <a href={stripe} target="_blank" rel="noopener noreferrer" className={linkCls}>Stripe <ArrowTopRightOnSquareIcon className="w-3 h-3" aria-hidden="true" /></a>}
            </div>
          </div>

          {/* Team */}
          {contacts.length > 0 && (
            <section>
              <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Team on inFold</h3>
              <ul className="space-y-1.5">
                {contacts.map(c => (
                  <li key={c.user_id} className="flex items-center gap-2 text-sm">
                    <span className="flex-1 min-w-0 truncate"><span className="font-semibold text-navy">{c.full_name}</span> <span className="text-xs text-gray-500">{c.role}</span></span>
                    <span className="text-[11px] text-gray-500 flex-shrink-0">{c.last_active_at ? `active ${formatDistanceToNow(new Date(c.last_active_at), { addSuffix: true })}` : 'never active'}</span>
                    {c.email && <a href={`mailto:${c.email}`} aria-label={`Email ${c.full_name}`} title={c.email} className="p-1.5 text-navy"><EnvelopeIcon className="w-4 h-4" aria-hidden="true" /></a>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* CRM fields */}
          <form onSubmit={saveDetails} className="space-y-3 bg-gray-50 rounded-2xl p-3">
            {row.kind === 'lead' && <Field label="Name"><input value={form.name} onChange={set('name')} maxLength={200} className={input} /></Field>}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Stage">
                <select value={form.stage} onChange={set('stage')} className={input}>
                  {STAGES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
              </Field>
              <Field label="Next follow-up"><input type="date" value={form.next_follow_up} onChange={set('next_follow_up')} className={input} /></Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Contact name"><input value={form.contact_name} onChange={set('contact_name')} maxLength={200} className={input} /></Field>
              <Field label="Email"><input type="email" value={form.contact_email} onChange={set('contact_email')} maxLength={320} className={input} /></Field>
              <Field label="Phone"><input type="tel" value={form.contact_phone} onChange={set('contact_phone')} maxLength={40} className={input} /></Field>
            </div>
            <Field label="Tags (comma separated)"><input value={form.tags} onChange={set('tags')} placeholder="e.g. referral, spanish, diocese-of-worcester" className={input} /></Field>
            <div className="flex items-center gap-2">
              {form.contact_email && <a href={`mailto:${form.contact_email}`} className={linkCls}><EnvelopeIcon className="w-3.5 h-3.5" aria-hidden="true" /> Email</a>}
              {form.contact_phone && <a href={`tel:${form.contact_phone}`} className={linkCls}><PhoneIcon className="w-3.5 h-3.5" aria-hidden="true" /> Call</a>}
              <span className="flex-1" />
              <button type="submit" disabled={saving} className="px-5 min-h-[40px] bg-navy text-white text-sm font-bold rounded-xl disabled:opacity-50">
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>

          {/* Activity */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Activity</h3>
            <form onSubmit={addEntry} className="space-y-2">
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Kind of entry">
                {ACTIVITY_KINDS.map(k => (
                  <button key={k.key} type="button" role="radio" aria-checked={draft.kind === k.key} onClick={() => setDraft(d => ({ ...d, kind: k.key }))}
                    className={`text-xs px-3 min-h-[32px] rounded-full border font-semibold ${draft.kind === k.key ? 'bg-navy text-white border-navy' : 'bg-white text-gray-600 border-gray-200'}`}>
                    {k.label}
                  </button>
                ))}
              </div>
              <textarea rows={2} value={draft.body} onChange={e => setDraft(d => ({ ...d, body: e.target.value.slice(0, 5000) }))}
                aria-label="Entry text" placeholder={draft.kind === 'task' ? 'What needs doing?' : draft.kind === 'call' ? 'What was discussed?' : 'Write a note…'} className={input} />
              <div className="flex items-center gap-2">
                {draft.kind === 'task' && (
                  <label className="flex items-center gap-2 text-xs text-gray-600">Due
                    <input type="date" value={draft.due_on} onChange={e => setDraft(d => ({ ...d, due_on: e.target.value }))} className="border border-gray-200 rounded-lg px-2 py-1 text-sm" />
                  </label>
                )}
                <span className="flex-1" />
                <button type="submit" disabled={!draft.body.trim()} className="px-4 min-h-[36px] bg-gold text-navy text-sm font-bold rounded-xl disabled:opacity-50">Add</button>
              </div>
            </form>
            {activities.length === 0 ? <p className="text-sm text-gray-500">No activity yet.</p> : (
              <ul className="space-y-2">
                {activities.map(a => (
                  <li key={a.id} className={`rounded-xl border px-3 py-2 ${a.kind === 'stage' ? 'border-dashed border-gray-200 bg-white' : 'border-gray-100 bg-white'}`}>
                    <div className="flex items-start gap-2">
                      {a.kind === 'task' && (
                        <button type="button" onClick={() => toggleTask(a)} aria-label={a.done_at ? 'Mark not done' : 'Mark done'} className="mt-0.5 text-green-700 flex-shrink-0">
                          {a.done_at ? <CheckSolid className="w-5 h-5" aria-hidden="true" /> : <CheckCircleIcon className="w-5 h-5 text-gray-400" aria-hidden="true" />}
                        </button>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm whitespace-pre-wrap ${a.done_at ? 'line-through text-gray-500' : 'text-gray-800'}`}>{a.body}</p>
                        <p className="text-[11px] text-gray-500 mt-0.5">
                          <span className="capitalize font-semibold">{a.kind}</span>
                          {a.due_on && ` · due ${format(parseISO(a.due_on), 'MMM d')}`}
                          {' · '}{a.author?.full_name || 'Admin'} · {formatDistanceToNow(new Date(a.created_at), { addSuffix: true })}
                        </p>
                      </div>
                      {a.kind !== 'stage' && (
                        <ConfirmDeleteButton title="Delete this entry?" onConfirm={() => removeActivity(a)} aria-label="Delete entry" className="p-1 text-gray-400 hover:text-red-600">
                          <TrashIcon className="w-4 h-4" aria-hidden="true" />
                        </ConfirmDeleteButton>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {account && (
            <div className="pt-2 border-t border-gray-100 flex justify-end">
              <ConfirmDeleteButton title={row.kind === 'lead' ? 'Delete this lead?' : 'Clear CRM notes?'}
                message={row.kind === 'lead' ? 'The lead and its notes and tasks are deleted.' : 'The stage, notes and tasks are deleted. The parish/org itself is not touched.'}
                onConfirm={removeAccount} className="text-xs text-red-700 font-semibold px-2 py-1">
                {row.kind === 'lead' ? 'Delete lead' : 'Clear CRM record'}
              </ConfirmDeleteButton>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}

const linkCls = 'inline-flex items-center gap-1 text-xs font-semibold text-navy border border-gray-200 rounded-lg px-2.5 min-h-[32px] bg-white hover:border-navy/40'
const label = (k) => STAGES.find(s => s.key === k)?.label ?? k

function ExtLink({ to, children }) {
  return <Link to={to} target="_blank" className={linkCls}>{children} <ArrowTopRightOnSquareIcon className="w-3 h-3" aria-hidden="true" /></Link>
}

function Fact({ k, v, warn }) {
  return (
    <div className="flex gap-1 min-w-0">
      <dt className="text-gray-500">{k}:</dt>
      <dd className={`font-semibold truncate ${warn ? 'text-orange-700' : 'text-navy'}`}>{v}</dd>
    </div>
  )
}

function formFrom(acc, row) {
  return {
    name: acc?.name ?? row.name ?? '',
    stage: acc?.stage ?? suggestedStage(row),
    next_follow_up: acc?.next_follow_up ?? '',
    contact_name: acc?.contact_name ?? '',
    contact_email: acc?.contact_email ?? '',
    contact_phone: acc?.contact_phone ?? '',
    tags: (acc?.tags ?? []).join(', '),
  }
}
