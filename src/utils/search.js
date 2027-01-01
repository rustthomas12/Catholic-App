import { stateCode } from './usStates'
/**
 * Build a PostgREST ilike pattern for parish-style names that tolerates
 * punctuation between words: "St Joseph" → "%St%Joseph%" matches
 * "St. Joseph Parish", and a leading "Saint" also finds "St." names.
 * Characters that break PostgREST or() syntax are stripped.
 */
// Vowels (which carry most accents) become ilike's one-character wildcard,
// so "Therese" finds "Thérèse" and "Maria" finds "María" (and typing the
// accent still works). Postgres ilike itself is accent-sensitive.
const ACCENTABLE = /[aeiouAEIOUáéíóúñçàèìòùâêîôûäëïöüÁÉÍÓÚÑÇ]/g
export function accentTolerant(pattern) {
  return pattern.replace(ACCENTABLE, '_')
}

export function fuzzyIlike(input) {
  const words = (input || '')
    .replace(/['.,\-()]/g, ' ')
    .trim()
    .replace(/^saint\b/i, 'St')
    .split(/\s+/)
    .filter(Boolean)
  return words.length ? `%${words.map(accentTolerant).join('%')}%` : '%'
}

/**
 * Plain "contains" pattern for user text inside a PostgREST or() filter.
 * Commas, parentheses, quotes and wildcards would otherwise end the
 * condition early or add new ones — strip them.
 */
export function containsIlike(input) {
  const cleaned = (input || '').replace(/[,()"'%*\:]/g, ' ').replace(/\s+/g, ' ').trim()
  return `%${accentTolerant(cleaned)}%`
}

/**
 * PostgREST `or` filter for the admin's parish finder. Matches the name,
 * city or ZIP, an invite code (6 letters/digits, any case), a state on its
 * own ("MA", "Massachusetts"), or a town in a state: "Worcester, MA",
 * "Worcester MA", "North Attleborough, Massachusetts".
 */
export function parishSearchFilter(term) {
  const t = (term || '').trim()
  if (!t) return null
  const clauses = [`name.ilike.${containsIlike(t)}`, `city.ilike.${containsIlike(t)}`, `zip.ilike.${containsIlike(t)}`]
  if (/^[A-Za-z0-9]{6}$/.test(t)) clauses.push(`join_code.eq.${t.toUpperCase()}`)

  const whole = stateCode(t)
  if (whole) clauses.push(`state.ilike.${whole}`)

  // Town + state: split at a comma, or try the last one or two words as the state
  let town = null, st = null
  if (t.includes(',')) {
    const i = t.lastIndexOf(',')
    town = t.slice(0, i).trim()
    st = stateCode(t.slice(i + 1))
  } else {
    const words = t.split(/\s+/)
    for (const n of [2, 1]) {
      if (words.length > n && stateCode(words.slice(-n).join(' '))) {
        town = words.slice(0, -n).join(' ')
        st = stateCode(words.slice(-n).join(' '))
        break
      }
    }
  }
  if (town && st) clauses.push(`and(city.ilike.${containsIlike(town)},state.ilike.${st})`)
  else if (t.includes(',') && town) clauses.push(`city.ilike.${containsIlike(town)}`)
  return clauses.join(',')
}
