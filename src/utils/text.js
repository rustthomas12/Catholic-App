/**
 * Truncates text to a maximum length, appending "..." if needed.
 * @param {string} text
 * @param {number} [maxLength=500]
 * @returns {string}
 */
export function truncate(text, maxLength = 500) {
  if (!text || text.length <= maxLength) return text
  return text.slice(0, maxLength).trimEnd() + '...'
}

/**
 * Returns initials from a full name (e.g. "Thomas Rust" → "TR").
 * @param {string} fullName
 * @returns {string}
 */
export function getInitials(fullName) {
  if (!fullName) return '?'
  const parts = fullName.trim().split(/\s+/)
  if (parts.length === 1) return parts[0][0].toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

/**
 * Formats a distance in meters to a human-readable miles string.
 * @param {number} meters
 * @returns {string}
 */
export function formatDistance(meters) {
  const miles = meters / 1609.344
  return `${miles.toFixed(1)} miles`
}


// Titles people put before their name ("Fr. Michael Smith")
const TITLES = new Set(['fr', 'father', 'sr', 'sister', 'br', 'brother', 'deacon', 'dcn', 'msgr', 'monsignor',
  'rev', 'reverend', 'bishop', 'bp', 'mother', 'dr', 'mr', 'mrs', 'ms', 'padre', 'hna', 'hno'])

/**
 * The name to greet someone by: "Fr. Michael Smith" -> "Fr. Michael",
 * "Maria Garcia" -> "Maria". Returns '' when there is no name.
 */
export function greetingName(fullName) {
  const words = String(fullName || '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return ''
  const isTitle = (w) => TITLES.has(w.toLowerCase().replace(/\.$/, ''))
  if (isTitle(words[0]) && words.length > 1) return `${words[0]} ${words[1]}`
  return words[0]
}
