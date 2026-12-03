import { describe, it, expect } from 'vitest'
import {
  isNative, canPurchaseInApp, canEnterCard, apiUrl, publicOrigin, authRedirectUrl, deepLinkToPath, parseAuthTokens, APP_ORIGIN,
} from '../../src/lib/platform'

// In jsdom Capacitor reports the 'web' platform — the web app must behave
// exactly as it did before the native work.
describe('platform helpers on the web', () => {
  it('is not native', () => {
    expect(isNative).toBe(false)
    expect(canPurchaseInApp).toBe(true) // plans are sold on the website
  })

  it('keeps API calls relative', () => {
    expect(apiUrl('/api/readings?date=2026-10-12')).toBe('/api/readings?date=2026-10-12')
  })

  it('uses the page origin for public and auth URLs', () => {
    expect(publicOrigin()).toBe(window.location.origin)
    expect(authRedirectUrl('/onboarding')).toBe(`${window.location.origin}/onboarding`)
  })
})

describe('deepLinkToPath', () => {
  it('maps universal links on the app domain', () => {
    expect(deepLinkToPath(`${APP_ORIGIN}/join/ABC123`)).toBe('/join/ABC123')
    expect(deepLinkToPath(`${APP_ORIGIN}/org-admin/9?tab=billing#x`)).toBe('/org-admin/9?tab=billing#x')
  })

  it('maps infold:// links', () => {
    expect(deepLinkToPath('infold://settings')).toBe('/settings')
    expect(deepLinkToPath('infold://org-admin/123?tab=billing&subscribed=true'))
      .toBe('/org-admin/123?tab=billing&subscribed=true')
    expect(deepLinkToPath('infold://onboarding#access_token=a&refresh_token=b'))
      .toBe('/onboarding#access_token=a&refresh_token=b')
    expect(deepLinkToPath('infold://')).toBe('/')
  })

  it('follows the email-link bounce page to its destination', () => {
    expect(deepLinkToPath(`${APP_ORIGIN}/api/native-return?to=%2Fonboarding#access_token=a&refresh_token=b`))
      .toBe('/onboarding#access_token=a&refresh_token=b')
    expect(deepLinkToPath(`${APP_ORIGIN}/api/native-return?to=https%3A%2F%2Fevil.example.com`)).toBe('/')
    expect(deepLinkToPath(`${APP_ORIGIN}/api/native-return?to=%2F%2Fevil.example.com`)).toBe('/')
  })

  it('ignores other hosts, API routes and junk', () => {
    expect(deepLinkToPath('https://evil.example.com/settings')).toBeNull()
    expect(deepLinkToPath(`${APP_ORIGIN}/api/delete-account`)).toBeNull()
    expect(deepLinkToPath('not a url')).toBeNull()
    expect(deepLinkToPath('')).toBeNull()
  })
})

describe('parseAuthTokens', () => {
  it('reads Supabase implicit-flow tokens from the fragment', () => {
    expect(parseAuthTokens('infold://reset-password#access_token=AT&refresh_token=RT&type=recovery'))
      .toEqual({ access_token: 'AT', refresh_token: 'RT', type: 'recovery', provider_refresh_token: null })
  })

  it('returns null without both tokens', () => {
    expect(parseAuthTokens('infold://onboarding')).toBeNull()
    expect(parseAuthTokens('infold://onboarding#access_token=AT')).toBeNull()
  })
})

describe('canEnterCard', () => {
  const desktop = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36'
  it('allows desktop browsers', () => {
    expect(canEnterCard({ native: false, width: 1280, ua: desktop })).toBe(true)
  })
  it('refuses the apps, phones, tablets and narrow windows', () => {
    expect(canEnterCard({ native: true, width: 1280, ua: desktop })).toBe(false)
    expect(canEnterCard({ native: false, width: 390, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148' })).toBe(false)
    expect(canEnterCard({ native: false, width: 1200, ua: 'Mozilla/5.0 (Linux; Android 15; Pixel Tablet) Chrome/130' })).toBe(false)
    expect(canEnterCard({ native: false, width: 800, ua: desktop })).toBe(false)
  })
})
