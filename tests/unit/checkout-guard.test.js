// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

let plan = []
const created = []
vi.mock('stripe', () => ({
  default: class { constructor() { this.checkout = { sessions: { create: async (a) => { created.push(a); return { url: 'https://stripe.test' } } } } } },
}))
vi.mock('../../api/_auth.js', async (original) => ({
  ...(await original()),
  getSessionUser: async () => ({ id: 'u1', email: 'a@example.org' }),
  isPlatformAdmin: async () => false,
  isOrgAdmin: async () => true,
  isParishAdmin: async () => true,
  serviceSelect: async (path) => (/^(parish|org)_subscriptions/.test(path) ? plan : []),
}))
process.env.SUPABASE_URL ??= 'https://x.test'; process.env.VITE_SUPABASE_URL ??= 'https://x.test'; process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'k'
process.env.STRIPE_PRICE_PARISH_MEDIUM = 'price_x'; process.env.STRIPE_PRICE_NATIONAL_STARTER = 'price_y'

const call = async (file, body) => {
  const { default: handler } = await import(file)
  const res = { code: 0, body: null, setHeader() {}, status(c) { this.code = c; return this }, json(b) { this.body = b; return this }, end() { return this } }
  await handler({ method: 'POST', headers: { origin: 'https://app.getinfold.app' }, body }, res)
  return res
}
const org = () => call('../../api/create-org-checkout-session.js', { orgId: 'o1', billingTrack: 'national', tier: 'national_starter' })
const parish = () => call('../../api/create-parish-checkout-session.js', { parishId: 'p1', tierKey: 'medium', applicantRole: 'pastor' })

describe.each([['parish', parish], ['organization', org]])('%s checkout', (_, go) => {
  beforeEach(() => { created.length = 0 })
  it.each(['trialing', 'active', 'past_due', 'paused'])('refuses a second plan while one is %s', async (status) => {
    plan = [{ status }]
    expect((await go()).code).toBe(409)
    expect(created).toHaveLength(0)
  })
  it('gives a first plan the free trial, and a restarted one none', async () => {
    plan = []
    const first = await go()
    expect(first.body).toEqual({ url: 'https://stripe.test' })
    expect(created[0].subscription_data.trial_period_days).toBe(90)
    plan = [{ status: 'canceled' }]
    await go()
    expect(created[1].subscription_data.trial_period_days).toBeUndefined()
  })
})
