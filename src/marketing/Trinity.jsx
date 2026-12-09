import { useState } from 'react'
import Emblem from './Emblem'
import { Reveal } from './ui'
import { d } from './motion'
import { FEATURES } from './featureData'

/* The three layers as a Shield-of-the-Trinity triangle. On a computer,
   hovering (or focusing) a corner grows branches out to that layer's
   features. On phones and tablets, where there's no hover, the corners are
   tapped and the features grow down the page as a branching list. */

const LAYERS = [
  { id: 'parish', icon: 'church', numeral: 'I', title: 'Parish', desc: 'Announcements, events, Mass and Confession times, the weekly bulletin, adoration sign-ups, and a community feed for your parish.' },
  { id: 'faith', icon: 'chalice', numeral: 'II', title: 'Faith', desc: 'Daily readings, saints, the Morning Offering, an examination of conscience, and a private confession tracker.' },
  { id: 'community', icon: 'fellowship', numeral: 'III', title: 'Community', desc: 'Groups, Catholic organizations, prayer requests, and direct messages: the life of the parish, extended.' },
]
const itemsOf = (id) => FEATURES.find((f) => f.id === id)?.items || []

const rad = (deg) => (deg * Math.PI) / 180
const r1 = (n) => Math.round(n * 10) / 10
const pct = (v, total) => `${(v / total) * 100}%`
const point = (c, radius, deg) => ({ x: r1(c.x + radius * Math.cos(rad(deg))), y: r1(c.y + radius * Math.sin(rad(deg))) })

/* ── Computer: the full tree ──────────────────────────────── */
// Canvas units; the whole drawing scales with its width
const W = 1000, H = 740, C = { x: 500, y: 410 }, RING = 180
// Angles in screen terms (0° = right, 90° = down). Each tree fans out away
// from the centre of the triangle along an ellipse (rx wide, ry tall): wide
// enough that no two labels touch, flat enough to keep the drawing compact.
const FAN = {
  parish: { angle: -90, spread: 180, rx: 270, ry: 175 },
  faith: { angle: 150, spread: 160, rx: 230, ry: 170 },
  community: { angle: 30, spread: 140, rx: 230, ry: 170 },
}
const onEllipse = (c, rx, ry, deg) => ({ x: r1(c.x + rx * Math.cos(rad(deg))), y: r1(c.y + ry * Math.sin(rad(deg))) })
const CORNER = Object.fromEntries(LAYERS.map((l) => [l.id, point(C, RING, FAN[l.id].angle)]))
const TREES = Object.fromEntries(LAYERS.map((l) => {
  const { angle, spread, rx, ry } = FAN[l.id]
  const node = CORNER[l.id]
  const items = itemsOf(l.id)
  // Branches bow outward along the layer's own direction, like limbs off a trunk
  const bend = onEllipse(node, rx * 0.55, ry * 0.55, angle)
  return [l.id, items.map((it, i) => {
    const a = angle - spread / 2 + (items.length > 1 ? (spread * i) / (items.length - 1) : spread / 2)
    const leaf = onEllipse(node, rx, ry, a)
    return { ...it, ...leaf, path: `M${node.x} ${node.y}Q${bend.x} ${bend.y} ${leaf.x} ${leaf.y}` }
  })]
}))
const FRAME = `M${CORNER.parish.x} ${CORNER.parish.y}L${CORNER.community.x} ${CORNER.community.y}L${CORNER.faith.x} ${CORNER.faith.y}Z`
const SPOKES = LAYERS.map((l) => `M${C.x} ${C.y}L${CORNER[l.id].x} ${CORNER[l.id].y}`).join('')

function LayerNode({ layer, x, y, total, size, active, onPick, hover = false, compact = false }) {
  const on = active === layer.id
  return (
    <button
      type="button"
      className="tri-node absolute"
      style={{ left: pct(x, total.w), top: pct(y, total.h), width: size, height: size }}
      data-on={on}
      data-dim={!!active && !on}
      aria-pressed={on}
      onClick={() => onPick(layer.id)}
      onFocus={() => onPick(layer.id)}
      onMouseEnter={hover ? () => onPick(layer.id) : undefined}
    >
      {!compact && <span className="font-display italic text-gold/70 text-sm leading-none">{layer.numeral}</span>}
      <Emblem name={layer.icon} className={`${compact ? 'w-6 h-6' : 'w-8 h-8 mt-1'} text-gold`} />
      <span className={`font-display font-semibold text-white leading-none ${compact ? 'text-[15px] mt-1.5' : 'text-xl mt-2'}`}>{layer.title}</span>
    </button>
  )
}

function Centre({ x, y, total, size }) {
  return (
    <span className="tri-centre absolute" style={{ left: pct(x, total.w), top: pct(y, total.h), width: size, height: size }} aria-hidden="true">
      <Emblem name="cross" className="w-1/2 h-1/2 text-gold" strokeWidth={2.2} />
    </span>
  )
}

