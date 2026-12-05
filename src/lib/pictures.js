// Profile pictures a parish or group can pick (public/pictures; where each one
// comes from: docs/picture-sources.md). The full web address is saved, so a
// picture also shows in app versions that don't carry the file.
const BASE = 'https://app.getinfold.app/pictures'

export const PICTURES = {
  parish: [
    ['gothic-nave', 'Gothic nave'],
    ['vaulted-ceiling', 'Vaulted ceiling'],
    ['stained-glass-chapel', 'Stained-glass chapel'],
    ['golden-sanctuary', 'Golden sanctuary'],
    ['great-dome', 'Great dome'],
    ['painted-dome', 'Painted dome'],
    ['rose-window', 'Rose window'],
    ['red-rose-window', 'Red rose window'],
    ['our-lady-window', 'Our Lady in stone'],
    ['cathedral-front', 'Cathedral front'],
    ['brick-towers', 'Brick towers'],
    ['romanesque-stone', 'Romanesque stone'],
    ['stone-church-snow', 'Stone church in snow'],
    ['country-church', 'Country church'],
    ['mountain-church', 'Mountain church'],
    ['woodland-shrine', 'Woodland shrine'],
  ],
  group: [
    ['rosary', 'Rosary'],
    ['praying-hands', 'Praying hands'],
    ['candles', 'Candles'],
    ['bible', 'Open Bible'],
    ['chalice', 'Chalice'],
    ['sheet-music', 'Sheet music'],
    ['guitar', 'Guitar'],
    ['books', 'Books'],
    ['coffee', 'Coffee'],
    ['bread', 'Bread'],
    ['campfire', 'Campfire'],
    ['mountain', 'Mountain'],
    ['couple', 'Holding hands'],
    ['roses', 'Roses'],
    ['wheat', 'Wheat'],
    ['lighthouse', 'Lighthouse'],
  ],
}

export const pictureUrl = (kind, id) => `${BASE}/${kind}/${id}.webp`
