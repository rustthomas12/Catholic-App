// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { fuzzyIlike, containsIlike, accentTolerant } from '../../src/utils/search'

describe('search patterns used inside PostgREST or() filters', () => {
  it('fuzzyIlike tolerates punctuation between words', () => {
    expect(fuzzyIlike('Saint Joseph')).toBe('%St%J_s_ph%')
    expect(fuzzyIlike('Mary, Mother (of God)')).toBe('%M_ry%M_th_r%_f%G_d%')
  })

  it('containsIlike strips characters that would end or add a condition', () => {
    const p = containsIlike('a,b),is_admin.eq.true')
    expect(p).not.toMatch(/[,()]/)
    expect(p).toBe('%_ b _s__dm_n._q.tr__%')
  })

  it('containsIlike keeps ordinary text', () => {
    expect(containsIlike('  North Brookfield ')).toBe('%N_rth Br__kf__ld%')
    expect(containsIlike('01535')).toBe('%01535%')
  })

  it('containsIlike removes wildcards and quotes', () => {
    expect(containsIlike(`50% "off"*`)).toBe('%50 _ff%')
  })
})

describe('accent tolerance', () => {
  // ilike's "_" matches any single character, accented or not
  const matches = (pattern, text) => new RegExp('^' + pattern.replace(/%/g, '.*').replace(/_/g, '.') + '$', 'i').test(text)
  it('finds accented names from plain typing and vice versa', () => {
    expect(matches(containsIlike('Therese'), 'Thérèse of Lisieux')).toBe(true)
    expect(matches(containsIlike('Thérèse'), 'Therese Neumann')).toBe(true)
    expect(matches(containsIlike('Maria'), 'María Goretti')).toBe(true)
    expect(matches(fuzzyIlike('Our Lady of Fatima'), 'Our Lady of Fátima Parish')).toBe(true)
  })
  it('keeps consonants exact', () => {
    expect(matches(containsIlike('Thomas'), 'Thomas Aquinas')).toBe(true)
    expect(matches(containsIlike('Thomas'), 'Dominic')).toBe(false)
    expect(accentTolerant('xyz')).toBe('xyz')
  })
})
