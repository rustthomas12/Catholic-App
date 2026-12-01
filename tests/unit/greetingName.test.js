import { describe, it, expect } from 'vitest'
import { greetingName } from '../../src/utils/text'

describe('greetingName', () => {
  it('uses the first name', () => {
    expect(greetingName('Maria Garcia')).toBe('Maria')
    expect(greetingName('  Beta ')).toBe('Beta')
  })
  it('keeps a title with the name after it', () => {
    expect(greetingName('Fr. Michael Smith')).toBe('Fr. Michael')
    expect(greetingName('Sr. Mary Agnes')).toBe('Sr. Mary')
    expect(greetingName('Deacon John Doe')).toBe('Deacon John')
    expect(greetingName('Msgr Paul')).toBe('Msgr Paul')
  })
  it('handles edge cases', () => {
    expect(greetingName('Fr.')).toBe('Fr.')
    expect(greetingName('')).toBe('')
    expect(greetingName(null)).toBe('')
    expect(greetingName('Frank Jones')).toBe('Frank')
  })
})
