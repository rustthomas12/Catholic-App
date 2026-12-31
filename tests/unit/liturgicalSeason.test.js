import { describe, it, expect } from 'vitest'
import { getLiturgicalSeason } from '../../src/utils/liturgical'

const season = (y, m, d) => getLiturgicalSeason(new Date(y, m - 1, d, 12)).season

describe('getLiturgicalSeason around Christmas', () => {
  it('is Advent from its first Sunday through Christmas Eve', () => {
    expect(season(2026, 11, 29)).toBe('advent') // First Sunday of Advent 2026
    expect(season(2026, 12, 24)).toBe('advent')
  })
  it('is Christmas from Christmas Day through the Baptism of the Lord', () => {
    expect(season(2026, 12, 25)).toBe('christmas')
    expect(season(2026, 12, 31)).toBe('christmas')
    expect(season(2027, 1, 1)).toBe('christmas')
    expect(season(2027, 1, 10)).toBe('christmas') // Baptism of the Lord 2027
  })
  it('is Ordinary Time after the Baptism of the Lord and before Advent', () => {
    expect(season(2027, 1, 11)).toBe('ordinary')
    expect(season(2026, 11, 28)).toBe('ordinary')
  })
})
