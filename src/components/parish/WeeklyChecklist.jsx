import { useEffect, useState } from 'react'
import { format, startOfWeek, endOfWeek, addDays, parseISO } from 'date-fns'
import { es as esLocale } from 'date-fns/locale'
import { CheckCircleIcon } from '@heroicons/react/24/outline'
import { CheckCircleIcon as CheckSolid } from '@heroicons/react/24/solid'
import { supabase } from '../../lib/supabase'
import { toast } from '../shared/Toast'
import i18n from '../../utils/i18n'
import { tx } from '../../utils/tx'
import { upcomingObservances } from '../../utils/holyDays'
import { adorationDates, adorationSlots } from '../../utils/adoration'
import { announcement as adorationAnnouncement } from './adorationText'

// Parish dashboard, once setup is done: "This week" — what to tell the
// parish this week. Holy days (US rules, utils/holyDays), big weekdays and
// seasons, upcoming events, adoration hours nobody has taken, and the weekly
// basics. Most items tick themselves: an announcement that names the feast
// or event, a bulletin uploaded since Monday. The rest are ticked by hand,
// shared with the whole parish team (parish_week_ticks, migration 138).
// A Monday alert (send_parish_weekly) brings the team here.

const WINDOW_DAYS = 8
const loc = () => (i18n.language === 'es' ? { locale: esLocale } : undefined)
const fmt = (d, pattern) => format(d, pattern, loc())
const longDate = (d) => fmt(d, i18n.language === 'es' ? "EEEE d 'de' MMMM" : 'EEEE, MMMM d')
const shortDate = (d) => fmt(d, i18n.language === 'es' ? 'EEE d MMM' : 'EEE, MMM d')
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
// Did a recent announcement mention it? ("the Assumption" matches "Assumption")
const said = (texts, ...needles) =>
  needles.filter(Boolean)
    .map(n => n.toLowerCase().replace(/^(the|la|el|los|las) /, ''))
    .some(n => texts.some(t => t.includes(n)))

