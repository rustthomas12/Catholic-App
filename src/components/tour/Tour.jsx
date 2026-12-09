import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { MapIcon } from '@heroicons/react/24/outline'
import { useAdminAccess } from '../../hooks/useAdminAccess'
import useMediaQuery from '../../hooks/useMediaQuery'
import { endTour } from '../../lib/tour'
import { tx } from '../../utils/tx'

// The guided tour. Dims the app, rings the real button with gold and explains
// it, moving between pages as it goes. Everyone sees the basics; pastors and
// parish staff then walk through their dashboard, and moderators and
// organization leaders see where their tools are. Targets are marked in the
// app with data-tour="…" (the bottom bar and the desktop menu both carry
// them; whichever is on screen is used).

const PAD = 6
const DIM = 'rgba(14,24,48,.74)'

function buildSteps({ desktop, admin, mod, org }) {
  const leads = !!(admin || mod || org)
  const steps = [
    {
      path: '/',
      title: tx('Welcome to inFold'),
      body: leads
        ? tx("Here's a one-minute look around: first where everything is, then the tools for your role.")
        : tx("Here's a one-minute look around, so you know where everything is."),
    },
    {
      path: '/', target: 'home-parishes',
      title: tx('Your parish'),
      body: tx('Tap here to open your parish: Mass and confession times, events, adoration sign-ups and the bulletin. Not following it yet? This is where you find it.'),
    },
    {
      path: '/', target: 'home-readings',
      title: tx("Today's readings"),
      body: tx("The day's Gospel is here every morning. Tap it for all of the readings."),
    },
    {
      path: '/', target: 'compose', optional: true,
      title: tx('Share something'),
      body: tx('Post a prayer request, a question or good news. You choose who sees it: your parish, a group or an organization.'),
    },
    {
      path: '/', target: 'nav-groups',
      title: tx('Groups'),
      body: tx('Bible studies, ministries and prayer groups. Join one or start your own; each has its own feed and chat.'),
    },
    {
      path: '/', target: 'nav-faith',
      title: tx('Faith'),
      body: tx('The daily readings, the Morning Offering, an examination of conscience, a confession tracker and the saint of the day.'),
    },
    {
      path: '/', target: 'nav-messages',
      title: tx('Messages'),
      body: tx('Private messages with people from your parishes and groups.'),
    },
    {
      path: '/', target: 'nav-alerts',
      title: tx('Alerts'),
      body: tx('Announcements, replies and event reminders arrive here. Choose which ones you get in Settings.'),
    },
    {
      path: '/', target: 'nav-me',
      title: tx('Me'),
      body: desktop
        ? tx('Your profile. Settings are behind the gear beside it.')
        : tx('Your profile, the parish directory and settings. Anything you run or moderate is listed at the top.'),
    },
  ]

  if (admin) {
    const parish = admin.parishes?.name || tx('your parish')
    const path = `/parish-admin/${admin.parish_id}`
    steps.push({
      path: desktop ? '/' : '/profile', target: 'manage-parish',
      title: tx('Your parish dashboard'),
      body: desktop
        ? tx("Everything for running {{parish}} is here in the menu. Let's look inside.", { parish })
        : tx("Everything for running {{parish}} is here, at the top of Me. Let's look inside.", { parish }),
    })
    if (admin.role === 'pending') {
      steps.push({
        path, target: 'tab-masstimes',
        title: tx('While we verify you'),
        body: tx("We're confirming your role at the parish. Meanwhile you can set up Mass and confession times and the parish settings. Everything else unlocks once you're verified."),
      })
    } else {
      const tab = (id, title, body) => steps.push({ path, target: `tab-${id}`, title, body })
      tab('dashboard', tx('Start here'), tx("Your setup checklist, then each week's list of what to tell the parish: holy days, events, adoration. The join code and QR code are here too."))
      tab('announcements', tx('Announcements'), tx("Post to everyone who follows the parish. They get a notification, and it stays at the top of their feed until they've seen it. You can schedule ahead."))
      tab('events', tx('Events'), tx('Add events people can RSVP to. They get a reminder the day before.'))
      tab('masstimes', tx('Mass & Confession'), tx('Keep your Mass and confession times current. Parishioners see them on the parish page.'))
      tab('bulletin', tx('Bulletin'), tx('Upload the weekly bulletin as a PDF. Parishioners are notified when it is posted.'))
      tab('adoration', tx('Adoration'), tx('Set up adoration hours and see which ones still need someone. Parishioners sign up from the parish page.'))
      tab('parishioners', tx('Parishioners'), tx("See who follows the parish, and block anyone who isn't really part of it."))
      tab('moderation', tx('Community'), tx('Review flagged posts, add moderators to help, and choose the weekly discussion prompts.'))
      tab('settings', tx('Settings'), tx("The parish's picture, contact details, website, giving link and welcome message."))
    }
  } else if (mod) {
    steps.push({
      path: '/profile', target: 'manage-moderate',
      title: tx('You moderate {{parish}}', { parish: mod.parishes?.name || tx('your parish') }),
      body: tx("When someone flags a post, you'll get an alert. Open it here to keep or hide the post. You can also hide any post or comment from its menu."),
    })
  }

  if (org) {
    steps.push({
      path: desktop ? '/' : '/profile', target: 'manage-org',
      title: org.organizations?.name || tx('Your organization'),
      body: tx('Post announcements and events to your members, invite people, and manage chapters from here.'),
    })
  }

  steps.push({
    title: tx("You're all set"),
    body: desktop
      ? tx('Take this tour again any time: click the question mark beside Settings, at the bottom of the menu.')
      : tx('Take this tour again any time from Me → How inFold works.'),
  })
  return steps
}