function DesktopTree() {
  const [active, setActive] = useState(null)
  const layer = LAYERS.find((l) => l.id === active)
  return (
    <div className="hidden lg:block">
      <div
        className="relative mx-auto w-full max-w-[1000px]"
        style={{ aspectRatio: `${W} / ${H}` }}
        onMouseLeave={() => setActive(null)}
      >
        {/* Frame: draws itself in when the section scrolls into view */}
        <svg viewBox={`0 0 ${W} ${H}`} className="ornament absolute inset-0 w-full h-full text-gold" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
          <path className="ln" pathLength="1" d={SPOKES} strokeWidth="1" strokeOpacity=".3" />
          <path className="ln" pathLength="1" d={FRAME} strokeWidth="1.6" strokeOpacity=".75" />
        </svg>
        {/* Branches: grow out of the active corner */}
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 w-full h-full text-gold" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
          {LAYERS.map((l) => TREES[l.id].map((b, i) => (
            <path key={`${l.id}-${b.title}`} className="branch" data-on={active === l.id} pathLength="1" d={b.path} strokeWidth="1.2" strokeOpacity=".55" style={d(i, 60)} />
          )))}
        </svg>
        {LAYERS.map((l) => TREES[l.id].map((b, i) => (
          <div
            key={`${l.id}-${b.title}`}
            className="leaf absolute flex flex-col items-center w-[132px] text-center"
            style={{ left: pct(b.x, W), top: pct(b.y, H), ...d(i, 60) }}
            data-on={active === l.id}
            aria-hidden={active !== l.id}
          >
            <span className="grid place-items-center w-10 h-10 rounded-full border border-gold/50 bg-navy text-gold">
              <Emblem name={b.icon} className="w-5 h-5" strokeWidth={2.2} />
            </span>
            <span className="mt-2 text-[13px] leading-snug text-white/85">{b.title}</span>
          </div>
        )))}
        <Centre x={C.x} y={C.y} total={{ w: W, h: H }} size={52} />
        {LAYERS.map((l) => (
          <LayerNode key={l.id} layer={l} {...CORNER[l.id]} total={{ w: W, h: H }} size={124} active={active} onPick={setActive} hover />
        ))}
      </div>
      <p className="text-center text-white/65 text-lg leading-relaxed max-w-xl mx-auto mt-4 min-h-[3.5rem] text-balance" aria-live="polite">
        {layer ? layer.desc : 'Hover over a layer to see what’s inside.'}
      </p>
    </div>
  )
}

/* ── Phones and tablets: tap a corner, the list branches below ── */
const MW = 320, MH = 270, MC = { x: 160, y: 162 }, MRING = 100
const MCORNER = Object.fromEntries(LAYERS.map((l) => [l.id, point(MC, MRING, FAN[l.id].angle)]))
const MFRAME = `M${MCORNER.parish.x} ${MCORNER.parish.y}L${MCORNER.community.x} ${MCORNER.community.y}L${MCORNER.faith.x} ${MCORNER.faith.y}Z`
const MSPOKES = LAYERS.map((l) => `M${MC.x} ${MC.y}L${MCORNER[l.id].x} ${MCORNER[l.id].y}`).join('')

function MobileTree() {
  const [active, setActive] = useState('parish')
  const layer = LAYERS.find((l) => l.id === active)
  return (
    <div className="lg:hidden">
      <div className="relative mx-auto w-full max-w-[320px]" style={{ aspectRatio: `${MW} / ${MH}` }}>
        <svg viewBox={`0 0 ${MW} ${MH}`} className="ornament absolute inset-0 w-full h-full text-gold" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
          <path className="ln" pathLength="1" d={MSPOKES} strokeWidth="1" strokeOpacity=".3" />
          <path className="ln" pathLength="1" d={MFRAME} strokeWidth="1.6" strokeOpacity=".75" />
        </svg>
        <Centre x={MC.x} y={MC.y} total={{ w: MW, h: MH }} size={36} />
        {LAYERS.map((l) => (
          <LayerNode key={l.id} layer={l} {...MCORNER[l.id]} total={{ w: MW, h: MH }} size={92} active={active} onPick={setActive} compact />
        ))}
      </div>
      <p className="smallcaps text-gold/70 text-center text-[13px] mt-4">Tap a layer to explore</p>
      <div className="max-w-md mx-auto mt-6">
        <p className="text-white/65 text-center leading-relaxed text-balance" aria-live="polite">{layer.desc}</p>
        {/* Keyed by layer so the branches grow again on every tap */}
        <ul key={active} className="relative mt-7 ml-5 pl-0 border-l border-gold/35 space-y-3.5">
          {itemsOf(active).map((it, i) => (
            <li key={it.title} className="leaf-row relative flex items-center gap-3 pl-7" style={d(i, 60)}>
              <span className="absolute left-0 top-1/2 w-5 h-px bg-gold/35" aria-hidden="true" />
              <span className="grid place-items-center w-9 h-9 rounded-full border border-gold/50 bg-navy text-gold flex-shrink-0">
                <Emblem name={it.icon} className="w-[18px] h-[18px]" strokeWidth={2.2} />
              </span>
              <span className="text-white/85 text-[15px]">{it.title}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

export default function Trinity() {
  return (
    <Reveal className="mt-14">
      <div className="rv">
        <DesktopTree />
        <MobileTree />
      </div>
    </Reveal>
  )
}
