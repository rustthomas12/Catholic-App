import { describe, it, expect, vi, beforeEach } from 'vitest'

// Server rows from before the tracker moved onto the device
const server = { rows: [], deleted: false, failSelect: false }
vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: async () => (server.failSelect ? { error: new Error('offline') } : { data: server.rows, error: null }) }),
      delete: () => ({ eq: async () => { server.deleted = true; server.rows = []; return { error: null } } }),
    }),
  },
}))

const store = await import('../../src/lib/confessionStore')

beforeEach(() => {
  localStorage.clear()
  Object.assign(server, { rows: [], deleted: false, failSelect: false })
})

describe('confession store (on the device)', () => {
  it('keeps dates newest first, one per day', async () => {
    await store.addConfession('u1', '2026-11-02')
    await store.addConfession('u1', '2026-12-20')
    await store.addConfession('u1', '2026-11-02')
    expect(await store.listConfessions('u1')).toEqual(['2026-12-20', '2026-11-02'])
  })

  it('changes, removes and clears entries', async () => {
    await store.addConfession('u1', '2026-11-02')
    await store.addConfession('u1', '2026-12-20')
    await store.changeConfession('u1', '2026-11-02', '2026-10-01')
    expect(await store.listConfessions('u1')).toEqual(['2026-12-20', '2026-10-01'])
    await store.removeConfession('u1', '2026-12-20')
    expect(await store.listConfessions('u1')).toEqual(['2026-10-01'])
    await store.clearConfessions('u1')
    expect(await store.listConfessions('u1')).toEqual([])
  })

  it('keeps each account separate', async () => {
    await store.addConfession('u1', '2026-11-02')
    expect(await store.listConfessions('u2')).toEqual([])
  })

  it('copies old server dates onto the device once, then deletes them there', async () => {
    server.rows = [{ confessed_at: '2026-09-09' }, { confessed_at: '2026-10-10' }]
    expect(await store.listConfessions('u1')).toEqual(['2026-10-10', '2026-09-09'])
    expect(server.deleted).toBe(true)
    // Not again: a later server row (there can't be one) is ignored
    server.rows = [{ confessed_at: '2026-01-01' }]
    expect(await store.listConfessions('u1')).toEqual(['2026-10-10', '2026-09-09'])
  })

  it('tries the import again later when offline', async () => {
    server.failSelect = true
    expect(await store.listConfessions('u1')).toEqual([])
    server.failSelect = false
    server.rows = [{ confessed_at: '2026-09-09' }]
    expect(await store.listConfessions('u1')).toEqual(['2026-09-09'])
  })

  it('forgets everything for an account on deletion', async () => {
    await store.addConfession('u1', '2026-11-02')
    await store.forgetConfessions('u1')
    expect(localStorage.getItem('infold-confessions:u1')).toBeNull()
  })
})
