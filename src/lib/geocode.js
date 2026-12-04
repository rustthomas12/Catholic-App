// Map position for a US address, for "parishes near me".
// A street the map doesn't know (a typo, a new road) used to leave the parish
// with no position at all, so nobody could find it by location. Falls back to
// the ZIP code, then the town: plenty for a search measured in miles.

const URL_BASE = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&'

async function lookup(params) {
  const res = await fetch(URL_BASE + new URLSearchParams(params))
  if (!res.ok) throw new Error(`Map lookup failed (${res.status})`)
  const hit = (await res.json())?.[0]
  const latitude = parseFloat(hit?.lat), longitude = parseFloat(hit?.lon)
  return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null
}

/**
 * Returns { position, failed }: position is { latitude, longitude } or null;
 * failed means the map service couldn't be reached, so "not found" isn't known.
 */
export async function locateAddress({ address, city, state, zip }) {
  const clean = (v) => String(v ?? '').trim()
  const [a, c, s, z] = [address, city, state, zip].map(clean)
  const tries = []
  if (a && (c || z)) tries.push({ q: [a, c, s, z].filter(Boolean).join(', ') })
  if (/^\d{5}/.test(z)) tries.push({ postalcode: z.slice(0, 5) })
  if (c && s) tries.push({ city: c, state: s })
  let failed = false
  for (const params of tries) {
    try {
      const position = await lookup(params)
      if (position) return { position, failed: false }
    } catch { failed = true }
  }
  return { position: null, failed }
}
