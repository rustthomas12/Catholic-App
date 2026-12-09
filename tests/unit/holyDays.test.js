import { describe, it, expect } from 'vitest'
import { parishObservances, upcomingObservances, ymd } from '../../src/utils/holyDays'

const find = (list, id) => list.filter(o => o.id === id).map(o => [ymd(o.date), o.kind, o.reason].filter(Boolean))

describe('holy days of obligation (US)', () => {
  it('keeps a weekday holy day as an obligation', () => {
    // Dec 8, 2026 is a Tuesday
    expect(find(parishObservances(2026), 'immaculate')).toEqual([['2026-12-08', 'obligation']])
  })
  it('lifts the obligation on a Saturday or Monday for Jan 1, Aug 15 and Nov 1', () => {
    expect(find(parishObservances(2026), 'assumption')).toEqual([['2026-08-15', 'no_obligation', 'saturday']])
    expect(find(parishObservances(2024), 'mary_mother')).toEqual([['2024-01-01', 'no_obligation', 'monday']])
  })
  it('keeps the Immaculate Conception on a Saturday', () => {
    // Dec 8, 2029 is a Saturday
    expect(find(parishObservances(2029), 'immaculate')).toEqual([['2029-12-08', 'obligation']])
  })
  it('moves the Immaculate Conception off a Sunday, without the obligation', () => {
    expect(find(parishObservances(2024), 'immaculate')).toEqual([['2024-12-09', 'no_obligation', 'moved']])
  })
  it('skips a holy day that falls on a Sunday', () => {
    // Nov 1, 2026 is a Sunday
    expect(find(parishObservances(2026), 'all_saints')).toEqual([])
  })
  it('keeps Ascension Thursday only where the province does', () => {
    expect(find(parishObservances(2026, { state: 'MA' }), 'ascension')).toEqual([['2026-05-14', 'obligation']])
    expect(find(parishObservances(2026, { state: 'ca' }), 'ascension')).toEqual([])
  })
})

describe('other days', () => {
  it('places the moveable days from Easter', () => {
    const y = parishObservances(2026)
    expect(find(y, 'ash_wednesday')).toEqual([['2026-02-18', 'observance']])
    expect(find(y, 'good_friday')).toEqual([['2026-04-03', 'observance']])
    expect(find(y, 'advent')).toEqual([['2026-11-29', 'season']])
    const fridays = find(y, 'lent_friday').map(([d]) => d)
    expect(fridays[0]).toBe('2026-02-20')
    expect(fridays.at(-1)).toBe('2026-03-27') // the Friday before Palm Sunday
  })
})

describe('upcomingObservances', () => {
  it('shows a holy day during the week before it', () => {
    const ids = (d) => upcomingObservances(new Date(d)).map(o => o.id)
    expect(ids('2026-11-30T12:00')).toContain('immaculate')
    expect(ids('2026-11-29T12:00')).not.toContain('immaculate')
    expect(ids('2026-12-09T12:00')).not.toContain('immaculate')
  })
  it('asks for the Christmas schedule from Nov 30', () => {
    expect(upcomingObservances(new Date('2026-11-30T12:00')).map(o => o.id)).toContain('christmas_schedule')
    expect(upcomingObservances(new Date('2026-11-29T12:00')).map(o => o.id)).not.toContain('christmas_schedule')
  })
  it('crosses into the next year', () => {
    expect(upcomingObservances(new Date('2026-12-28T12:00')).map(o => ymd(o.date))).toContain('2027-01-01')
  })
})