// The first marked element that's actually on screen
function findTarget(id) {
  for (const el of document.querySelectorAll(`[data-tour="${id}"]`)) {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) return el
  }
  return null
}

function isFixed(el) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (getComputedStyle(n).position === 'fixed') return true
  }
  return false
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi))

export default function Tour() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const desktop = useMediaQuery('(min-width: 768px)')
  const { parishAdminRecords, orgAdminRecords, moderatorRecords, loading } = useAdminAccess()

  const admin = parishAdminRecords.find(r => r.role !== 'pending') || parishAdminRecords[0]
  const mod = moderatorRecords[0]
  const org = orgAdminRecords[0]
  const steps = useMemo(
    () => (loading ? null : buildSteps({ desktop, admin, mod, org })),
    [loading, desktop, admin, mod, org],
  )

  const [i, setI] = useState(0)
  const [shown, setShown] = useState(null) // { i, rect } once step i is on screen
  const [skipped, setSkipped] = useState(() => new Set()) // optional steps not on this screen
  const dir = useRef(1)
  const target = useRef(null)
  const card = useRef(null)
  const step = steps?.[i]
  const last = steps && i === steps.length - 1
  const ready = shown?.i === i

  // Go to the step's page, then find (and scroll to) what it points at
  useEffect(() => {
    if (!step) return
    if (step.path && pathname !== step.path) { navigate(step.path); return }
    target.current = null
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let timer
    let tries = 0
    const show = (rect) => setShown({ i, rect })
    const look = () => {
      if (!step.target) return show(null)
      const el = findTarget(step.target)
      if (!el) {
        if (++tries < 50) { timer = setTimeout(look, 100); return }
        // Not on this person's screen (e.g. no composer before they have a parish)
        if (step.optional && steps[i + dir.current]) {
          setSkipped(prev => new Set(prev).add(i))
          setI(i + dir.current)
          return
        }
        return show(null)
      }
      target.current = el
      const r = el.getBoundingClientRect()
      const away = !isFixed(el) && (r.top < 72 || r.bottom > window.innerHeight - 96)
      if (away) el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
      timer = setTimeout(() => show(el.getBoundingClientRect()), away ? 450 : 0)
    }
    timer = setTimeout(look, 0)
    return () => clearTimeout(timer)
  }, [i, step, steps, pathname, navigate])

  // Follow the target when the page scrolls or the window resizes
  useEffect(() => {
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const el = target.current
        if (el) setShown(s => (s && s.rect ? { ...s, rect: el.getBoundingClientRect() } : s))
      })
    }
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
    }
  }, [])

  const go = useCallback((delta) => {
    if (!steps) return
    const n = i + delta
    if (n < 0) return
    if (n >= steps.length) { endTour(); return }
    dir.current = delta
    setI(n)
  }, [i, steps])

  // Keyboard: Esc leaves, arrows move
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') endTour()
      else if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go])

  useEffect(() => { if (ready) card.current?.focus({ preventScroll: true }) }, [ready, i])

  const vw = window.innerWidth
  const vh = window.innerHeight
  const rect = ready ? shown.rect : null
  const cw = Math.min(360, vw - 24)

  // The ring: a hole in the dimming. Between steps it stays put, then glides
  // to the next target; with nothing to point at it shrinks to the middle
  // and the whole screen dims.
  const ring = ready ? rect : shown?.rect
  const spot = ring
    ? { top: ring.top - PAD, left: ring.left - PAD, width: ring.width + PAD * 2, height: ring.height + PAD * 2 }
    : { top: vh / 2, left: vw / 2, width: 0, height: 0 }

  let place
  if (!rect) {
    place = { left: (vw - cw) / 2, top: '50%', transform: 'translateY(-50%)' }
  } else if (desktop && rect.right < 260) {
    // Desktop menu: beside it, not on top of it
    place = { left: rect.right + PAD + 16, top: clamp(rect.top + rect.height / 2 - 90, 12, vh - 280) }
  } else {
    const left = clamp(rect.left + rect.width / 2 - cw / 2, 12, vw - cw - 12)
    const below = vh - rect.bottom
    place = below >= 250 || below >= rect.top
      ? { left, top: Math.min(rect.bottom + PAD + 12, vh - 250) }
      : { left, bottom: vh - rect.top + PAD + 12 }
  }

  return (
    <div className="fixed inset-0 z-[80]" data-testid="tour">
      {/* Holds the app still while the tour is open */}
      <div className="absolute inset-0" aria-hidden="true" />
      <div aria-hidden="true"
        className="absolute pointer-events-none motion-safe:transition-all motion-safe:duration-300 ease-out"
        style={{
          ...spot,
          borderRadius: 14,
          boxShadow: ring
            ? `0 0 0 9999px ${DIM}, 0 0 0 2px #C9A84C, 0 0 26px 6px rgba(201,168,76,.45)`
            : `0 0 0 9999px ${DIM}`,
        }} />

      {ready && step && (
        <div ref={card} key={i} tabIndex={-1} role="dialog" aria-modal="true"
          aria-labelledby="tour-title" aria-describedby="tour-body"
          className="tour-card absolute bg-white rounded-2xl shadow-2xl border-t-4 border-gold p-4 outline-none"
          style={{ ...place, width: cw }}>
          <div className="flex items-center gap-2">
            {!step.target && <MapIcon className="w-5 h-5 text-gold-deep" aria-hidden="true" />}
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gold-deep">
              {tx('{{n}} of {{total}}', { n: i + 1 - [...skipped].filter(k => k < i).length, total: steps.length - skipped.size })}
            </p>
          </div>
          <h2 id="tour-title" className="text-lg font-bold text-navy mt-1 leading-snug">{step.title}</h2>
          <p id="tour-body" className="text-sm text-gray-600 leading-relaxed mt-1">{step.body}</p>
          <div className="flex items-center gap-2 mt-4">
            {!last && (
              <button type="button" onClick={endTour}
                className="min-h-[44px] -ml-2 px-2 text-sm text-gray-500 hover:text-navy">
                {tx('Skip tour')}
              </button>
            )}
            <span className="flex-1" />
            {i > 0 && (
              <button type="button" onClick={() => go(-1)}
                className="min-h-[44px] px-4 rounded-xl text-sm font-semibold text-navy border border-gray-200 hover:border-navy/40">
                {tx('Back')}
              </button>
            )}
            <button type="button" onClick={() => go(1)}
              className="min-h-[44px] px-5 rounded-xl text-sm font-bold bg-navy text-white hover:bg-navy/90">
              {last ? tx('Done') : tx('Next')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
