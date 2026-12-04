import { describe, it, expect } from 'vitest'
import { isEventOver, notOverFilter, toLocalInput } from '../../src/utils/events'

const now = new Date('2026-12-04T18:00:00Z').getTime()
const at = (h) => new Date(now + h * 3600e3).toISOString()

describe('isEventOver', () => {
  it('keeps an event until it ends', () => {
    expect(isEventOver({ start_time: at(-1), end_time: at(1) }, now)).toBe(false)
    expect(isEventOver({ start_time: at(-3), end_time: at(-1) }, now)).toBe(true)
  })
  it('gives an event without an end two hours', () => {
    expect(isEventOver({ start_time: at(-1) }, now)).toBe(false)
    expect(isEventOver({ start_time: at(-2.5), end_time: null }, now)).toBe(true)
  })
  it('asks the database the same thing', () => {
    expect(notOverFilter(now)).toBe('end_time.gte.2026-12-04T18:00:00.000Z,and(end_time.is.null,start_time.gte.2026-12-04T16:00:00.000Z)')
  })
})

it('round-trips through the date field', () => {
  expect(new Date(toLocalInput(at(2))).getTime()).toBe(now + 7200e3)
  expect(toLocalInput(null)).toBe('')
})
