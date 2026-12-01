import { describe, it, expect, beforeEach } from 'vitest'
import { isAuthLinkError, setAuthNotice, peekAuthNotice, clearAuthNotice, markSuspended } from '../../src/lib/authNotice'

describe('isAuthLinkError', () => {
  it('spots Supabase link errors', () => {
    expect(isAuthLinkError('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid')).toBe(true)
  })
  it('ignores successful links and empty hashes', () => {
    expect(isAuthLinkError('#access_token=a&refresh_token=b&type=signup')).toBe(false)
    expect(isAuthLinkError('')).toBe(false)
    expect(isAuthLinkError('#')).toBe(false)
    expect(isAuthLinkError('#section-2')).toBe(false)
  })
})

describe('auth notices', () => {
  beforeEach(() => clearAuthNotice())
  it('keeps a notice until cleared', () => {
    markSuspended()
    expect(peekAuthNotice()?.kind).toBe('suspended')
    expect(peekAuthNotice()?.text).toMatch(/suspended/)
    clearAuthNotice()
    expect(peekAuthNotice()).toBeNull()
  })
  it('ignores unknown kinds', () => {
    setAuthNotice('nonsense')
    expect(peekAuthNotice()).toBeNull()
  })
})
