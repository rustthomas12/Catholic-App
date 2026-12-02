import { supabase } from './supabase'

// Data layer for Admin → Customers (migration 119). Platform admins only;
// RLS and the RPCs refuse everyone else.

export const STAGES = [
  { key: 'lead',      label: 'Lead',        tone: 'bg-gray-100 text-gray-700' },
  { key: 'contacted', label: 'Contacted',   tone: 'bg-sky-100 text-sky-800' },
  { key: 'demo',      label: 'Demo',        tone: 'bg-indigo-100 text-indigo-800' },
  { key: 'trial',     label: 'Trial',       tone: 'bg-amber-100 text-amber-800' },
  { key: 'customer',  label: 'Customer',    tone: 'bg-green-100 text-green-800' },
  { key: 'at_risk',   label: 'At risk',     tone: 'bg-orange-100 text-orange-800' },
  { key: 'churned',   label: 'Churned',     tone: 'bg-red-100 text-red-800' },
  { key: 'not_a_fit', label: 'Not a fit',   tone: 'bg-gray-100 text-gray-500' },
]
export const stageInfo = (k) => STAGES.find(s => s.key === k) ?? STAGES[0]

export const KIND_LABEL = { parish: 'Parish', org: 'Organization', diocese: 'Diocese', lead: 'Lead' }

export const ACTIVITY_KINDS = [
  { key: 'note', label: 'Note' },
  { key: 'call', label: 'Call' },
  { key: 'email', label: 'Email' },
  { key: 'meeting', label: 'Meeting' },
  { key: 'task', label: 'Task' },
]

/** Stage suggested by the billing state, for accounts not yet in the CRM */
export function suggestedStage(row) {
  if (row.stage) return row.stage
  if (row.status === 'active') return row.cancels_at ? 'at_risk' : 'customer'
  if (row.status === 'trialing') return 'trial'
  if (['canceled', 'cancelled', 'unpaid', 'incomplete_expired'].includes(row.status)) return 'churned'
  if (row.status === 'past_due' || row.status === 'paused') return 'at_risk'
  return 'lead'
}

export function stripeCustomerUrl(id) {
  if (!id) return null
  const test = String(import.meta.env.VITE_STRIPE_PUBLIC_KEY || '').startsWith('pk_test')
  return `https://dashboard.stripe.com${test ? '/test' : ''}/customers/${id}`
}

export function entityLinks(row) {
  if (row.kind === 'parish') return { page: `/parish/${row.entity_id}`, dashboard: `/parish-admin/${row.entity_id}` }
  if (row.kind === 'org') return { page: `/organization/${row.entity_id}`, dashboard: `/org-admin/${row.entity_id}` }
  if (row.kind === 'diocese') return { dashboard: `/diocese-admin/${row.entity_id}` }
  return {}
}

export async function loadCustomers() {
  const { data, error } = await supabase.rpc('admin_customers')
  return { rows: data ?? [], error }
}

export async function loadDemand() {
  const { data, error } = await supabase.rpc('admin_demand')
  return { rows: data ?? [], error }
}

export async function loadContacts(kind, id) {
  if (!id || kind === 'lead') return { contacts: [] }
  const { data, error } = await supabase.rpc('admin_account_contacts', { p_kind: kind, p_id: id })
  return { contacts: data ?? [], error }
}

/** Returns the CRM account for a customer row, creating it the first time */
export async function ensureAccount(row, userId) {
  if (row.crm_id) {
    const { data, error } = await supabase.from('crm_accounts').select('*').eq('id', row.crm_id).single()
    return { account: data, error }
  }
  const link = row.kind === 'parish' ? { parish_id: row.entity_id }
    : row.kind === 'org' ? { org_id: row.entity_id }
    : row.kind === 'diocese' ? { diocese_id: row.entity_id } : {}
  const { data, error } = await supabase.from('crm_accounts')
    .insert({ kind: row.kind, ...link, name: row.name, stage: suggestedStage(row), created_by: userId })
    .select('*').single()
  return { account: data, error }
}

export async function createLead({ name, contact_name, contact_email, contact_phone, parish_id, note }, userId) {
  const base = parish_id ? { kind: 'parish', parish_id } : { kind: 'lead' }
  const { data, error } = await supabase.from('crm_accounts').insert({
    ...base, name, stage: 'lead', created_by: userId,
    contact_name: contact_name || null, contact_email: contact_email || null, contact_phone: contact_phone || null,
  }).select('*').single()
  if (!error && note) await addActivity(data.id, { kind: 'note', body: note }, userId)
  return { account: data, error }
}

export async function updateAccount(id, patch) {
  const { data, error } = await supabase.from('crm_accounts').update(patch).eq('id', id).select('*').single()
  return { account: data, error }
}

export async function deleteAccount(id) {
  return supabase.from('crm_accounts').delete().eq('id', id)
}

export async function listActivities(accountId) {
  const { data, error } = await supabase.from('crm_activities')
    .select('id, kind, body, due_on, done_at, created_at, author:profiles!created_by(full_name)')
    .eq('account_id', accountId).order('created_at', { ascending: false }).limit(200)
  return { activities: data ?? [], error }
}

export async function addActivity(accountId, { kind, body, due_on }, userId) {
  const { data, error } = await supabase.from('crm_activities')
    .insert({ account_id: accountId, kind, body: body.trim(), due_on: kind === 'task' ? (due_on || null) : null, created_by: userId })
    .select('id, kind, body, due_on, done_at, created_at, author:profiles!created_by(full_name)').single()
  return { activity: data, error }
}

export async function setTaskDone(id, done) {
  return supabase.from('crm_activities').update({ done_at: done ? new Date().toISOString() : null }).eq('id', id)
}

export async function deleteActivity(id) {
  return supabase.from('crm_activities').delete().eq('id', id)
}

/** Open tasks across all accounts, soonest first */
export async function listOpenTasks() {
  const { data, error } = await supabase.from('crm_activities')
    .select('id, body, due_on, created_at, account:crm_accounts!account_id(id, name, kind, parish_id, org_id, diocese_id)')
    .eq('kind', 'task').is('done_at', null)
    .order('due_on', { ascending: true, nullsFirst: false }).limit(200)
  return { tasks: data ?? [], error }
}

export function toCsv(rows) {
  const cols = ['kind', 'name', 'city', 'state', 'plan', 'status', 'stage', 'mrr', 'trial_ends_at', 'cancels_at',
    'has_payment_method', 'team_count', 'audience_count', 'posts_30d', 'next_follow_up', 'tags']
  const esc = (v) => {
    const s = v == null ? '' : Array.isArray(v) ? v.join('; ') : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = rows.map(r => cols.map(c => esc(c === 'mrr' ? (r.mrr_cents / 100).toFixed(2) : c === 'stage' ? suggestedStage(r) : r[c])).join(','))
  return [cols.join(','), ...lines].join('\n')
}
