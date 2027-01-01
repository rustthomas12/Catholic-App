import { describe, it, expect } from 'vitest'
import { parishSearchFilter } from '../../src/utils/search'
import { stateCode } from '../../src/utils/usStates'

describe('stateCode', () => {
  it('reads codes and full names in any case', () => {
    expect(stateCode('ma')).toBe('MA')
    expect(stateCode('Massachusetts')).toBe('MA')
    expect(stateCode('new hampshire')).toBe('NH')
    expect(stateCode('Mass')).toBeNull()
  })
})

describe('parishSearchFilter', () => {
  it('matches an invite code in any case', () => {
    expect(parishSearchFilter('k7mq2x')).toContain('join_code.eq.K7MQ2X')
  })
  it('matches a state on its own', () => {
    expect(parishSearchFilter('MA')).toContain('state.ilike.MA')
    expect(parishSearchFilter('Massachusetts')).toContain('state.ilike.MA')
  })
  it('matches a town in a state, with or without a comma', () => {
    // (names and towns are matched accent-tolerantly: vowels become wildcards)
    const town = (f) => f.match(/and\(city\.ilike\.%([^%]*)%,state\.ilike\.([A-Z]{2})\)/)?.slice(1)
    expect(town(parishSearchFilter('Worcester, MA'))).toEqual(['W_rc_st_r', 'MA'])
    expect(town(parishSearchFilter('Worcester MA'))).toEqual(['W_rc_st_r', 'MA'])
    expect(town(parishSearchFilter('North Attleborough, Massachusetts'))).toEqual(['N_rth _ttl_b_r__gh', 'MA'])
    expect(town(parishSearchFilter('Concord New Hampshire'))).toEqual(['C_nc_rd', 'NH'])
  })
  it('still matches names, and adds no state for ordinary words', () => {
    const f = parishSearchFilter('Sacred Heart')
    expect(f).toMatch(/^name\.ilike\.%S_cr_d H__rt%/)
    expect(f).not.toContain('state.')
    expect(f).not.toContain('join_code')
  })
  it('is empty for an empty search', () => {
    expect(parishSearchFilter('  ')).toBeNull()
  })
})
