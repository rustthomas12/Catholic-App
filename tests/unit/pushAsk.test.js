// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
vi.mock('../../src/lib/supabase', () => ({ supabase: { from: () => ({ insert: async () => ({}) }) } }))
import { BANNER_GAP, MOMENT_GAP, canShowBanner, canShowMoment, noteAsked, turnOnPush } from '../../src/lib/pushAsk.js'

const T = Date.parse('2026-12-04T12:00:00Z')
beforeEach(() => localStorage.clear())

describe('how often inFold asks about notifications', () => {
  it('shows the banner at most three times, ten days apart', () => {
    let now = T
    for (let i = 0; i < 3; i++) {
      expect(canShowBanner(now)).toBe(true)
      noteAsked('banner', now)
      expect(canShowBanner(now + BANNER_GAP - 1)).toBe(false)
      now += BANNER_GAP
    }
    expect(canShowBanner(now + 10 * BANNER_GAP)).toBe(false)
  })
  it('asks once per kind of moment, never two in a day', () => {
    noteAsked('event', T)
    expect(canShowMoment('group', T + MOMENT_GAP - 1)).toBe(false)
    expect(canShowMoment('group', T + MOMENT_GAP)).toBe(true)
    expect(canShowMoment('event', T + 100 * MOMENT_GAP)).toBe(false)
    expect(canShowMoment('nonsense', T + 100 * MOMENT_GAP)).toBe(false)
  })
  it('gives people who closed the old banner another chance, later', () => {
    localStorage.setItem('infold-push-dismissed', 'true')
    expect(canShowBanner(T)).toBe(false)
    expect(canShowBanner(T + BANNER_GAP)).toBe(true)
  })
  it('copes with damaged storage', () => {
    localStorage.setItem('infold-push-ask', '{oops')
    expect(canShowBanner(T)).toBe(true)
  })
  it('reports whether notifications really came on', async () => {
    expect(await turnOnPush(async () => true, 'banner')).toBe(true)
    expect(await turnOnPush(async () => false, 'banner')).toBe(false)
    expect(await turnOnPush(async () => undefined, 'banner')).toBe(false)
  })
})
