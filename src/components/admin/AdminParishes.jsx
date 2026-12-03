import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { format } from 'date-fns'
import {
  MagnifyingGlassIcon, PlusIcon, ArrowTopRightOnSquareIcon, BuildingLibraryIcon,
  CheckCircleIcon, XMarkIcon, UserPlusIcon,
} from '@heroicons/react/24/outline'
import { supabase, authJsonHeaders } from '../../lib/supabase'
import { containsIlike } from '../../utils/search'
import { checkUrl } from '../../utils/validate'
import { toast } from '../shared/Toast'
import Modal from '../shared/Modal'
import { Field } from './Customers'
import ParishJoinCode from '../parish/ParishJoinCode'
import { apiUrl } from '../../lib/platform'

const input = 'w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-navy bg-white'
const EMPTY = { name: '', diocese: '', address: '', city: '', state: '', zip: '', phone: '', email: '', website: '', description: '', is_official: true }

// Admin → Parishes: create parish profiles (from scratch or from a parish's
// "add us" application), find any parish and open its dashboard to edit it.
// Links from the application email land here with ?application=<id>.
export default function AdminParishes() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [apps, setApps] = useState(null)
  const [form, setForm] = useState(null) // { values, application }
  const [created, setCreated] = useState(null) // { parish, application }
  const [inviteKey, setInviteKey] = useState(0) // refreshes the invite list

  const loadApps = useCallback(async () => {
    const { data, error } = await supabase.from('parish_applications')
      .select('id, parish_name, diocese, city, state, contact_name, contact_email, contact_phone, parishioner_count, notes, status, created_at, created_parish_id, requested_by')
      .order('created_at', { ascending: false }).limit(100)
    if (error) toast.error('Could not load parish requests.')
    setApps(data ?? [])
    return data ?? []
  }, [])

  // Open the prefilled form when arriving from the application email
  useEffect(() => {
    const appId = searchParams.get('application')
    loadApps().then(list => {
      if (!appId) return
      const app = list.find(a => a.id === appId)
      if (!app) { toast.error('That parish request was not found.'); return }
      if (app.created_parish_id) { toast.success('This request already has a parish. Opening it below.'); return }
      setForm(fromApplication(app))
    })
  }, [searchParams, loadApps])

  function closeForm() {
    setForm(null)
    if (searchParams.get('application')) {
      const next = new URLSearchParams(searchParams); next.delete('application'); setSearchParams(next, { replace: true })
    }
  }

  async function dismiss(app) {
    const { error } = await supabase.from('parish_applications').update({ status: app.status === 'dismissed' ? 'new' : 'dismissed' }).eq('id', app.id)
    if (error) { toast.error('Could not update the request.'); return }
    loadApps()
  }

  const open = (apps ?? []).filter(a => !a.created_parish_id && a.status !== 'dismissed')
  const done = (apps ?? []).filter(a => a.created_parish_id || a.status === 'dismissed')

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-bold text-navy">Parishes</h2>
          <p className="text-sm text-gray-500">Create a parish, or open any parish's dashboard to edit it.</p>
        </div>
        <button type="button" onClick={() => setForm({ values: EMPTY, application: null })}
          className="inline-flex items-center gap-1 text-sm px-4 min-h-[40px] rounded-xl bg-gold text-navy font-bold flex-shrink-0">
          <PlusIcon className="w-4 h-4" aria-hidden="true" /> Create parish
        </button>
      </div>

      {/* Requests from the "Add your parish" form */}
      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm">
        <h3 className="px-4 py-3 border-b border-gray-50 text-sm font-bold text-navy">
          Requests to add a parish {open.length > 0 && <span className="ml-1 text-xs bg-gold/20 px-2 py-0.5 rounded-full">{open.length}</span>}
        </h3>
        {apps === null ? <p className="px-4 py-3 text-sm text-gray-500">Loading…</p>
          : open.length === 0 ? <p className="px-4 py-3 text-sm text-gray-500">No new requests.</p>
          : (
            <ul className="divide-y divide-gray-50">
              {open.map(a => <AppRow key={a.id} a={a} onSetUp={() => setForm(fromApplication(a))} onDismiss={() => dismiss(a)} />)}
            </ul>
          )}
        {done.length > 0 && (
          <details className="border-t border-gray-50">
            <summary className="px-4 py-2.5 text-xs font-semibold text-gray-500 cursor-pointer">Handled ({done.length})</summary>
            <ul className="divide-y divide-gray-50">
              {done.map(a => <AppRow key={a.id} a={a} onDismiss={() => dismiss(a)} />)}
            </ul>
          </details>
        )}
      </section>

      <InviteStatus refreshKey={inviteKey} onResent={() => setInviteKey(k => k + 1)} />

      <ParishFinder highlightId={searchParams.get('parish')} onInvited={() => setInviteKey(k => k + 1)} />

      {form && (
        <ParishForm initial={form.values} application={form.application} onClose={closeForm}
          onCreated={(parish) => { setCreated({ parish, application: form.application }); closeForm(); loadApps() }} />
      )}
      {created && <Handover parish={created.parish} application={created.application} onClose={() => setCreated(null)} onInvited={() => setInviteKey(k => k + 1)} />}
    </div>
  )
}

