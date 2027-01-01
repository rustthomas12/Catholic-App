import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, useLocation } from 'react-router-dom'

const LINK = 'https://app.getinfold.app/p/7KQ4MD'
const app = vi.hoisted(() => ({ launch: null, listeners: {} }))
vi.mock('@capacitor/app', () => ({ App: {
  getLaunchUrl: async () => (app.launch ? { url: app.launch } : undefined),
  addListener: async (name, fn) => { app.listeners[name] = fn; return { remove() {} } },
} }))
vi.mock('@capacitor-firebase/messaging', () => ({ FirebaseMessaging: { addListener: async () => ({ remove() {} }) } }))
vi.mock('../../src/lib/supabase', () => ({ supabase: {}, supabaseAuth: { auth: {} } }))
vi.mock('../../src/components/shared/Toast', () => ({ toast: {} }))
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: { addListener: async () => ({ remove() {} }) } }))
vi.mock('../../src/hooks/useAuth.jsx', () => ({ useAuth: () => ({ user: null }) }))
vi.mock('../../src/lib/confessionStore', () => ({ syncConfessionReminder: async () => {} }))
import NativeBridge from '../../src/components/shared/NativeBridge'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root, box
const Where = () => <p id="at">{useLocation().pathname}</p>
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 20)) })
const at = () => box.querySelector('#at').textContent
async function open() {
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
  await act(async () => root.render(<BrowserRouter><NativeBridge /><Where /><Link id="open" to="/parish/1">Open the parish</Link><Link id="home" to="/">Home</Link></BrowserRouter>))
  await settle()
}
const tap = async (id) => { await act(async () => box.querySelector(id).click()); await settle() }

describe('NativeBridge links', () => {
  beforeEach(() => { sessionStorage.clear(); window.history.replaceState(null, '', '/'); app.launch = LINK; app.listeners = {} })
  afterEach(async () => { await act(async () => root.unmount()); box.remove() })

  it('follows the link the app was opened with once, not on every screen change', async () => {
    await open()
    expect(at()).toBe('/p/7KQ4MD')
    await tap('#open')
    expect(at()).toBe('/parish/1')
    await tap('#home')
    expect(at()).toBe('/')
  })

  it('does not follow it again when the app reloads its page', async () => {
    await open(); await tap('#open')
    await act(async () => root.unmount()); box.remove()
    await open()
    expect(at()).toBe('/parish/1')
  })

  it('still opens links that arrive while the app is running', async () => {
    await open(); await tap('#open')
    await act(async () => app.listeners.appUrlOpen({ url: 'https://app.getinfold.app/parish/2' })); await settle()
    expect(at()).toBe('/parish/2')
  })
})