// The day's task for each kind of observance
function observanceTask(o, texts) {
  const feast = tx(o.name)
  const date = longDate(o.date)
  const mentioned = said(texts, o.name, feast)
  switch (o.kind) {
    case 'obligation':
      return {
        title: tx('Remind everyone: {{feast}} is a holy day of obligation', { feast }),
        hint: tx('{{date}}. Post the Mass times early in the week, and again the day before.', { date: cap(date) }),
        auto: mentioned,
        draft: {
          title: tx('{{feast}}: a holy day of obligation', { feast: cap(feast) }),
          body: tx('{{date}}: {{feast}}, a holy day of obligation.\n\nMass times: ', { date: cap(date), feast }),
        },
      }
    case 'no_obligation': {
      const why = o.reason === 'moved'
        ? tx('Because December 8 is a Sunday this year, the feast moves to Monday and the obligation is lifted.')
        : o.reason === 'monday'
          ? tx('Because it falls on a Monday this year, the obligation to attend Mass is lifted.')
          : tx('Because it falls on a Saturday this year, the obligation to attend Mass is lifted.')
      return {
        title: tx("Let people know {{feast}} isn't an obligation this year", { feast }),
        hint: `${cap(date)}. ${why}`,
        auto: mentioned,
        draft: {
          title: tx('{{feast}} is on {{date}}', { feast: cap(feast), date }),
          body: `${why} ${tx('All are welcome to celebrate it with us.')}\n\n${tx('Mass times: ')}`,
        },
      }
    }
    case 'observance':
      return {
        title: tx('Share the times for {{feast}}', { feast }),
        hint: tx("{{date}}. It isn't a holy day of obligation, but many people come.", { date: cap(date) }),
        auto: mentioned,
        draft: { title: cap(feast), body: tx('{{feast}} is on {{date}}.\n\nTimes: ', { feast: cap(feast), date }) },
      }
    case 'prepare':
      if (o.id === 'christmas_schedule') {
        return {
          title: tx('Post your Christmas Mass schedule'),
          hint: tx('Families plan early. Post it now, then again the week of Christmas.'),
          auto: said(texts, 'christmas', tx('Christmas')),
          draft: {
            title: tx('Christmas Mass schedule'),
            body: tx('Christmas Eve, {{eve}}:\n\nChristmas Day, {{day}}:\n\nConfessions before Christmas: ', {
              eve: longDate(o.date), day: longDate(addDays(o.date, 1)),
            }),
          },
        }
      }
      return {
        title: tx('Post your Holy Week and Easter schedule'),
        hint: tx('Palm Sunday is {{date}}. Families plan early.', { date: longDate(o.date) }),
        auto: said(texts, 'holy week', tx('Holy Week')),
        draft: {
          title: tx('Holy Week and Easter schedule'),
          body: tx('Palm Sunday, {{palm}}:\n\nHoly Thursday, {{thu}}:\n\nGood Friday, {{fri}}:\n\nEaster Vigil, {{sat}}:\n\nEaster Sunday, {{easter}}:\n\nConfessions: ', {
            palm: longDate(o.date), thu: longDate(addDays(o.easter, -3)), fri: longDate(addDays(o.easter, -2)),
            sat: longDate(addDays(o.easter, -1)), easter: longDate(o.easter),
          }),
        },
      }
    case 'season':
      return {
        title: tx('Advent begins {{date}}', { date }),
        hint: tx('Share how the parish will keep Advent: confessions, devotions, giving.'),
        auto: said(texts, 'advent', tx('Advent')),
        draft: { title: tx('Advent begins {{date}}', { date }), body: tx('This Advent at the parish:\n\n') },
      }
    case 'lent_friday':
      return {
        title: tx('Fridays of Lent: abstinence and Stations of the Cross'),
        hint: tx('Remind people about abstaining from meat on {{date}}, and when Stations are prayed.', { date }),
        auto: said(texts, 'stations', tx('Stations of the Cross')),
        draft: {
          title: tx('Fridays of Lent'),
          body: tx('A reminder that Fridays of Lent are days of abstinence from meat.\n\nStations of the Cross: '),
        },
      }
    default:
      return null
  }
}

