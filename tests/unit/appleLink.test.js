import { describe, it, expect, vi } from 'vitest'
vi.mock('../../src/lib/supabase', () => ({ supabase: {} }))
import { appleTokenFrom } from '../../src/lib/appleLink'

const apple = { identities: [{ provider: 'apple' }, { provider: 'google' }] }
describe('appleTokenFrom', () => {
  it('finds the token Apple sends with a new session', () => {
    expect(appleTokenFrom({ provider_refresh_token: 'r1.abc', user: apple })).toBe('r1.abc')
  })
  it("ignores Google's token, other accounts and ordinary sessions", () => {
    expect(appleTokenFrom({ provider_refresh_token: '1//0abc', user: apple })).toBeNull()
    expect(appleTokenFrom({ provider_refresh_token: 'r1.abc', user: { identities: [{ provider: 'email' }] } })).toBeNull()
    expect(appleTokenFrom({ user: apple })).toBeNull()
    expect(appleTokenFrom(null)).toBeNull()
  })
})