function AppRow({ a, onSetUp, onDismiss }) {
  return (
    <li className="px-4 py-3 flex items-start gap-3">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-navy">
          {a.parish_name}
          {a.requested_by && <span className="ml-2 align-middle text-[10px] font-semibold uppercase tracking-wide bg-sky-100 text-sky-800 rounded-full px-2 py-0.5">Parishioner request</span>}
        </p>
        <p className="text-xs text-gray-600">
          {[a.city && `${a.city}${a.state ? `, ${a.state}` : ''}`, a.diocese && `Diocese: ${a.diocese}`, a.parishioner_count && `${a.parishioner_count} parishioners`].filter(Boolean).join(' · ')}
        </p>
        <p className="text-xs text-gray-600">
          {a.requested_by && 'Asked by '}{a.contact_name}{a.contact_email && <> · <a href={`mailto:${a.contact_email}`} className="underline">{a.contact_email}</a></>}{a.contact_phone && ` · ${a.contact_phone}`}
        </p>
        {a.notes && <p className="text-xs text-gray-500 italic mt-1 line-clamp-2">{a.notes}</p>}
        <p className="text-[11px] text-gray-400 mt-0.5">{format(new Date(a.created_at), 'MMM d, yyyy')}</p>
      </div>
      <div className="flex flex-col gap-1.5 items-end flex-shrink-0">
        {a.created_parish_id ? (
          <Link to={`/parish-admin/${a.created_parish_id}`} className="inline-flex items-center gap-1 text-xs text-green-700 font-semibold">
            <CheckCircleIcon className="w-4 h-4" aria-hidden="true" /> Created · open
          </Link>
        ) : onSetUp && (
          <button type="button" onClick={onSetUp} className="text-xs px-3 min-h-[36px] rounded-lg bg-navy text-white font-bold">Set up parish</button>
        )}
        {!a.created_parish_id && (
          <button type="button" onClick={onDismiss} className="text-xs px-2 min-h-[28px] text-gray-500">
            {a.status === 'dismissed' ? 'Restore' : 'Dismiss'}
          </button>
        )}
      </div>
    </li>
  )
}

