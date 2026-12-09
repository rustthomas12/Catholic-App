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
  { id: 'parish', icon: 'church', numeral: 'I', title: 'Parish' },
  { id: 'faith', icon: 'chalice', numeral: 'II', title: 'Faith' },
  { id: 'community', icon: 'fellowship', numeral: 'III', title: 'Community' },
]
const itemsOf = (id) => FEATURES.find((f) => f.id === id)?.items || []

const rad = (deg) => (deg * Math.PI) / 180
const r1 = (n) => Math.round(n * 10) / 10
const pct = (v, total) => `${(v / total) * 100}%`
const point = (c, radius, deg) => ({ x: r1(c.x + radius * Math.cos(rad(deg))), y: r1(c.y + radius * Math.sin(rad(deg))) })

/* ── Computer: the full tree ──────────────────────────────── */
// Canvas units; the whole drawing scales with its width
const W = 1000, H = 690, C = { x: 500, y: 365 }, RING = 190
// Angles in screen terms (0° = right, 90° = down). Each tree fans out away
// from the centre of the triangle along an ellipse (rx wide, ry tall): wide
// enough that no two labels touch, flat enough to keep the drawing compact.
const FAN = {
  parish: { angle: -90, spread: 160, rx: 320, ry: 110 },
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
    // Branches that climb carry their label above the icon, clear of the corner
    return { ...it, ...leaf, up: leaf.y < node.y - 30, path: `M${node.x} ${node.y}Q${bend.x} ${bend.y} ${leaf.x} ${leaf.y}` }
  })]
}))
const FRAME = `M${CORNER.parish.x} ${CORNER.parish.y}L${CORNER.community.x} ${CORNER.community.y}L${CORNER.faith.x} ${CORNER.faith.y}Z`
const SPOKES = LAYERS.map((l) => `M${C.x} ${C.y}L${CORNER[l.id].x} ${CORNER[l.id].y}`).join('')

function LayerNode({ layer, x, y, total, size, active, onPick, hover = false, compact = false }) {
  const on = active === layer.id
  return (
    <button
      type="button"
      className={`tri-node absolute ${compact ? '' : 'pb-4'}`}
      style={{ left: pct(x, total.w), top: pct(y, total.h), width: size, height: size }}
      data-on={on}
      data-dim={!!active && !on}
      aria-pressed={on}
      onClick={() => onPick(layer.id)}
      onFocus={() => onPick(layer.id)}
      onMouseEnter={hover ? () => onPick(layer.id) : undefined}
    >
      {!compact && <span className="font-display italic text-gold/70 text-lg leading-none">{layer.numeral}</span>}
      <Emblem name={layer.icon} className={`${compact ? 'w-6 h-6' : 'w-14 h-14 mt-0.5'} text-gold`} />
      <span className={`font-display font-semibold text-white leading-none ${compact ? 'text-[15px] mt-1.5' : 'text-[1.75rem] mt-1.5'}`}>{layer.title}</span>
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
            className={`leaf absolute flex items-center w-[132px] text-center ${b.up ? 'leaf-up flex-col-reverse' : 'flex-col'}`}
            style={{ left: pct(b.x, W), top: pct(b.y, H), ...d(i, 60) }}
            data-on={active === l.id}
            aria-hidden={active !== l.id}
          >
            <span className="grid place-items-center w-10 h-10 rounded-full border border-gold/50 bg-navy text-gold">
              <Emblem name={b.icon} className="w-5 h-5" strokeWidth={2.2} />
            </span>
            <span className={`${b.up ? 'mb-2' : 'mt-2'} text-[13px] leading-snug text-white/85`}>{b.title}</span>
          </div>
        )))}
        <Centre x={C.x} y={C.y} total={{ w: W, h: H }} size={52} />
        {LAYERS.map((l) => (
          <LayerNode key={l.id} layer={l} {...CORNER[l.id]} total={{ w: W, h: H }} size={156} active={active} onPick={setActive} hover />
        ))}
      </div>
      <p className={`smallcaps text-gold/70 text-center text-[13px] mt-2 transition-opacity duration-500 ${active ? 'opacity-0' : ''}`}>
        Hover over a layer to explore
      </p>
    </div>
  )
}

/* ── Phones and tablets: a dial and a growing tree ─────────────
   Tapping a layer turns the triangle until that layer points down. A gold
   trunk then grows out of it, and its features branch off left and right. */
