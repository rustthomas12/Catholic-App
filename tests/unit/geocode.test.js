import { describe, it, expect, vi, afterEach } from 'vitest'
import { locateAddress } from '../../src/lib/geocode.js'

const ojai = { address: '123 Mains St', city: 'Ojai', state: 'CA', zip: '93023' }
const hit = [{ lat: '34.45', lon: '-119.24' }]
const reply = (fn) => vi.stubGlobal('fetch', vi.fn(async (url) => fn(new URL(url).searchParams)))
const ok = (body) => ({ ok: true, json: async () => body })
afterEach(() => vi.unstubAllGlobals())

describe('locateAddress', () => {
  it('uses the street address when the map knows it', async () => {
    reply(() => ok(hit))
    expect(await locateAddress(ojai)).toEqual({ position: { latitude: 34.45, longitude: -119.24 }, failed: false })
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('falls back to the ZIP code when the street is unknown (the reported bug)', async () => {
    reply((p) => ok(p.get('postalcode') === '93023' ? hit : []))
    expect((await locateAddress(ojai)).position).toEqual({ latitude: 34.45, longitude: -119.24 })
  })
  it('falls back to the town without a ZIP code', async () => {
    reply((p) => ok(p.get('city') === 'Ojai' ? hit : []))
    expect((await locateAddress({ ...ojai, zip: '' })).position).not.toBeNull()
  })
  it('tells "not found" apart from "could not ask"', async () => {
    reply(() => ok([]))
    expect(await locateAddress(ojai)).toEqual({ position: null, failed: false })
    reply(() => { throw new Error('offline') })
    expect(await locateAddress(ojai)).toEqual({ position: null, failed: true })
  })
})
