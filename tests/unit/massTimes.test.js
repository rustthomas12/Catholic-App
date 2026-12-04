import { describe, it, expect } from 'vitest'
import { dayIndexes, parseTimes, nextFromSchedule, describeNext, rowReadable } from '../../src/utils/massTimes'

describe('dayIndexes', () => {
  it('reads single days, plurals and abbreviations', () => {
    expect(dayIndexes('Sunday')).toEqual([0])
    expect(dayIndexes('Saturdays')).toEqual([6])
    expect(dayIndexes('Sat')).toEqual([6])
    expect(dayIndexes('Saturday Vigil')).toEqual([6])
  })
  it('reads weekdays, daily and ranges', () => {
    expect(dayIndexes('Weekdays')).toEqual([1, 2, 3, 4, 5])
    expect(dayIndexes('Monday–Friday')).toEqual([1, 2, 3, 4, 5])
    expect(dayIndexes('Daily')).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(dayIndexes('Tue-Thu')).toEqual([2, 3, 4])
    expect(dayIndexes('Mon, Wed, Fri').sort()).toEqual([1, 3, 5])
  })
  it('skips rows that are not weekdays', () => {
    expect(dayIndexes('Holy Day')).toEqual([])
    expect(dayIndexes('By appointment')).toEqual([])
    expect(dayIndexes('Times')).toEqual([])
  })
})

describe('parseTimes', () => {
  it('reads common ways of writing times', () => {
    expect(parseTimes('7:00 AM, 10:30 AM')).toEqual([420, 630])
    expect(parseTimes('8am & 5:15pm')).toEqual([480, 1035])
    expect(parseTimes('Noon')).toEqual([720])
    expect(parseTimes('12:00 a.m.')).toEqual([0])
    expect(parseTimes('3:00–3:45 PM')).toEqual([900]) // a range starts at 3:00 PM
    expect(parseTimes('9:00 to 10:00 am, 4-5pm')).toEqual([540, 960])
  })
  it('shares one AM or PM across a list', () => {
    expect(parseTimes('7, 9, 11 AM')).toEqual([420, 540, 660])
    expect(parseTimes('7:30, 9:00 and 11:15 a.m.')).toEqual([450, 540, 675])
    expect(parseTimes('8, 10, 12 PM')).toEqual([480, 600, 720])
    expect(parseTimes('11 & 1 PM')).toEqual([660, 780])
    expect(parseTimes('4, 5:30 PM')).toEqual([960, 1050])
    expect(parseTimes('8 AM, 5, 7 PM')).toEqual([480, 1020, 1140])
    expect(parseTimes('Call 508-555-0101, 9 AM')).toEqual([540])
    expect(parseTimes('12/25, 9 AM')).toEqual([540])
  })
  it('ignores text without times', () => {
    expect(parseTimes('Call the parish office')).toEqual([])
    expect(rowReadable('Sunday', 'see bulletin')).toBe(false)
    expect(rowReadable('Sunday', '9:00 AM')).toBe(true)
  })
})

describe('nextFromSchedule', () => {
  const schedule = { 'Saturday Vigil': '4:00 PM', Sunday: '8:00 AM, 10:30 AM', Weekdays: '7:00 AM', 'Holy Day': '7 PM' }
  it('finds a later time today', () => {
    const now = new Date(2026, 11, 6, 9, 0) // Sunday 9:00
    const next = nextFromSchedule(schedule, now)
    expect(next.getDay()).toBe(0)
    expect(next.getHours()).toBe(10)
    expect(describeNext(next, now).when).toBe('today')
  })
  it('rolls to the next day', () => {
    const now = new Date(2026, 11, 6, 12, 0) // Sunday noon
    const next = nextFromSchedule(schedule, now)
    expect(next.getDay()).toBe(1)
    expect(next.getHours()).toBe(7)
    expect(describeNext(next, now).when).toBe('tomorrow')
  })
  it('returns null when nothing is readable', () => {
    expect(nextFromSchedule({ 'Holy Day': '7 PM' })).toBeNull()
    expect(nextFromSchedule(null)).toBeNull()
    expect(nextFromSchedule('Sundays 9am')).toBeNull()
  })
})