const MS = 330, MC = { x: 165, y: 165 }, MRING = 108, MNODE = 'min(108px, 32.7%)'
const MCORNER = Object.fromEntries(LAYERS.map((l) => [l.id, point(MC, MRING, FAN[l.id].angle)]))
const MFRAME = `M${MCORNER.parish.x} ${MCORNER.parish.y}L${MCORNER.community.x} ${MCORNER.community.y}L${MCORNER.faith.x} ${MCORNER.faith.y}Z`
const MSPOKES = LAYERS.map((l) => `M${MC.x} ${MC.y}L${MCORNER[l.id].x} ${MCORNER[l.id].y}`).join('')
// The turn that brings each layer to the bottom (90°)
const TURN = Object.fromEntries(LAYERS.map((l) => [l.id, 90 - FAN[l.id].angle]))
// Shortest way round from where the dial is now
const nearest = (from, to) => from + ((((to - from) % 360) + 540) % 360) - 180

function MobileTree() {
  const [active, setActive] = useState('parish')
  const [turn, setTurn] = useState(TURN.parish)
  const items = itemsOf(active)
  const pick = (id) => { setActive(id); setTurn((t) => nearest(t, TURN[id])) }
  // Nodes and the cross turn back the other way, so they always read upright
  const upright = (extra = '') => ({ transform: `translate(-50%, -50%) rotate(${-turn}deg)${extra}` })
  return (
    <div className="lg:hidden">
      <p className="smallcaps text-gold/70 text-center text-[13px]">Tap a layer to turn the triangle</p>
      <div className="relative mx-auto w-full max-w-[330px] aspect-square mt-1">
        <div className="tri-spin absolute inset-0" style={{ transform: `rotate(${turn}deg)` }}>
          <svg viewBox={`0 0 ${MS} ${MS}`} className="ornament absolute inset-0 w-full h-full text-gold" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
            <path className="ln" pathLength="1" d={MSPOKES} strokeWidth="1" strokeOpacity=".3" />
            <path className="ln" pathLength="1" d={MFRAME} strokeWidth="1.6" strokeOpacity=".75" />
          </svg>
          <span className="tri-centre absolute" style={{ left: pct(MC.x, MS), top: pct(MC.y, MS), width: 36, height: 36, ...upright() }} aria-hidden="true">
            <Emblem name="cross" className="w-1/2 h-1/2 text-gold" strokeWidth={2.2} />
          </span>
          {LAYERS.map((l) => {
            const on = active === l.id
            return (
              <button
                key={l.id}
                type="button"
                className="tri-node absolute"
                style={{ left: pct(MCORNER[l.id].x, MS), top: pct(MCORNER[l.id].y, MS), width: MNODE, height: MNODE, ...upright(on ? ' scale(1.07)' : '') }}
                data-on={on}
                data-dim={!on}
                aria-pressed={on}
                onClick={() => pick(l.id)}
              >
                <Emblem name={l.icon} className="w-9 h-9 text-gold" />
                <span className="font-display font-semibold text-white leading-none text-[clamp(15px,4.5vw,18px)] mt-1.5">{l.title}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* The tree: keyed by layer so it grows again on every turn */}
      <div key={active} className="relative mx-auto max-w-[380px] -mt-3 pt-3 pb-2">
        <span className="trunk absolute top-0 bottom-0 w-px bg-gradient-to-b from-gold/80 via-gold/45 to-gold/10" style={{ left: 'calc(50% - .5px)' }} aria-hidden="true" />
        <ul className="relative">
          {items.map((it, i) => {
            const left = i % 2 === 0
            return (
              <li key={it.title} className={`twig grid grid-cols-2 items-center ${i ? '-mt-2' : ''}`} data-side={left ? 'l' : 'r'} style={d(i, 120, 450)}>
                <div className={`flex items-center gap-2.5 ${left ? 'col-start-1 justify-end text-right' : 'col-start-2'}`}>
                  {!left && <span className="w-4 h-px bg-gold/50 flex-shrink-0" aria-hidden="true" />}
                  {left && <span className="text-white/85 text-[14px] leading-snug">{it.title}</span>}
                  <span className="grid place-items-center w-9 h-9 rounded-full border border-gold/50 bg-navy text-gold flex-shrink-0">
                    <Emblem name={it.icon} className="w-[18px] h-[18px]" strokeWidth={2.2} />
                  </span>
                  {!left && <span className="text-white/85 text-[14px] leading-snug">{it.title}</span>}
                  {left && <span className="w-4 h-px bg-gold/50 flex-shrink-0" aria-hidden="true" />}
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

export default function Trinity() {
  return (
    <Reveal className="mt-6 lg:mt-8">
      <div className="rv">
        <DesktopTree />
        <MobileTree />
      </div>
    </Reveal>
  )
}