// Invited parish admins: Joined once they've signed in, else Invited with a
// Resend (a fresh link: the first one expires after 24 hours)
function InviteStatus({ refreshKey, onResent }) {
  const [rows, setRows] = useState(null)
  const [resending, setResending] = useState(null)
  useEffect(() => {
    supabase.rpc('admin_parish_invites').then(({ data }) => setRows(data ?? []))
  }, [refreshKey])
  if (!rows?.length) return null
  const waiting = rows.filter(r => !r.joined_at).length
  return (
    <section className="bg-white rounded-2xl border border-gray-100 shadow-sm">
      <h3 className="px-4 py-3 border-b border-gray-50 text-sm font-bold text-navy">
        Invited parish admins {waiting > 0 && <span className="ml-1 text-xs bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full">{waiting} waiting</span>}
      </h3>
      <ul className="divide-y divide-gray-50">
        {rows.map(r => (
          <li key={r.id} className="px-4 py-2.5 flex items-center gap-3 flex-wrap">
            <div className="flex-1 min-w-[12rem]">
              <p className="text-sm font-semibold text-navy">{r.full_name || r.email} <span className="font-normal text-gray-500">· {r.parish_name}</span></p>
              <p className="text-[11px] text-gray-500">{r.email} · invited {format(new Date(r.invited_at), 'MMM d')}{r.send_count > 1 ? ` (sent ${r.send_count}×)` : ''}</p>
            </div>
            {r.joined_at ? (
              <span className="text-xs font-semibold text-green-800 bg-green-50 rounded-full px-2.5 py-1 inline-flex items-center gap-1">
                <CheckCircleIcon className="w-4 h-4" aria-hidden="true" /> Joined {format(new Date(r.joined_at), 'MMM d')}
              </span>
            ) : (
              <>
                <span className="text-xs font-semibold text-amber-900 bg-amber-50 rounded-full px-2.5 py-1">Invited</span>
                <button type="button" onClick={() => setResending(r)} className="text-xs px-3 min-h-[34px] rounded-lg border border-navy text-navy font-bold">
                  Resend
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {resending && (
        <Handover parish={{ id: resending.parish_id, name: resending.parish_name }} justCreated={false}
          initialEmail={resending.email} initialName={resending.full_name || ''}
          onInvited={onResent} onClose={() => setResending(null)} />
      )}
    </section>
  )
}

function ParishFinder({ highlightId, onInvited }) {
  const [inviting, setInviting] = useState(null)
  const [q, setQ] = useState('')
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    const term = q.trim()
    if (!term && !highlightId) { setRows([]); return }
    setBusy(true)
    const t = setTimeout(async () => {
      let query = supabase.from('parishes').select('id, name, city, state, diocese, is_official, join_code').limit(15)
      query = term ? query.or(`name.ilike.${containsIlike(term)},city.ilike.${containsIlike(term)},zip.ilike.${containsIlike(term)}`).order('name') : query.eq('id', highlightId)
      const { data } = await query
      if (!live) return
      const ids = (data ?? []).map(p => p.id)
      const { data: teams } = ids.length ? await supabase.from('parish_admins').select('parish_id').in('parish_id', ids) : { data: [] }
      if (!live) return
      const managed = new Set((teams ?? []).map(t => t.parish_id))
      setRows((data ?? []).map(p => ({ ...p, managed: managed.has(p.id) })))
      setBusy(false)
    }, 300)
    return () => { live = false; clearTimeout(t) }
  }, [q, highlightId])

  return (
    <section className="bg-white rounded-2xl border border-gray-100 shadow-sm">
      <h3 className="px-4 pt-3 text-sm font-bold text-navy">Find any parish</h3>
      <div className="p-4 pt-2">
        <div className="relative">
          <MagnifyingGlassIcon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" aria-hidden="true" />
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Name, city or ZIP…" aria-label="Search parishes"
            className="w-full pl-9 pr-3 min-h-[40px] text-sm rounded-xl border border-gray-200 focus:outline-none focus:border-navy" />
        </div>
      </div>
      {busy && rows.length === 0 ? <p className="px-4 pb-3 text-sm text-gray-500">Searching…</p> : rows.length > 0 && (
        <ul className="divide-y divide-gray-50 border-t border-gray-50">
          {rows.map(p => (
            <li key={p.id} className={`px-4 py-2.5 flex items-center gap-3 ${p.id === highlightId ? 'bg-gold/10' : ''}`}>
              <BuildingLibraryIcon className="w-5 h-5 text-navy flex-shrink-0" aria-hidden="true" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-navy truncate">{p.name}</p>
                <p className="text-[11px] text-gray-500 truncate">
                  {[p.city && `${p.city}${p.state ? `, ${p.state}` : ''}`, p.diocese, p.join_code && `code ${p.join_code}`, p.managed ? 'has a team' : 'no team yet'].filter(Boolean).join(' · ')}
                </p>
              </div>
              <Link to={`/parish/${p.id}`} target="_blank" className="text-xs text-gray-600 underline flex-shrink-0">Page</Link>
              <button type="button" onClick={() => setInviting(p)} className="text-xs px-3 min-h-[34px] rounded-lg border border-navy text-navy font-bold flex-shrink-0">
                Invite admin
              </button>
              <Link to={`/parish-admin/${p.id}`} className="text-xs px-3 min-h-[34px] inline-flex items-center rounded-lg bg-navy text-white font-bold flex-shrink-0">
                Edit dashboard
              </Link>
            </li>
          ))}
        </ul>
      )}
      {inviting && <Handover parish={inviting} justCreated={false} onClose={() => setInviting(null)} onInvited={onInvited} />}
    </section>
  )
}

function ParishForm({ initial, application, onClose, onCreated }) {
  const [f, setF] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [matches, setMatches] = useState([])
  const set = (k) => (e) => setF(s => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))

  // Possible duplicates: same name (or close) nearby
  useEffect(() => {
    const name = f.name.trim()
    if (name.length < 4) { setMatches([]); return }
    let live = true
    const t = setTimeout(async () => {
      const core = name.replace(/\b(parish|church|the|of|st\.?|saint)\b/gi, ' ').replace(/\s+/g, ' ').trim() || name
      let query = supabase.from('parishes').select('id, name, city, state').ilike('name', `%${core}%`).limit(5)
      if (f.state.trim()) query = query.ilike('state', f.state.trim())
      const { data } = await query
      if (live) setMatches(data ?? [])
    }, 400)
    return () => { live = false; clearTimeout(t) }
  }, [f.name, f.state])

  async function save(e) {
    e.preventDefault()
    if (!f.name.trim()) return
    // "testparish.org" is fine: https:// is added (checkUrl)
    const site = checkUrl(f.website, 'website')
    if (site.error) { toast.error(site.error); return }
    setSaving(true)
    const clean = (v) => v.trim() || null
    const row = {
      name: f.name.trim(), diocese: clean(f.diocese), address: clean(f.address), city: clean(f.city),
      state: clean(f.state)?.toUpperCase() ?? null, zip: clean(f.zip), phone: clean(f.phone), email: clean(f.email),
      website: site.value, description: clean(f.description), is_official: f.is_official, data_source: 'admin',
    }
    // Map pin (non-blocking)
    const where = [row.address, row.city, row.state, row.zip].filter(Boolean)
    if (where.length >= 2) {
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(where.join(', '))}&format=json&limit=1&countrycodes=us`)
        const json = await res.json()
        if (json?.[0]) { row.latitude = parseFloat(json[0].lat); row.longitude = parseFloat(json[0].lon) }
      } catch { /* no pin is fine */ }
    }
    const { data, error } = await supabase.from('parishes').insert(row).select('id, name, city, state, email').single()
    if (error) { setSaving(false); toast.error('Could not create the parish: ' + error.message); return }
    if (application) {
      await supabase.from('parish_applications').update({ created_parish_id: data.id, status: 'created' }).eq('id', application.id)
    }
    setSaving(false)
    toast.success(`${data.name} created.`)
    onCreated(data)
  }

  return (
    <Modal isOpen onClose={onClose} title={application ? `Set up ${application.parish_name}` : 'Create a parish'} size="lg">
      <form onSubmit={save} className="space-y-3 max-h-[75vh] overflow-y-auto pr-1">
        {application && (
          <p className="text-xs text-gray-600 bg-gray-50 rounded-xl px-3 py-2">
            Filled in from {application.contact_name || 'the'} request. Their own contact details are for the handover step, so add the parish office's phone and email here if you have them.
          </p>
        )}
        <Field label="Parish name *"><input required value={f.name} onChange={set('name')} maxLength={200} className={input} /></Field>
        {matches.length > 0 && (
          <div className="text-xs bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-amber-900">
            <p className="font-semibold mb-1">Already in inFold? Check before creating a duplicate:</p>
            <ul className="space-y-0.5">
              {matches.map(m => (
                <li key={m.id}>
                  {m.name}{m.city ? ` — ${m.city}, ${m.state || ''}` : ''}{' '}
                  <Link to={`/parish-admin/${m.id}`} className="underline font-semibold">open its dashboard</Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        <Field label="Diocese"><input value={f.diocese} onChange={set('diocese')} maxLength={200} className={input} /></Field>
        <Field label="Street address"><input value={f.address} onChange={set('address')} maxLength={300} className={input} /></Field>
        <div className="grid grid-cols-6 gap-3">
          <div className="col-span-3"><Field label="City"><input value={f.city} onChange={set('city')} maxLength={100} className={input} /></Field></div>
          <div className="col-span-1"><Field label="State"><input value={f.state} onChange={set('state')} maxLength={2} placeholder="MA" className={input} /></Field></div>
          <div className="col-span-2"><Field label="ZIP"><input value={f.zip} onChange={set('zip')} maxLength={10} inputMode="numeric" className={input} /></Field></div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Parish office phone"><input type="tel" value={f.phone} onChange={set('phone')} maxLength={40} className={input} /></Field>
          <Field label="Parish office email"><input type="email" value={f.email} onChange={set('email')} maxLength={320} className={input} /></Field>
        </div>
        <Field label="Website"><input type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" value={f.website} onChange={set('website')} placeholder="stmaryparish.org" maxLength={500} className={input} /></Field>
        <Field label="About the parish"><textarea rows={3} value={f.description} onChange={set('description')} maxLength={2000} className={input} /></Field>
        <label className="flex items-center gap-2 text-sm text-navy">
          <input type="checkbox" checked={f.is_official} onChange={set('is_official')} className="w-4 h-4" />
          Verified parish (shows the verified badge)
        </label>
        <p className="text-xs text-gray-500">Mass and confession times, the bulletin, giving link and welcome message are set in the parish's dashboard after you create it.</p>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 min-h-[40px] text-sm text-gray-500">Cancel</button>
          <button type="submit" disabled={saving || !f.name.trim()} className="px-5 min-h-[40px] bg-gold text-navy text-sm font-bold rounded-xl disabled:opacity-50">
            {saving ? 'Creating…' : 'Create parish'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// After creating: hand the parish to its contact (if they have an account,
// make them its admin now; otherwise email them how to claim it)
function Handover({ parish, application, onClose, justCreated = true, onInvited, initialEmail = '', initialName = '' }) {
  // A parishioner's request: their email isn't the parish's, so start blank
  const [email, setEmail] = useState(initialEmail || (application?.requested_by ? '' : (application?.contact_email || '')))
  const [name, setName] = useState(initialName || (application?.requested_by ? '' : (application?.contact_name || '')))
  const [found, setFound] = useState(undefined) // undefined = not looked up, null = no account
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null) // { email, isNew, emailed, trial }
  // Start the no-card trial for them, so they land on a working dashboard
  const [startTrial, setStartTrial] = useState(true)
  const [tier, setTier] = useState('medium')

  const lookup = useCallback(async (addr) => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr.trim())) { setFound(undefined); return }
    const { data, error } = await supabase.rpc('admin_find_user_by_email', { p_email: addr })
    if (!error) setFound(data?.[0] ?? null)
  }, [])
  useEffect(() => { if (email) lookup(email) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Server side (admin-parish-invite): makes them admin and emails one link.
  // New account: the link sets their password. Existing: it signs them in.
  async function invite(e) {
    e.preventDefault()
    setBusy(true)
    const { data, error } = await supabase.functions.invoke('admin-parish-invite', {
      body: { parish_id: parish.id, email: email.trim(), full_name: name.trim() },
    })
    if (error || !data?.ok) {
      setBusy(false)
      let msg = data?.error
      try { msg = msg || (await error?.context?.json())?.error } catch { /* not json */ }
      toast.error('Could not invite: ' + (msg || error?.message || 'unknown error'))
      return
    }
    let trial = null
    if (startTrial) {
      try {
        const res = await fetch(apiUrl('/api/create-parish-checkout-session'), {
          method: 'POST', headers: await authJsonHeaders(),
          body: JSON.stringify({ action: 'admin-start-trial', parishId: parish.id, tierKey: tier, adminUserId: data.userId, email: email.trim() }),
        })
        const out = await res.json().catch(() => ({}))
        trial = res.ok ? (out.already ? 'already' : 'started') : 'failed'
      } catch { trial = 'failed' }
    }
    setBusy(false)
    setDone({ email: email.trim(), isNew: data.isNew, emailed: data.emailed, trial })
    onInvited?.()
  }

  return (
    <Modal isOpen onClose={onClose} title={justCreated ? `${parish.name} is created` : `Invite an admin for ${parish.name}`}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2 items-center">
          <Link to={`/parish-admin/${parish.id}`} className="inline-flex items-center gap-1 text-sm px-4 min-h-[40px] rounded-xl bg-navy text-white font-bold">
            Open its dashboard
          </Link>
          <Link to={`/parish/${parish.id}`} target="_blank" className="inline-flex items-center gap-1 text-sm px-3 min-h-[40px] rounded-xl border border-gray-200 text-navy font-semibold">
            Public page <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
          <ParishJoinCode parishId={parish.id} parishName={parish.name} compact />
        </div>

        {application?.requested_by && (
          <p className="text-sm text-gray-700 bg-sky-50 rounded-xl px-3 py-2">
            {application.contact_name || 'The parishioner'} asked for this parish. They now follow it and were notified.
          </p>
        )}

        <section className="bg-gray-50 rounded-2xl p-3 space-y-2">
          <h3 className="text-sm font-bold text-navy">Invite the pastor or parish admin</h3>
          {done ? (
            <div className="text-sm text-green-800 bg-green-50 border border-green-200 rounded-xl px-3 py-2 space-y-1" role="status">
              <p className="flex items-center gap-1 font-semibold"><CheckCircleIcon className="w-4 h-4" aria-hidden="true" /> {done.email} now manages {parish.name}.</p>
              <p>{done.emailed
                ? (done.isNew
                  ? 'We emailed them a link to choose their password. Their dashboard opens right after.'
                  : 'They already had an account. We emailed them a link that opens their dashboard.')
                : 'The email did not send. They can sign in at app.getinfold.app (new accounts: "Forgot password").'}</p>
              {done.trial === 'started' && <p>Their 90-day free trial has started (no card needed), so the full dashboard is open.</p>}
              {done.trial === 'already' && <p>The parish already has a plan.</p>}
              {done.trial === 'failed' && <p className="text-amber-800">The free trial didn't start. They can start it from the dashboard.</p>}
            </div>
          ) : (
            <form onSubmit={invite} className="space-y-2">
              <p className="text-xs text-gray-600">
                They get one email with a link. New to inFold? The link creates their account and asks them to choose a password. No default passwords, nothing to search for.
              </p>
              <div className="grid sm:grid-cols-2 gap-2">
                <Field label="Their name">
                  <input value={name} onChange={e => setName(e.target.value)} maxLength={120} placeholder="Fr. John Smith" className={input} />
                </Field>
                <Field label="Their email *">
                  <input type="email" required value={email} onChange={e => { setEmail(e.target.value); setFound(undefined) }}
                    onBlur={() => lookup(email)} className={input} />
                </Field>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <label className="flex items-center gap-2 text-sm text-navy min-h-[36px]">
                  <input type="checkbox" checked={startTrial} onChange={e => setStartTrial(e.target.checked)} className="w-4 h-4 accent-navy" />
                  Start their 90-day free trial (no card)
                </label>
                {startTrial && (
                  <label className="flex items-center gap-2 text-sm text-gray-700">
                    Size
                    <select value={tier} onChange={e => setTier(e.target.value)} className="border border-gray-200 rounded-lg px-2 py-1 text-sm bg-white">
                      <option value="small">Small (under 200)</option>
                      <option value="medium">Medium (200–500)</option>
                      <option value="large">Large (500–1,500)</option>
                      <option value="cathedral">Cathedral (1,500+)</option>
                    </select>
                  </label>
                )}
              </div>
              {found !== undefined && (
                <p className="text-xs text-gray-600">{found ? `${found.full_name || 'This person'} already has an inFold account: they'll get a sign-in link.` : 'No inFold account yet: the link creates one.'}</p>
              )}
              <button type="submit" disabled={busy || !email.trim()}
                className="inline-flex items-center gap-1 text-sm px-4 min-h-[40px] rounded-xl bg-gold text-navy font-bold disabled:opacity-50">
                <UserPlusIcon className="w-4 h-4" aria-hidden="true" /> {busy ? 'Inviting…' : 'Invite and make parish admin'}
              </button>
            </form>
          )}
        </section>
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="inline-flex items-center gap-1 text-sm text-gray-500 px-3 min-h-[36px]">
            <XMarkIcon className="w-4 h-4" aria-hidden="true" /> Done
          </button>
        </div>
      </div>
    </Modal>
  )
}

function fromApplication(a) {
  return {
    application: a,
    values: { ...EMPTY, name: a.parish_name || '', diocese: a.diocese || '', city: a.city || '', state: /^[a-z]{2}$/i.test((a.state || '').trim()) ? a.state.trim().toUpperCase() : '' },
  }
}
