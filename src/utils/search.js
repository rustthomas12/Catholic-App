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
