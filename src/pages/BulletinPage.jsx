import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { MagnifyingGlassMinusIcon, MagnifyingGlassPlusIcon } from '@heroicons/react/24/outline'
import { supabase } from '../lib/supabase'
import { bulletinUrl } from '../lib/bulletins'
import { openExternal } from '../lib/platform'
import { tx } from '../utils/tx'
import TopBar, { TopBarAction } from '../components/shared/TopBar'
import LoadingSpinner from '../components/shared/LoadingSpinner'

const ZOOMS = [1, 1.5, 2, 3]

async function openPdf(url) {
  // Loaded only when a bulletin is opened (it's large)
  const [pdfjs, { default: PdfWorker }] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker'),
  ])
  pdfjs.GlobalWorkerOptions.workerPort ??= new PdfWorker()
  return pdfjs.getDocument({ url, isEvalSupported: false }).promise
}

// One page, drawn when it comes near the screen. Links work, and screen
// readers get the page's text.
function PdfPage({ pdf, number, width, root }) {
  const box = useRef(null)
  const canvas = useRef(null)
  const [near, setNear] = useState(number === 1)
  const [size, setSize] = useState(null)
  const [links, setLinks] = useState([])
  const [text, setText] = useState('')

  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root: root.current, rootMargin: '800px' })
    seen.observe(box.current)
    return () => seen.disconnect()
  }, [root])

  useEffect(() => {
    if (!near) return
    let task, cancelled = false
    async function draw() {
      const page = await pdf.getPage(number)
      if (cancelled) return
      const view = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width })
      setSize({ ratio: view.height / view.width })
      const el = canvas.current
      // Sharp on phones, within the canvas size phones allow
      const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1.2e7 / (view.width * view.height)))
      el.width = Math.floor(view.width * dpr)
      el.height = Math.floor(view.height * dpr)
      task = page.render({ canvasContext: el.getContext('2d'), viewport: view, transform: [dpr, 0, 0, dpr, 0, 0] })
      await task.promise
      const [notes, content] = await Promise.all([page.getAnnotations(), page.getTextContent()])
      if (cancelled) return
      setText(content.items.map(i => i.str + (i.hasEOL ? '\n' : '')).join(''))
      setLinks(notes.filter(n => n.subtype === 'Link' && /^(https?:|mailto:|tel:)/i.test(n.url ?? '')).map(n => {
        const [x1, y1, x2, y2] = view.convertToViewportRectangle(n.rect)
        return { url: n.url, left: Math.min(x1, x2) / view.width, top: Math.min(y1, y2) / view.height, w: Math.abs(x2 - x1) / view.width, h: Math.abs(y2 - y1) / view.height }
      }))
    }
    draw().catch(() => {}) // cancelled by a zoom or by scrolling past
    const el = canvas.current
    return () => { cancelled = true; task?.cancel(); if (el) el.width = el.height = 0 } // frees the memory
  }, [near, pdf, number, width])

  const pct = (n) => `${n * 100}%`
  return (
    <section ref={box} aria-label={tx('Page {{n}} of {{total}}', { n: number, total: pdf.numPages })}
      className="relative bg-white shadow mx-auto mb-3" style={{ width, height: width * (size?.ratio ?? 11 / 8.5) }}>
      <canvas ref={canvas} aria-hidden="true" className="block w-full h-full" />
      <p className="sr-only whitespace-pre-line">{text}</p>
      {links.map((l, i) => (
        <a key={i} href={l.url} aria-label={l.url} target="_blank" rel="noopener noreferrer"
          onClick={(e) => { if (/^http/i.test(l.url)) { e.preventDefault(); openLink(l.url) } }}
          className="absolute" style={{ left: pct(l.left), top: pct(l.top), width: pct(l.w), height: pct(l.h) }} />
      ))}
    </section>
  )
}

function openLink(url) {
  if (window.Capacitor?.isNativePlatform?.()) openExternal(url)
  else window.open(url, '_blank', 'noopener')
}

// /bulletin/:id: the parish bulletin, read inside the app
export default function BulletinPage() {
  const { id } = useParams()
  const [bulletin, setBulletin] = useState(null)
  const [pdf, setPdf] = useState(null)
  const [problem, setProblem] = useState(null) // 'missing' | 'failed'
  const [attempt, setAttempt] = useState(0)
  const [zoom, setZoom] = useState(0)
  const [fit, setFit] = useState(0)
  const area = useRef(null)

  useEffect(() => {
    let doc, cancelled = false
    setProblem(null); setPdf(null)
    async function load() {
      const { data, error } = await supabase.from('parish_bulletins')
        .select('id, title, file_path, parish_id, parish:parishes!parish_id(name)').eq('id', id).maybeSingle()
      if (cancelled) return
      if (!data) { setProblem(error && error.code !== '22P02' ? 'failed' : 'missing'); return }
      setBulletin(data)
      document.title = `${data.title} | inFold`
      doc = await openPdf(bulletinUrl(data.file_path))
      if (cancelled) doc.destroy()
      else setPdf(doc)
    }
    load().catch(() => { if (!cancelled) setProblem('failed') })
    return () => { cancelled = true; doc?.destroy() }
  }, [id, attempt])

  useEffect(() => {
    const el = area.current
    const measure = () => setFit(Math.min(el.clientWidth - 16, 900))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Keep the same spot in view when zooming
  function changeZoom(step) {
    const el = area.current
    const next = Math.min(ZOOMS.length - 1, Math.max(0, zoom + step))
    const k = ZOOMS[next] / ZOOMS[zoom]
    const x = (el.scrollLeft + el.clientWidth / 2) * k - el.clientWidth / 2
    const y = (el.scrollTop + el.clientHeight / 2) * k - el.clientHeight / 2
    setZoom(next)
    requestAnimationFrame(() => requestAnimationFrame(() => el.scrollTo(x, y)))
  }

  return (
    <div className="chat-viewport bg-lightbg md:ml-60 flex flex-col">
      <TopBar title={bulletin?.title ?? tx('Bulletin')} back={true}
        actions={pdf && <>
          <TopBarAction label={tx('Zoom out')} icon={MagnifyingGlassMinusIcon} onClick={() => changeZoom(-1)} />
          <TopBarAction label={tx('Zoom in')} icon={MagnifyingGlassPlusIcon} onClick={() => changeZoom(1)} />
        </>} />
      <div ref={area} className="flex-1 min-h-0 overflow-auto p-2" tabIndex={0} role="region" aria-label={bulletin?.title ?? tx('Bulletin')}>
        {problem ? (
          <div className="py-16 px-4 text-center space-y-3">
            <p className="text-sm text-gray-600">{problem === 'missing'
              ? <><b className="block text-navy text-base">{tx("This bulletin isn't available")}</b>{tx('It may have been removed by the parish.')}</>
              : tx("Couldn't open the bulletin. Check your connection and try again.")}</p>
            {problem === 'failed'
              ? <button type="button" onClick={() => setAttempt(n => n + 1)} className="bg-navy text-white text-sm font-semibold px-4 min-h-[44px] rounded-xl">{tx('Try again')}</button>
              : <Link to="/" className="text-sm font-semibold text-navy underline">{tx('Go to your feed')}</Link>}
          </div>
        ) : !pdf ? <div className="py-16 flex justify-center"><LoadingSpinner /></div>
          : fit > 0 && Array.from({ length: pdf.numPages }, (_, i) => (
            <PdfPage key={i} pdf={pdf} number={i + 1} width={Math.round(fit * ZOOMS[zoom])} root={area} />
          ))}
      </div>
    </div>
  )
}
