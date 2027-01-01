import { describe, it, expect } from 'vitest'
import { adorationDates, adorationSlots, formatClock, isOvernight, normalizeEnd, validWindow } from '../../src/utils/adoration'

describe('adorationSlots', () => {
  it('splits a window into hourly slots', () => {
    const s = adorationSlots({ start_time: '09:00:00', end_time: '12:00:00', slot_minutes: 60 })
    expect(s.map(x => [x.index, x.start, x.end])).toEqual([[0, '09:00', '10:00'], [1, '10:00', '11:00'], [2, '11:00', '12:00']])
  })
  it('shortens a final partial slot', () => {
    const s = adorationSlots({ start_time: '09:00', end_time: '10:45', slot_minutes: 30 })
    expect(s.at(-1)).toEqual({ index: 3, start: '10:30', end: '10:45' })
    expect(s).toHaveLength(4)
  })
  it('runs until midnight', () => {
    const s = adorationSlots({ start_time: '00:00', end_time: '24:00:00', slot_minutes: 60 })
    expect(s).toHaveLength(24)
    expect(s.at(-1).end).toBe('24:00')
  })
})

describe('overnight windows', () => {
  it('runs past midnight into the next morning', () => {
    const w = { start_time: '22:00:00', end_time: '02:00:00', slot_minutes: 60 }
    expect(isOvernight(w)).toBe(true)
    expect(adorationSlots(w).map(x => [x.start, x.end])).toEqual([['22:00', '23:00'], ['23:00', '24:00'], ['24:00', '01:00'], ['01:00', '02:00']])
    expect(adorationSlots(w).map(x => formatClock(x.start))).toEqual(['10:00 PM', '11:00 PM', '12:00 AM', '1:00 AM'])
  })
  it('keeps same-day windows as before', () => {
    expect(isOvernight({ start_time: '09:00', end_time: '17:00' })).toBe(false)
    expect(isOvernight({ start_time: '00:00', end_time: '24:00' })).toBe(false)
  })
})

describe('formatClock', () => {
  it('formats 12-hour times', () => {
    expect(formatClock('00:00')).toBe('12:00 AM')
    expect(formatClock('09:05:00')).toBe('9:05 AM')
    expect(formatClock('12:00')).toBe('12:00 PM')
    expect(formatClock('13:30')).toBe('1:30 PM')
    expect(formatClock('24:00')).toBe('12:00 AM')
  })
})

describe('window helpers', () => {
  it('treats an end of midnight as the end of the day', () => {
    expect(normalizeEnd('00:00')).toBe('24:00')
    expect(validWindow('21:00', '00:00')).toBe(true)
    expect(validWindow('10:00', '09:00')).toBe(true) // overnight, ends 9 AM next day
    expect(validWindow('10:00', '10:00')).toBe(false)
    expect(validWindow('00:00', '00:00')).toBe(true) // all day
    expect(validWindow('10:00', '')).toBe(false)
  })
})

describe('adorationDates (week by week)', () => {
  it('a weekly schedule offers this week and next', async () => {
    const { adorationDates } = await import('../../src/utils/adoration.js')
    // Saturday Dec 5 2026; Friday schedule → Dec 11 and Dec 18
    expect(adorationDates({ weekday: 5, on_date: null }, '2026-12-05')).toEqual(['2026-12-11', '2026-12-18'])
    // On the day itself, today counts as this week
    expect(adorationDates({ weekday: 6, on_date: null }, '2026-12-05')).toEqual(['2026-12-05', '2026-12-12'])
    // Across a month end
    expect(adorationDates({ weekday: 4, on_date: null }, '2026-12-30')).toEqual(['2026-12-31', '2027-01-07'])
  })
  it('a one-time schedule offers only its date', async () => {
    const { adorationDates } = await import('../../src/utils/adoration.js')
    expect(adorationDates({ weekday: null, on_date: '2026-12-25' }, '2026-12-05')).toEqual(['2026-12-25'])
  })
})

describe('monthly adoration dates', () => {
  it('First Friday: this month and next', () => {
    // Dec 2026: Fridays 4, 11, 18, 25; Jan 2027 first Friday is the 1st
    expect(adorationDates({ weekday: 5, week_of_month: 1 }, '2026-12-01')).toEqual(['2026-12-04', '2027-01-01'])
    expect(adorationDates({ weekday: 5, week_of_month: 1 }, '2026-12-05')).toEqual(['2027-01-01', '2027-02-05'])
  })
  it('Last Sunday of the month', () => {
    expect(adorationDates({ weekday: 0, week_of_month: -1 }, '2026-12-01')).toEqual(['2026-12-27', '2027-01-31'])
  })
  it('Third Tuesday of the month', () => {
    expect(adorationDates({ weekday: 2, week_of_month: 3 }, '2026-12-01')).toEqual(['2026-12-15', '2027-01-19'])
  })
  it('a date of the month, using the last day in shorter months', () => {
    expect(adorationDates({ day_of_month: 15 }, '2026-12-16')).toEqual(['2027-01-15', '2027-02-15'])
    expect(adorationDates({ day_of_month: 31 }, '2027-02-01')).toEqual(['2027-02-28', '2027-03-31'])
  })
  it('keeps weekly schedules as this week and next', () => {
    expect(adorationDates({ weekday: 5 }, '2026-12-01')).toEqual(['2026-12-04', '2026-12-11'])
  })
})
