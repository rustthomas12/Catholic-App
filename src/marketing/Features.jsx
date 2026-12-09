import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import MarketingLayout, { APP_URL } from './MarketingLayout'
import { Reveal, Medallion, PageHero, GoldButton, GhostButton, Ornament, Arrow } from './ui'
import { glowHandlers, d } from './motion'
import { FEATURES } from './featureData'

/* Sticky category bar that follows the reader down the page */
function CategoryNav() {
  const [active, setActive] = useState(FEATURES[0].id)
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(e.target.id)),
      { rootMargin: '-45% 0px -50% 0px' }
    )
    FEATURES.forEach((c) => { const el = document.getElementById(c.id); if (el) io.observe(el) })
    return () => io.disconnect()
  }, [])
  return (
    <div className="sticky top-[64px] z-30 bg-cream/95 md:bg-cream/85 md:backdrop-blur-lg border-b border-navy/[0.06]">
      <div className="max-w-6xl mx-auto px-6 flex gap-1 overflow-x-auto py-3" style={{ scrollbarWidth: 'none' }}>
        {FEATURES.map((c) => (
          <a
            key={c.id}
            href={`#${c.id}`}
            onClick={(e) => { e.preventDefault(); document.getElementById(c.id)?.scrollIntoView({ behavior: 'smooth' }) }}
            className={`flex-shrink-0 px-4 py-2 rounded-full text-sm transition-all duration-500 ${
              active === c.id ? 'bg-navy text-white shadow-sm' : 'text-navy/60 hover:text-navy hover:bg-navy/5'
            }`}
          >
            <span className="font-display italic mr-1.5 opacity-70">{c.numeral}.</span>{c.category}
          </a>
        ))}
      </div>
    </div>
  )
}

export default function FeaturesPage() {
  return (
    <MarketingLayout>
      <PageHero
        eyebrow="What's in the App"
        title="Everything your parish needs"
        accent="through the week."
        sub="Free for every Catholic, on your phone or your computer."
      >
        <GoldButton href={APP_URL}>Try It Free</GoldButton>
      </PageHero>

      <CategoryNav />

      <div className="bg-cream px-6 pb-12">
        {FEATURES.map((cat) => (
          <section key={cat.id} id={cat.id} className="max-w-6xl mx-auto pt-24 scroll-mt-28">
            <Reveal className="flex flex-col md:flex-row md:items-end gap-4 md:gap-10 mb-12">
              <span className="rv font-display italic text-gold text-7xl md:text-8xl leading-none">{cat.numeral}</span>
              <div className="rv" style={d(1)}>
                <h2 className="font-display font-semibold text-navy text-4xl md:text-5xl">{cat.category}</h2>
                <p className="text-navy/55 text-lg mt-2">{cat.blurb}</p>
              </div>
              <div className="rv hidden md:block flex-1 h-px bg-gradient-to-r from-gold/50 to-transparent mb-4" style={d(2)} />
            </Reveal>
            <Reveal className="flex flex-wrap justify-center gap-5">
              {cat.items.map((f, i) => (
                <div
                  key={f.title}
                  {...glowHandlers()}
                  className="rv card-glow w-full sm:w-[calc(50%-10px)] lg:w-[calc(33.333%-14px)] rounded-2xl bg-white border border-navy/[0.07] p-7 shadow-[0_14px_40px_-28px_rgba(27,42,74,.35)] hover:border-gold/40"
                  style={d(i, 80)}
                >
                  <Medallion name={f.icon} size="w-14 h-14" icon="w-7 h-7" style={d(i, 80)} />
                  <h3 className="font-display text-2xl font-semibold text-navy mt-5">{f.title}</h3>
                  <p className="text-navy/60 text-[15px] leading-relaxed mt-2">{f.desc}</p>
                </div>
              ))}
            </Reveal>
          </section>
        ))}
      </div>

      <section className="bg-navy-deep py-28 px-6 text-center">
        <Reveal className="max-w-2xl mx-auto">
          <div className="rv flex justify-center"><Ornament className="w-56 text-gold/70" /></div>
          <h2 className="rv font-display font-semibold text-white text-5xl md:text-6xl mt-8" style={d(1)}>
            Ready to <span className="italic gilded">begin?</span>
          </h2>
          <p className="rv text-white/60 text-lg leading-relaxed mt-6" style={d(2)}>
            No ads, and your data is never sold. In English and Spanish. iPhone and Android apps are coming soon; until then,
            open inFold in your phone&apos;s browser and add it to your home screen.
          </p>
          <div className="rv flex flex-col sm:flex-row gap-4 justify-center mt-10" style={d(3)}>
            <GoldButton href={APP_URL}>Open the App, Free</GoldButton>
            <GhostButton to="/parishes" LinkComp={Link}>Tools for Parish Staff <Arrow /></GhostButton>
          </div>
        </Reveal>
      </section>
    </MarketingLayout>
  )
}
