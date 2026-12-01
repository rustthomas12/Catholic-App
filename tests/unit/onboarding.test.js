import { describe, it, expect } from 'vitest'
import { needsOnboarding } from '../../src/lib/onboarding'

const now = Date.parse('2026-12-01T12:00:00Z')
describe('needsOnboarding', () => {
  it('sends new accounts without a parish to onboarding', () => {
    expect(needsOnboarding({ onboarding_completed: false, parish_id: null, created_at: '2026-11-30T12:00:00Z' }, now)).toBe(true)
  })
  it('leaves older, finished or parish-linked accounts alone', () => {
    expect(needsOnboarding({ onboarding_completed: false, parish_id: null, created_at: '2026-11-20T12:00:00Z' }, now)).toBe(false)
    expect(needsOnboarding({ onboarding_completed: true, parish_id: null, created_at: '2026-11-30T12:00:00Z' }, now)).toBe(false)
    expect(needsOnboarding({ onboarding_completed: false, parish_id: 'p', created_at: '2026-11-30T12:00:00Z' }, now)).toBe(false)
    expect(needsOnboarding(null, now)).toBe(false)
  })
})
