import { describe, it, expect } from 'vitest'
import { linkParts } from '../../src/utils/linkify'
const links = (s) => linkParts(s).filter(p => p.href).map(p => p.href)

describe('linkParts', () => {
  it('finds web addresses, emails and phone numbers', () => {
    expect(links('Sign up: https://forms.gle/abc123.')).toEqual(['https://forms.gle/abc123'])
    expect(links('See www.stmary.org, or stmary.org/vbs?x=1!')).toEqual(['https://www.stmary.org', 'https://stmary.org/vbs?x=1'])
    expect(links('Write office@stmary.org or call (508) 555-0101.')).toEqual(['mailto:office@stmary.org', 'tel:5085550101'])
    expect(links('508-555-0101 / +1 508.555.0102')).toEqual(['tel:5085550101', 'tel:+15085550102'])
    expect(links('(see https://en.wikipedia.org/wiki/Mass_(liturgy))')).toEqual(['https://en.wikipedia.org/wiki/Mass_(liturgy)'])
  })
  it('leaves ordinary text alone', () => {
    for (const s of ['Mass at 7.30 am', 'John 3:16-17', 'Rosary 2026-12-04', 'St. Mary.Come on in', '$1,200.50', 'a.m. and p.m.', 'ID 123456789012', '', null]) expect(links(s)).toEqual([])
  })
  it('never makes a script link and keeps the text exactly', () => {
    expect(links('javascript:alert(1)')).toEqual([])
    const s = 'Hi!\nhttps://a.org/x, bye (b.org).'
    expect(linkParts(s).map(p => p.text).join('')).toBe(s)
  })
})
