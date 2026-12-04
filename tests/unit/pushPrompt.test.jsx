// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

// Push state the banner sees; tests change it to mimic the phone's async check
let push
const subscribe = vi.fn(async () => true)
vi.mock('../../src/hooks/usePushNotifications', () => ({ usePushNotifications: () => push }))
vi.mock('../../src/lib/supabase', () => ({ supabase: { from: () => ({ insert: async () => ({}) }) } }))
vi.mock('../../src/utils/i18n', () => ({ useTranslation: () => ({ t: (k, d) => d ?? k }) }))
vi.mock('../../src/hooks/useAuth.jsx', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))

const { askForPush, noteAsked } = await import('../../src/lib/pushAsk.js')
const { default: PushPrompt } = await import('../../src/components/shared/PushPrompt.jsx')

let host, root
const render = () => act(() => { root.render(createElement(MemoryRouter, null, createElement(PushPrompt))) })
const shown = () => host.textContent.includes('Never miss a parish announcement')

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear(); sessionStorage.clear()
  localStorage.setItem('infold-session-count', '5') // past the 3-session wait
  push = { isSupported: true, ready: true, permission: 'default', isSubscribed: false, isLoading: false, subscribe }
  host = document.createElement('div'); document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers() })

describe('PushPrompt', () => {
  it('waits for the permission check before appearing', async () => {
    render()
    expect(shown()).toBe(false)
    await act(async () => { vi.advanceTimersByTime(1600) })
    expect(shown()).toBe(true)
  })

  it('never appears when the check finds notifications already on (the reported bug)', async () => {
    render()                                   // phone starts at 'default'…
    await act(async () => { vi.advanceTimersByTime(500) })
    push = { ...push, permission: 'granted', isSubscribed: true } // …then the check returns
    render()
    await act(async () => { vi.advanceTimersByTime(2000) })
    expect(shown()).toBe(false)
  })

  it('hides itself if notifications turn on while it is showing', async () => {
    render()
    await act(async () => { vi.advanceTimersByTime(1600) })
    expect(shown()).toBe(true)
    push = { ...push, permission: 'granted', isSubscribed: true }
    render()
    expect(shown()).toBe(false)
  })

  it('waits for a slow permission check, however long it takes', async () => {
    push = { ...push, ready: false }
    render()
    await act(async () => { vi.advanceTimersByTime(10000) })
    expect(shown()).toBe(false)
  })

  it('is not shown again right after an answer', async () => {
    render()
    await act(async () => { vi.advanceTimersByTime(1600) })
    await act(async () => { host.querySelector('[aria-label="Not now"]').click() })
    expect(shown()).toBe(false)
    act(() => root.unmount()); root = createRoot(host)
    render()
    await act(async () => { vi.advanceTimersByTime(5000) })
    expect(shown()).toBe(false)
  })

  it('offers a reminder after an RSVP, even if onboarding asked today, but not twice', async () => {
    localStorage.setItem('infold-session-count', '0')
    noteAsked('onboarding')
    render()
    const rsvp = async () => { await act(async () => { askForPush('event'); vi.advanceTimersByTime(1500) }) }
    await rsvp()
    expect(host.textContent).toContain('Want a reminder?')
    await act(async () => { host.querySelector('[aria-label="Not now"]').click() })
    await rsvp()
    expect(host.textContent).toBe('')
  })

  it('does not ask once the phone has refused', async () => {
    push = { ...push, permission: 'denied' }
    render()
    await act(async () => { askForPush('event'); vi.advanceTimersByTime(5000) })
    expect(host.textContent).toBe('')
  })
})
