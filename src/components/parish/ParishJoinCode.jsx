import { tx } from '../../utils/tx'
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { supabase } from '../../lib/supabase'
import { toast } from '../shared/Toast'
import { publicOrigin } from '../../lib/platform'

// How parishioners join (migration 121): the link / QR code opens
// /p/<code> (the app if installed), and the 6-character code is the backup.
// Shown on the parish dashboard and in Admin → Parishes (compact).

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

function joinLink(code) {
  return `${publicOrigin()}/p/${code}`
}

// knownCode: the code when the caller already loaded the parish (saves a request)
export default function ParishJoinCode({ parishId, parishName, compact = false, onShared, knownCode }) {
  const [code, setCode] = useState(knownCode ?? null)
  const [qr, setQr] = useState(null) // data URL

  useEffect(() => {
    if (knownCode) { setCode(knownCode); return }
    let live = true
    supabase.from('parishes').select('join_code').eq('id', parishId).maybeSingle()
      .then(({ data }) => { if (live) setCode(data?.join_code ?? null) })
    return () => { live = false }
  }, [parishId, knownCode])

  useEffect(() => {
    if (!code || compact) return
    let live = true
    QRCode.toDataURL(joinLink(code), { width: 640, margin: 1, color: { dark: '#1B2A4A', light: '#FFFFFF' } })
      .then(url => { if (live) setQr(url) }).catch(() => {})
    return () => { live = false }
  }, [code, compact])

  if (!code) return null
  const link = joinLink(code)
  const name = parishName || 'our parish'
  const invite = `Join ${name} on inFold! Tap to join: ${link}\n\nOr download inFold and enter parish code ${code}.`

  async function copy(text, what) {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(`${what} copied`)
      onShared?.()
    } catch {
      toast.error(tx('Copy failed. Select the text and copy it instead.'))
    }
  }

  function downloadQr() {
    const a = document.createElement('a')
    a.href = qr
    a.download = `${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-infold-qr.png`
    a.click()
    onShared?.()
  }

  // A bulletin insert / poster, printed from a new window
  function printInsert() {
    const w = window.open('', '_blank')
    if (!w) { toast.error(tx('Allow pop-ups to print the insert.')); return }
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(name)} on inFold</title>
<style>
  @page { size: letter; margin: 0.5in }
  body { font-family: Georgia, serif; color: #1B2A4A; margin: 0; }
  .card { border: 3px solid #C9A84C; border-radius: 18px; padding: 36px 40px; text-align: center; max-width: 6.5in; margin: 0 auto; }
  .eyebrow { font: 600 13px/1.2 -apple-system, Segoe UI, sans-serif; letter-spacing: .18em; text-transform: uppercase; color: #8a6d1f; }
  h1 { font-size: 34px; margin: 10px 0 6px; }
  p { font-size: 17px; line-height: 1.5; margin: 6px 0; }
  img { width: 3in; height: 3in; margin: 18px auto 8px; display: block; }
  .code { font: 700 30px/1 ui-monospace, Menlo, monospace; letter-spacing: .3em; margin: 6px 0 14px; }
  .url { font: 14px -apple-system, Segoe UI, sans-serif; color: #555; margin-top: 14px; }
</style></head><body>
<div class="card">
  <div class="eyebrow">Stay connected</div>
  <h1>Join ${esc(name)} on inFold</h1>
  <p>Announcements, events, Mass times and our parish community, in one free app.</p>
  <img src="${qr}" alt="QR code to join ${esc(name)}">
  <p><strong>Scan with your phone's camera</strong></p>
  <p>or download <strong>inFold</strong> and enter parish code</p>
  <div class="code">${esc(code)}</div>
  <div class="url">${esc(link)}</div>
</div>
<script>window.onload = () => { window.print() }</script>
</body></html>`)
    w.document.close()
    onShared?.()
  }

  if (compact) {
    return (
      <span className="inline-flex items-center gap-2 text-sm">
        <span className="text-gray-500">{tx('Join code')}</span>
        <button type="button" onClick={() => copy(code, 'Code')} title={tx('Copy code')}
          className="font-mono font-bold tracking-widest text-navy bg-lightbg rounded-lg px-2 py-0.5 hover:bg-gold/20">
          {code}
        </button>
      </span>
    )
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex flex-col sm:flex-row gap-4">
      {qr && <img src={qr} alt={`QR code that opens ${name} on inFold`} className="w-32 h-32 rounded-lg border border-gray-100 self-center flex-shrink-0" />}
      <div className="flex-1 min-w-0 space-y-2">
        <div>
          <h2 className="font-bold text-navy text-sm">{tx('Invite your parishioners')}</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            {tx('Put the QR code in the bulletin or on a poster, or share the link. Scanning it opens inFold straight into your parish. No app yet? They can enter the code instead.')}
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <p className="font-mono text-2xl font-bold tracking-[0.3em] text-navy select-all" aria-label={`Join code ${code.split('').join(' ')}`}>{code}</p>
          <span className="text-xs text-gray-500 break-all">{link.replace(/^https?:\/\//, '')}</span>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button type="button" onClick={printInsert} disabled={!qr}
            className="text-sm font-semibold bg-navy text-white rounded-xl px-3 py-2 hover:bg-navy/90 min-h-[40px] disabled:opacity-50">
            {tx('Print bulletin insert')}
          </button>
          <button type="button" onClick={downloadQr} disabled={!qr}
            className="text-sm font-semibold border border-gray-200 rounded-xl px-3 py-2 hover:border-navy min-h-[40px] disabled:opacity-50">
            {tx('Download QR')}
          </button>
          <button type="button" onClick={() => copy(invite, 'Invite message')}
            className="text-sm font-semibold border border-gray-200 rounded-xl px-3 py-2 hover:border-navy min-h-[40px]">
            {tx('Copy invite message')}
          </button>
          <button type="button" onClick={() => copy(code, 'Code')}
            className="text-sm font-semibold border border-gray-200 rounded-xl px-3 py-2 hover:border-navy min-h-[40px]">
            {tx('Copy code')}
          </button>
        </div>
      </div>
    </div>
  )
}
