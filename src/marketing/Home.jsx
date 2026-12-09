import { useRef, useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import MarketingLayout, { APP_URL } from './MarketingLayout'
import Emblem from './Emblem'
import Trinity from './Trinity'
import { Reveal, RisingWords, Eyebrow, Medallion, SectionHeading, RoseWindow, Motes, GoldButton, GhostButton, Arrow } from './ui'
import { d, reduceMotion, useParallax } from './motion'

/* One carved door. The left door is drawn here; the right one is its mirror,
   so the arch and the cross meet at the seam. */
function DoorArt() {
  return (
    <svg viewBox="0 0 360 1000" preserveAspectRatio="xMaxYMid meet" fill="none" stroke="#C9A84C" strokeOpacity=".5" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M70 760V300C70 190 210 120 352 96" />
      <path d="M100 740V310C100 215 220 158 352 136" strokeOpacity=".3" />
      <path d="M70 800H352M70 940H352M70 800V940" />
      <path d="M100 828H352M100 912H352M100 828V912" strokeOpacity=".3" />
      <circle cx="318" cy="560" r="20" />
      <g fill="#C9A84C" fillOpacity=".85" stroke="none">
        <circle cx="318" cy="537" r="4" />
        <rect x="296" y="260" width="64" height="9" />
        <rect x="353" y="196" width="7" height="200" />
      </g>
    </svg>
  )
}

/* First visit only: church doors part, light spills out, and the hero rises.
   marketing.html decides before the first paint (html[data-intro]); this
   clears the mark once everything has arrived, so later visits to Home
   within the same session go straight in. */
function Doors() {
  useEffect(() => {
    const html = document.documentElement
    if (!html.hasAttribute('data-intro')) return undefined
    const t = setTimeout(() => html.removeAttribute('data-intro'), 4600)
    return () => clearTimeout(t)
  }, [])
  return (
    <div className="doors" aria-hidden="true">
      <div className="door-light" />
      <div className="door door-l"><DoorArt /></div>
      <div className="door door-r"><DoorArt /></div>
      <div className="door-seam" />
    </div>
  )
}

function Hero() {
  const roseRef = useRef(null)
  useParallax(roseRef, 0.3)
  return (
    <section className="hero-intro relative min-h-[100svh] flex flex-col items-center justify-center text-center px-6 pt-32 pb-24 overflow-hidden bg-navy-deep">
      <Doors />
      <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse 80% 70% at 50% 38%, #26406f 0%, #18284f 42%, #0E1830 100%)' }} />
      <div className="rays absolute inset-0" />
      <div ref={roseRef} className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <RoseWindow className="w-[760px] h-[760px] md:w-[1040px] md:h-[1040px] shrink-0 text-gold/[0.16]" />
      </div>
      <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(circle at 50% 42%, rgba(14,24,48,.0) 0%, rgba(14,24,48,.55) 38%, rgba(14,24,48,0) 60%)' }} />
      <Motes />

      <div className="relative max-w-5xl mx-auto">
        <div className="fade-in" style={d(0, 0, 100)}><Eyebrow light>Pro Ecclesia · Pro Fide</Eyebrow></div>
        <h1 className="font-display font-semibold text-white text-[3.05rem] leading-[0.98] sm:text-7xl md:text-8xl lg:text-[7.5rem] mt-7">
          <RisingWords text="Your parish." base={250} step={110} />
          <br />
          <span className="italic font-medium"><RisingWords text="All week long." base={480} step={110} className="gilded pr-2" /></span>
        </h1>
        <p className="fade-in text-white/70 text-lg md:text-xl max-w-2xl mx-auto leading-relaxed mt-8 text-balance" style={d(0, 0, 900)}>
          Announcements, events, daily prayer, and your parish community, in one free app.
        </p>
        <div className="fade-in flex flex-col sm:flex-row items-center justify-center gap-4 mt-11" style={d(0, 0, 1100)}>
          <GoldButton href={APP_URL} className="w-full sm:w-auto">Open the Free App</GoldButton>
          <GhostButton to="/parishes" LinkComp={Link} className="w-full sm:w-auto">Set Up Your Parish <Arrow /></GhostButton>
        </div>
        <p className="fade-in text-white/40 text-sm mt-6 tracking-wide" style={d(0, 0, 1250)}>The parish app for your phone · iPhone &amp; Android apps coming soon · Free for every Catholic</p>
      </div>

      {/* A labelled cue, so it's obvious there's more below the fold */}
      {/* Centred by a full-width row: the fade-in animation would override a translate */}
      <div className="absolute bottom-6 inset-x-0 flex justify-center">
      <a
        href="#offer"
        className="group fade-in flex flex-col items-center gap-2.5 text-white/75 hover:text-white transition-colors"
        style={d(0, 0, 1500)}
      >
        <span className="text-[13px] font-semibold uppercase tracking-[.16em] whitespace-nowrap">See what&apos;s inside</span>
        <span className="scroll-bob grid place-items-center w-11 h-11 rounded-full border border-gold/50 bg-white/[0.04] text-gold group-hover:bg-gold/15 group-hover:border-gold transition-colors">
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </span>
      </a>
      </div>
    </section>
  )
}

function Layers() {
  return (
    <section id="offer" className="relative bg-navy py-28 px-6 overflow-hidden">
      <div className="absolute inset-0 opacity-[0.05]" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, #E8D59A 1px, transparent 0)', backgroundSize: '28px 28px' }} />
      <div className="relative">
        <SectionHeading light eyebrow="What We Offer" title={<>Three layers. <span className="italic gilded">One app.</span></>} />
        <Trinity />
        <Reveal className="text-center mt-14">
          <div className="rv"><GhostButton to="/features" LinkComp={Link}>See every feature <Arrow /></GhostButton></div>
        </Reveal>
      </div>
    </section>
  )
}

/* A phone where the parish's week arrives, card by card */
function PhoneShowcase() {
  const cards = [
    { kind: 'Announcement', from: 'St. Patrick Parish', icon: 'herald', text: 'Adoration moves to the chapel this Thursday, 7–8pm. All are welcome.' },
    { kind: 'Event', from: 'Young Adults', icon: 'calendar', text: 'Theology on Tap · Friday 7pm · 14 going' },
    { kind: 'Prayer request', from: 'Maria G.', icon: 'candle', text: 'Please pray for my father, who has surgery tomorrow morning.', pray: 23 },
    { kind: 'Daily readings', from: 'Memorial of St. Cecilia', icon: 'book', text: '“Blessed are they who hear the word of God, and keep it.”' },
  ]
  // 0: empty → 1: notification → 2..5: cards arrive → hold → clear, repeat
  const [step, setStep] = useState(0) // reduced motion: CSS shows every card
  const phoneRef = useRef(null)
  useEffect(() => {
    if (reduceMotion()) return
    let timer, visible = false
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
    if (phoneRef.current) io.observe(phoneRef.current)
    const durations = [900, 1500, 1200, 1200, 1200, 4200]
    const advance = (s) => {
      timer = setTimeout(() => {
        const next = visible ? (s + 1) % durations.length : s
        setStep(next)
        advance(next)
      }, durations[s])
    }
    advance(0)
    return () => { clearTimeout(timer); io.disconnect() }
  }, [])
  return (
    <section className="bg-cream py-28 px-6 overflow-hidden">
      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
        <Reveal>
          <div className="rv"><Eyebrow className="!justify-start">How It Helps</Eyebrow></div>
          <h2 className="rv font-display font-semibold text-navy text-4xl md:text-6xl leading-[1.05] mt-4" style={d(1)}>
            The parish, <span className="italic text-gold-deep">in your pocket.</span>
          </h2>
          <p className="rv text-navy/60 text-lg leading-relaxed mt-6 max-w-lg" style={d(2)}>
            Bulletins go unread and emails land in spam. With inFold, announcements go straight to your phone, and events,
            prayer requests, and the day&apos;s readings sit together in one calm feed.
          </p>
          <ul className="mt-8 space-y-4">
            {[
              ['bell', 'Announcements arrive as a notification, never buried by an algorithm'],
              ['moon', 'Quiet by design: at most five parish notifications a day'],
              ['shield', 'No ads, and your data is never sold. Your messages and confession tracker stay private'],
            ].map(([icon, t], i) => (
              <li key={t} className="rv flex items-start gap-4" style={d(i + 3)}>
                <Medallion name={icon} size="w-11 h-11" icon="w-5 h-5" className="flex-shrink-0" style={d(i + 3)} />
                <span className="text-navy/75 pt-2.5">{t}</span>
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal className="flex justify-center">
          <div ref={phoneRef} className="rv rv-scale relative">
            <div className="absolute -inset-16 rounded-full blur-3xl opacity-60" style={{ background: 'radial-gradient(circle, rgba(201,168,76,.35), transparent 65%)' }} />
            <div className="relative w-[300px] h-[610px] rounded-[48px] bg-navy-deep p-3 shadow-[0_40px_80px_-30px_rgba(14,24,48,.6)] ring-1 ring-gold/30">
              <div className="relative h-full w-full rounded-[38px] bg-cream overflow-hidden">
                <div className="absolute top-2.5 left-1/2 -translate-x-1/2 w-24 h-6 rounded-full bg-navy-deep z-20" />
                <div data-on={step >= 1 && step <= 2} className="notif absolute top-11 inset-x-3 z-10 rounded-2xl bg-white/95 backdrop-blur shadow-lg p-3 flex gap-3 items-center">
                  <span className="w-9 h-9 rounded-xl bg-navy grid place-items-center text-gold"><Emblem name="church" className="w-5 h-5" strokeWidth={2.4} /></span>
                  <div className="text-left min-w-0">
                    <p className="text-[11px] font-semibold text-navy">St. Patrick Parish</p>
                    <p className="text-[11px] text-navy/60 truncate">Adoration moves to the chapel this Thursday…</p>
                  </div>
                </div>
                <div className="pt-12 px-4">
                  <p className="font-display text-2xl font-semibold text-navy">Home</p>
                  <p className="text-[11px] text-gold-deep smallcaps !tracking-[.15em] mt-0.5">Ordinary Time</p>
                </div>
                <div className="px-3 mt-3 space-y-2.5">
                  {cards.map((c, i) => (
                    <div key={c.kind} data-on={step >= 2 + i} className="feed-card rounded-2xl bg-white border border-navy/[0.06] p-3.5 text-left shadow-sm">
                      <div className="flex items-center gap-2">
                        <span className="text-gold-deep"><Emblem name={c.icon} className="w-4 h-4" strokeWidth={2.4} /></span>
                        <span className="text-[10px] smallcaps !tracking-[.14em] text-gold-deep">{c.kind}</span>
                      </div>
                      <p className="text-[11px] font-semibold text-navy mt-1.5">{c.from}</p>
                      <p className={`text-[12px] leading-snug mt-0.5 ${c.kind === 'Daily readings' ? 'font-display italic text-[14px] text-navy/80' : 'text-navy/70'}`}>{c.text}</p>
                      {c.pray && <p className="text-[10px] text-gold-deep mt-2 font-semibold">I&apos;ll pray · {c.pray}</p>}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  )
}

/* The app is a phone app first: where to get it, honestly */
function GetTheApp() {
  return (
    <section id="get" className="relative bg-navy py-24 px-6 overflow-hidden">
      <div className="absolute inset-0 opacity-[0.05]" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, #E8D59A 1px, transparent 0)', backgroundSize: '28px 28px' }} />
      <Reveal className="relative max-w-4xl mx-auto text-center">
        <div className="rv flex justify-center"><Medallion name="phone" size="w-20 h-20" icon="w-10 h-10" /></div>
        <div className="rv mt-8" style={d(1)}><Eyebrow light>How to Get It</Eyebrow></div>
        <h2 className="rv font-display font-semibold text-white text-4xl md:text-6xl leading-[1.05] mt-4" style={d(1)}>
          Free for <span className="italic gilded">every Catholic.</span>
        </h2>
        <p className="rv text-white/65 text-lg leading-relaxed mt-6 max-w-2xl mx-auto" style={d(2)}>
          Open inFold in your phone&apos;s browser today and add it to your home screen. Apps for iPhone and Android are coming
          soon. One account works everywhere, computers included.
        </p>
        <div className="rv flex flex-wrap justify-center gap-3 mt-9" style={d(3)}>
          {['iPhone · App Store', 'Android · Google Play'].map((l) => (
            <span key={l} className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-white/[0.05] px-5 py-2.5 text-sm text-white/80">
              {l}<span className="smallcaps text-[11px] text-gold">Coming soon</span>
            </span>
          ))}
        </div>
        <div className="rv mt-9" style={d(4)}><GoldButton href={APP_URL}>Open inFold on Your Phone</GoldButton></div>
      </Reveal>
    </section>
  )
}

function ParishBand() {
  return (
    <section className="relative overflow-hidden py-24 px-6" style={{ background: 'linear-gradient(120deg, #B8973F 0%, #D9BC66 45%, #C9A84C 100%)' }}>
      <div className="absolute -right-24 top-1/2 -translate-y-1/2 opacity-[0.12] pointer-events-none">
        <RoseWindow className="w-[520px] h-[520px] text-navy-deep" />
      </div>
      <Reveal className="relative max-w-5xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-10">
        <div>
          <p className="rv smallcaps text-navy/70">For Parishes</p>
          <h2 className="rv font-display font-semibold text-navy-deep text-4xl md:text-5xl leading-tight mt-3" style={d(1)}>
            Keep your parishioners close <span className="italic">all week long.</span>
          </h2>
          <p className="rv text-navy/75 mt-4 max-w-lg text-lg" style={d(2)}>
            Announcements on parishioners&apos; phones, events and RSVPs, the bulletin, adoration sign-ups, and more. From $59 a month,
            with a 90-day free trial and no card needed.
          </p>
        </div>
        <div className="rv flex-shrink-0" style={d(3)}>
          <Link to="/parishes" className="btn-ghost inline-flex items-center gap-2 bg-navy-deep text-white font-semibold px-8 py-4 rounded-full hover:bg-navy">
            Learn More <Arrow />
          </Link>
        </div>
      </Reveal>
    </section>
  )
}

export default function MarketingHome() {
  return (
    <MarketingLayout>
      <Hero />
      <Layers />
      <PhoneShowcase />
      <GetTheApp />
      <ParishBand />
    </MarketingLayout>
  )
}
