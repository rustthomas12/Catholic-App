// Ready-made pictures a parish, group or organization can pick: simple drawings
// made for inFold (public/pictures). The full web address is saved, so a
// picture also shows in app versions that don't carry the file.
const BASE = 'https://app.getinfold.app/pictures'

export const PICTURES = {
  parish: [
    ['chapel', 'White chapel'],
    ['cathedral', 'Cathedral'],
    ['basilica', 'Basilica'],
    ['mission', 'Mission church'],
    ['country', 'Country church'],
    ['bell-tower', 'Bell tower'],
    ['church-front', 'Church front'],
    ['stone-church', 'Stone church'],
    ['spire', 'Tall spire'],
    ['baroque', 'Baroque church'],
    ['woodland', 'Church in the woods'],
    ['sunrise', 'Church at sunrise'],
    ['night-chapel', 'Chapel at night'],
    ['modern', 'Modern church'],
    ['rose-window', 'Rose window'],
    ['radiant-cross', 'Radiant cross'],
  ],
  // Groups and organizations
  group: [
    ['rosary', 'Rosary'],
    ['dove', 'Dove'],
    ['candle', 'Candle'],
    ['bible', 'Bible'],
    ['chalice', 'Chalice'],
    ['music', 'Music'],
    ['books', 'Books'],
    ['coffee', 'Coffee'],
    ['fire', 'Campfire'],
    ['mountain', 'Mountain'],
    ['heart', 'Heart'],
    ['wheat', 'Wheat'],
    ['fish', 'Fish'],
    ['lighthouse', 'Lighthouse'],
    ['community', 'Community'],
    ['star', 'Star'],
  ],
}

export const pictureUrl = (kind, id) => `${BASE}/${kind}/${id}.svg`