export default function WeeklyChecklist({ parishId, parish, stats, setActiveTab, onAnnounce }) {
  const [data, setData] = useState(null)
  const [ticks, setTicks] = useState(() => new Set()) // shared by the parish team

  useEffect(() => {
    let cancelled = false
    const now = new Date()
    const weekStart = startOfWeek(now, { weekStartsOn: 1 })
    const todayStr = format(now, 'yyyy-MM-dd')
    const horizon = addDays(now, WINDOW_DAYS)
    async function load() {
      const [ann, sched, events, bulletins, schedules, flags, tickRows] = await Promise.all([
        supabase.from('posts').select('content, created_at').eq('parish_id', parishId).eq('is_announcement', true)
          .is('deleted_at', null).gte('created_at', addDays(weekStart, -7).toISOString()),
        supabase.from('scheduled_posts').select('content').eq('parish_id', parishId).eq('published', false),
        supabase.from('events').select('id, title, start_time, location').eq('parish_id', parishId)
          .gte('start_time', now.toISOString()).lte('start_time', horizon.toISOString())
          .order('start_time', { ascending: true }).limit(4),
        supabase.from('parish_bulletins').select('id').eq('parish_id', parishId)
          .gte('created_at', weekStart.toISOString()).limit(1),
        supabase.from('adoration_schedules').select('*').eq('parish_id', parishId),
        supabase.rpc('parish_flag_queue', { p_parish_id: parishId }),
        supabase.from('parish_week_ticks').select('task_key').eq('parish_id', parishId),
      ])
      // Adoration hours nobody has taken in the coming days
      const upcoming = (schedules.data ?? []).flatMap(s =>
        adorationDates(s, todayStr).filter(d => d >= todayStr && parseISO(d) <= horizon).map(date => ({ s, date })))
      let openings = []
      if (upcoming.length) {
        const { data: counts } = await supabase.rpc('adoration_slot_counts', { p_schedule_ids: [...new Set(upcoming.map(u => u.s.id))] })
        const taken = new Set((counts ?? []).filter(c => c.taken > 0).map(c => `${c.schedule_id}:${c.on_date}:${c.slot_index}`))
        openings = upcoming.map(({ s, date }) => {
          const slots = adorationSlots(s)
          return { s, date, total: slots.length, open: slots.filter(sl => !taken.has(`${s.id}:${date}:${sl.index}`)).length }
        }).filter(x => x.open > 0)
      }
      if (cancelled) return
      setTicks(new Set((tickRows.data ?? []).map(r => r.task_key)))
      const weekAnn = (ann.data ?? []).filter(p => new Date(p.created_at) >= weekStart)
      setData({
        weekStart,
        // Everything announced lately (or scheduled), to tick items off
        texts: [...(ann.data ?? []), ...(sched.data ?? [])].map(p => (p.content || '').toLowerCase()),
        postedThisWeek: weekAnn.length > 0,
        events: events.data ?? [],
        bulletinThisWeek: (bulletins.data ?? []).length > 0,
        openings,
        flagged: flags.error ? 0 : (flags.data ?? []).length,
      })
    }
    load().catch(() => { if (!cancelled) setData(null) })
    return () => { cancelled = true }
  }, [parishId])

  if (!data) return null
  const week = format(data.weekStart, 'yyyy-MM-dd')
  const announce = (draft) => () => onAnnounce(draft)
  const open = (tab) => () => setActiveTab(tab)

  const tasks = []
  if (data.flagged > 0) {
    tasks.push({ key: `flags:${week}`, title: tx('Review flagged posts ({{count}})', { count: data.flagged }),
      hint: tx('Keep or hide what parishioners reported.'), auto: false, action: tx('Review'), go: open('moderation') })
  }
  if ((stats?.unreadMessages ?? 0) > 0) {
    tasks.push({ key: `messages:${week}`, title: tx('Answer parish messages ({{count}})', { count: stats.unreadMessages }),
      hint: tx('Parishioners wrote to the parish through Contact.'), auto: false, action: tx('Reply'), go: open('messages') })
  }
  for (const o of upcomingObservances(new Date(), { state: parish?.state })) {
    const t = observanceTask(o, data.texts)
    if (t) tasks.push({ key: o.key, ...t, action: tx('Write it'), go: announce(t.draft) })
  }
  for (const e of data.events) {
    const when = shortDate(new Date(e.start_time))
    tasks.push({
      key: `event:${e.id}`,
      title: tx('Remind the parish about {{event}}', { event: e.title }),
      hint: tx('{{date}}. A reminder a few days ahead brings more people.', { date: when }),
      auto: said(data.texts, e.title),
      action: tx('Write it'),
      go: announce({
        title: e.title,
        body: tx('Reminder: {{event}} is on {{date}} at {{time}}{{place}}. See the details and RSVP on the parish page under Events.', {
          event: e.title, date: longDate(new Date(e.start_time)), time: fmt(new Date(e.start_time), 'p'),
          place: e.location ? `, ${e.location}` : '',
        }),
      }),
    })
  }
  for (const { s, date, open: free, total } of data.openings) {
    tasks.push({
      key: `adoration:${s.id}:${date}`,
      title: tx('Find adorers for {{title}}, {{date}}', { title: s.title, date: shortDate(parseISO(date)) }),
      hint: tx('{{open}} of {{total}} hours have no one signed up yet.', { open: free, total }),
      auto: false,
      action: tx('Ask the parish'),
      go: announce(adorationAnnouncement(s)),
    })
  }
  tasks.push(
    { key: `post:${week}`, title: tx('Post at least one announcement'), hint: tx('A steady weekly post keeps people opening the app.'),
      auto: data.postedThisWeek, action: tx('Write it'), go: open('announcements') },
    { key: `bulletin:${week}`, title: tx("Upload this week's bulletin"), hint: tx('Parishioners get a notification when it is posted.'),
      auto: data.bulletinThisWeek, action: tx('Upload'), go: open('bulletin') },
    { key: `times:${week}`, title: tx('Any Mass or Confession changes this week?'), hint: tx('Update the times, then tell everyone. Tick this when the times are right.'),
      auto: false, action: tx('Check'), go: open('masstimes') },
  )

  const isDone = (t) => t.auto || ticks.has(t.key)
  const doneCount = tasks.filter(isDone).length

  // Optimistic; put back if the server says no
  async function toggle(t) {
    if (t.auto) return
    const on = !ticks.has(t.key)
    const flip = (yes) => setTicks(prev => { const n = new Set(prev); if (yes) n.add(t.key); else n.delete(t.key); return n })
    flip(on)
    const { error } = on
      ? await supabase.from('parish_week_ticks').insert({ parish_id: parishId, task_key: t.key })
      : await supabase.from('parish_week_ticks').delete().match({ parish_id: parishId, task_key: t.key })
    // Someone else on the team ticked it first: it's done either way
    if (error && !(on && error.code === '23505')) {
      flip(!on)
      toast.error(tx('Could not save. Please try again.'))
    }
  }

  const dm = i18n.language === 'es' ? 'd MMM' : 'MMM d'
  const range = `${fmt(data.weekStart, dm)} – ${fmt(endOfWeek(data.weekStart, { weekStartsOn: 1 }), dm)}`

  return (
    <section aria-labelledby="week-title" className="bg-white rounded-2xl border-2 border-gold/50 shadow-sm p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="week-title" className="font-bold text-navy">{tx('This week')}</h2>
        <span className="text-xs text-gray-500">{range}</span>
      </div>
      <p className="text-xs text-gray-500 mt-0.5">
        {tx('What to tell the parish this week · {{done}} of {{total}} done', { done: doneCount, total: tasks.length })}
      </p>
      <div className="h-1.5 bg-gray-100 rounded-full mt-2 overflow-hidden" aria-hidden="true">
        <div className="h-full bg-gold rounded-full transition-all" style={{ width: `${(doneCount / tasks.length) * 100}%` }} />
      </div>
      <ul className="mt-3 divide-y divide-gray-50">
        {tasks.map(t => {
          const done = isDone(t)
          return (
            <li key={t.key} className="flex items-start gap-2 py-2">
              <button type="button" onClick={() => toggle(t)} disabled={t.auto}
                aria-pressed={done}
                aria-label={t.auto ? tx('Done') : done ? tx('Mark as not done: {{task}}', { task: t.title }) : tx('Mark as done: {{task}}', { task: t.title })}
                title={t.auto ? tx('Done automatically') : undefined}
                className="min-w-[44px] min-h-[44px] -ml-2 -my-1 flex items-center justify-center flex-shrink-0 disabled:cursor-default">
                {done
                  ? <CheckSolid className="w-6 h-6 text-green-600" aria-hidden="true" />
                  : <CheckCircleIcon className="w-6 h-6 text-gray-300 hover:text-gold-deep" aria-hidden="true" />}
              </button>
              <span className="flex-1 min-w-0 pt-1.5">
                <span className={`block text-sm font-semibold ${done ? 'text-gray-500 line-through' : 'text-navy'}`}>{t.title}</span>
                {!done && <span className="block text-xs text-gray-500 mt-0.5">{t.hint}</span>}
                {/* Phones: the action sits under the text, leaving it the full width */}
                {!done && (
                  <button type="button" onClick={t.go}
                    className="sm:hidden min-h-[44px] -ml-1 px-1 text-xs font-bold text-gold-deep hover:underline">
                    {t.action} →
                  </button>
                )}
              </span>
              {!done && (
                <button type="button" onClick={t.go}
                  className="hidden sm:block flex-shrink-0 min-h-[44px] px-2 -mr-1 text-xs font-bold text-gold-deep hover:underline">
                  {t.action} →
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
