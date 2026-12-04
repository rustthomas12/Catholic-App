import { useCallback, useEffect, useState } from 'react'
import { format, formatDistanceToNow, parseISO } from 'date-fns'
import { ArrowPathIcon, ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline'
import { supabase } from '../../lib/supabase'
import { toast } from '../shared/Toast'

const SUPABASE_REF = (() => {
  try { return new URL(import.meta.env.VITE_SUPABASE_URL).hostname.split('.')[0] } catch { return null }
})()
const STRIPE_TEST = String(import.meta.env.VITE_STRIPE_PUBLIC_KEY || '').startsWith('pk_test')

// Every outside console you need to run inFold, in one place
const OPS_LINKS = [
  { group: 'Data', links: [
    { label: 'Supabase dashboard', href: SUPABASE_REF ? `https://supabase.com/dashboard/project/${SUPABASE_REF}` : 'https://supabase.com/dashboard' },
    { label: 'Supabase logs', href: SUPABASE_REF ? `https://supabase.com/dashboard/project/${SUPABASE_REF}/logs/explorer` : 'https://supabase.com/dashboard' },
    { label: 'Edge functions', href: SUPABASE_REF ? `https://supabase.com/dashboard/project/${SUPABASE_REF}/functions` : 'https://supabase.com/dashboard' },
    { label: 'Auth users', href: SUPABASE_REF ? `https://supabase.com/dashboard/project/${SUPABASE_REF}/auth/users` : 'https://supabase.com/dashboard' },
  ] },
  { group: 'Money', links: [
    { label: `Stripe${STRIPE_TEST ? ' (test mode)' : ''}`, href: `https://dashboard.stripe.com${STRIPE_TEST ? '/test' : ''}/dashboard` },
    { label: 'Stripe subscriptions', href: `https://dashboard.stripe.com${STRIPE_TEST ? '/test' : ''}/subscriptions` },
    { label: 'Stripe webhooks', href: `https://dashboard.stripe.com${STRIPE_TEST ? '/test' : ''}/webhooks` },
  ] },
  { group: 'Web & builds', links: [
    { label: 'Vercel', href: 'https://vercel.com/dashboard' },
    { label: 'GitHub Actions', href: 'https://github.com/rustthomas12/Catholic-App/actions' },
    { label: 'Release phone apps', href: 'https://github.com/rustthomas12/Catholic-App/actions/workflows/mobile.yml' },
  ] },
  { group: 'App stores', links: [
    { label: 'App Store Connect', href: 'https://appstoreconnect.apple.com/apps' },
    { label: 'Google Play Console', href: 'https://play.google.com/console' },
    { label: 'Firebase (testers, push)', href: 'https://console.firebase.google.com' },
  ] },
]

export default function AdminHealth() {
  const [h, setH] = useState(null)
  const [errors, setErrors] = useState([])
  const [push, setPush] = useState(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    const [{ data, error }, errs, asks] = await Promise.all([
      supabase.rpc('admin_health'),
      supabase.from('client_errors').select('message, path, platform, created_at')
        .gte('created_at', new Date(Date.now() - 7 * 864e5).toISOString()).order('created_at', { ascending: false }).limit(500),
      supabase.rpc('admin_push_asks'),
    ])
    setPush(asks.data)
    if (error) toast.error('Could not load health.')
    setH(data)
    // Group the week's errors by message so repeats stand out
    const groups = {}
    for (const e of errs.data ?? []) {
      const key = (e.message || 'Unknown error').slice(0, 160)
      groups[key] ??= { message: key, count: 0, last: e.created_at, paths: new Set(), platforms: new Set() }
      groups[key].count++
      if (e.path) groups[key].paths.add(e.path)
      if (e.platform) groups[key].platforms.add(e.platform)
    }
    setErrors(Object.values(groups).sort((a, b) => b.count - a.count).slice(0, 10))
    setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])

  if (!h) return <p className="text-sm text-gray-500">{loading ? 'Loading…' : 'Could not load health.'}</p>

  const lastBilling = h.last_billing_event ? new Date(h.last_billing_event) : null

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-navy">App health</h2>
        <button type="button" onClick={load} disabled={loading} className="inline-flex items-center gap-1 text-sm text-navy font-semibold px-3 min-h-[36px] rounded-xl border border-gray-200 bg-white disabled:opacity-50">
          <ArrowPathIcon className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
        </button>
      </div>

      <Group title="People">
        <Tile label="Users" value={h.users_total} />
        <Tile label="Active today" value={h.active_1d} />
        <Tile label="Active 7 days" value={h.active_7d} hint={h.users_total ? `${Math.round((h.active_7d / h.users_total) * 100)}% of users` : null} />
        <Tile label="Active 30 days" value={h.active_30d} />
        <Tile label="New this week" value={h.signups_7d} hint={`${h.signups_30d} in 30 days`} />
      </Group>

      <Group title="Activity (7 days)">
        <Tile label="Posts" value={h.posts_7d} />
        <Tile label="Prayer requests" value={h.prayers_7d} />
        <Tile label="Direct messages" value={h.messages_7d} />
        <Tile label="Push devices" value={h.push_devices} />
      </Group>

      <Group title="Needs attention">
        <Tile label="App errors 24h" value={h.errors_24h} warn={h.errors_24h > 0} hint={`${h.errors_7d} this week`} />
        <Tile label="Open flags" value={h.open_flags} warn={h.open_flags > 0} />
        <Tile label="Open reports" value={h.open_reports} warn={h.open_reports > 0} />
        <Tile label="Pastors to verify" value={h.pending_pastors} warn={h.pending_pastors > 0} />
        <Tile label="Trials ending ≤7d, no card" value={h.trials_ending_7d_no_card} warn={h.trials_ending_7d_no_card > 0} />
        <Tile label="Integration failures" value={h.integration_failures_7d} warn={h.integration_failures_7d > 0} hint="7 days" />
        <Tile label="Last Stripe update" value={lastBilling ? formatDistanceToNow(lastBilling, { addSuffix: true }) : 'Never'}
          hint={lastBilling ? format(lastBilling, 'MMM d, h:mm a') : 'No subscription changes yet'} small />
      </Group>

      <div className="grid md:grid-cols-2 gap-4">
        <Bars title="New users per day (30 days)" data={h.signups_by_day} />
        <Bars title="People posting per day (30 days)" data={h.active_by_day} />
      </div>

      {push && <PushAsks data={push} />}

      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm">
        <h3 className="px-4 py-3 border-b border-gray-50 text-sm font-bold text-navy">Top app errors this week</h3>
        {errors.length === 0 ? <p className="px-4 py-3 text-sm text-gray-500">No errors reported this week.</p> : (
          <ul className="divide-y divide-gray-50">
            {errors.map(e => (
              <li key={e.message} className="px-4 py-2.5 flex items-start gap-3">
                <span className="text-xs font-bold bg-red-50 text-red-700 rounded-full px-2 py-0.5 flex-shrink-0 tabular-nums">{e.count}×</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-gray-800 break-words">{e.message}</p>
                  <p className="text-[11px] text-gray-500 truncate">
                    {[...e.platforms].join(', ')} · {[...e.paths].slice(0, 3).join(', ')} · last {formatDistanceToNow(new Date(e.last), { addSuffix: true })}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {h.health_alerts?.length > 0 && (
        <section className="bg-white rounded-2xl border border-gray-100 shadow-sm">
          <h3 className="px-4 py-3 border-b border-gray-50 text-sm font-bold text-navy">Automatic alerts sent</h3>
          <ul className="divide-y divide-gray-50">
            {h.health_alerts.map(a => (
              <li key={a.key} className="px-4 py-2.5">
                <p className="text-sm font-semibold text-navy">{a.key.replace(/_/g, ' ')}</p>
                <p className="text-[11px] text-gray-500">{a.last_sent_at ? formatDistanceToNow(new Date(a.last_sent_at), { addSuffix: true }) : ''}{a.detail ? ` · ${a.detail}` : ''}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Consoles</h3>
        <div className="grid sm:grid-cols-2 gap-3">
          {OPS_LINKS.map(g => (
            <div key={g.group} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3">
              <p className="text-xs font-bold text-navy mb-2">{g.group}</p>
              <ul className="space-y-1">
                {g.links.map(l => (
                  <li key={l.label}>
                    <a href={l.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-navy hover:underline">
                      {l.label} <ArrowTopRightOnSquareIcon className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

function Group({ title, children }) {
  return (
    <section>
      <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{title}</h3>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{children}</div>
    </section>
  )
}

function Tile({ label, value, hint, warn, small }) {
  return (
    <div className={`bg-white rounded-xl border shadow-sm p-3 ${warn ? 'border-orange-300' : 'border-gray-100'}`}>
      <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">{label}</p>
      <p className={`${small ? 'text-base' : 'text-xl'} font-bold tabular-nums ${warn ? 'text-orange-700' : 'text-navy'}`}>{value ?? '—'}</p>
      {hint && <p className="text-[11px] text-gray-500">{hint}</p>}
    </div>
  )
}

// Simple bar chart: one bar per day, tooltip on hover/focus, total in the title
function Bars({ title, data = [] }) {
  const max = Math.max(1, ...data.map(d => d.n))
  const total = data.reduce((s, d) => s + d.n, 0)
  return (
    <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
      <div className="flex items-baseline justify-between mb-3">
        <h3 className="text-sm font-bold text-navy">{title}</h3>
        <span className="text-xs text-gray-500 tabular-nums">{total} total · peak {max === 1 && total === 0 ? 0 : max}</span>
      </div>
      <div className="flex items-end gap-[2px] h-24" role="img" aria-label={`${title}: ${total} total`}>
        {data.map(d => (
          <div key={d.day} className="flex-1 h-full flex items-end group relative" title={`${format(parseISO(d.day), 'MMM d')}: ${d.n}`}>
            <div className={`w-full rounded-t-sm ${d.n ? 'bg-navy group-hover:bg-gold' : 'bg-gray-100'}`} style={{ height: d.n ? `${Math.max(6, (d.n / max) * 100)}%` : '2px' }} />
          </div>
        ))}
      </div>
      {data.length > 0 && (
        <div className="flex justify-between text-[10px] text-gray-500 mt-1">
          <span>{format(parseISO(data[0].day), 'MMM d')}</span><span>Today</span>
        </div>
      )}
    </section>
  )
}

const ASK_LABELS = {
  onboarding: 'Onboarding screen', banner: 'General pop-up', event: 'After saying "going" to an event', post: 'After posting',
  prayer: 'After a prayer request', group: 'After joining a group', message: 'After sending a message', alerts: 'Alerts page', home: 'Home card',
}

// How each request to turn on notifications does (migration 129)
function PushAsks({ data }) {
  const pct = data.people ? Math.round((data.people_on / data.people) * 100) : 0
  return (
    <section className="bg-white rounded-2xl border border-gray-100 shadow-sm">
      <h3 className="px-4 py-3 border-b border-gray-50 text-sm font-bold text-navy">
        Notifications on: {data.people_on} of {data.people} people ({pct}%)
      </h3>
      {data.asks.length === 0 ? <p className="px-4 py-3 text-sm text-gray-500">Nobody has been asked in the last 30 days.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-gray-500">
              <th className="px-4 py-2 font-semibold">Asked (30 days)</th>
              {['People who saw it', 'Tapped Turn on', 'Came on', 'Refused', 'Failed'].map(h => <th key={h} className="px-3 py-2 font-semibold text-right">{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-gray-50">
              {data.asks.map(a => (
                <tr key={a.source}>
                  <td className="px-4 py-2 text-navy">{ASK_LABELS[a.source] ?? a.source}</td>
                  {[a.shown, a.yes, a.turned_on, a.refused, a.failed].map((n, i) => <td key={i} className="px-3 py-2 text-right tabular-nums">{n}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
