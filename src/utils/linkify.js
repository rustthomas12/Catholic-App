// Finds web addresses, emails and phone numbers in what people write.
// Returns [{ text }, { text, href }, …] in order; joined, the text is unchanged.
const TLD = 'com|org|net|edu|gov|app|church|info|io|us|co|me|tv|ly|gle|va|catholic'
const PATTERN = new RegExp([
  String.raw`(?<mail>[\w.+-]+@[\w-]+(?:\.[\w-]+)+)`,
  String.raw`(?<url>https?:\/\/[^\s<>"]+|www\.[^\s<>"]+|(?<![\w@.-])(?:[a-z0-9-]+\.)+(?:${TLD})(?![\w-])(?:\/[^\s<>"]*)?)`,
  // US numbers: (508) 555-0101, 508-555-0101, +1 508.555.0101
  String.raw`(?<phone>(?<![\w-])(?:\+?1[ .-]?)?(?:\(\d{3}\) ?|\d{3}[ .-])\d{3}[ .-]\d{4}(?![\w-]))`,
].join('|'), 'gi')

export function linkParts(text) {
  const s = String(text ?? '')
  const out = []
  let at = 0
  for (const m of s.matchAll(PATTERN)) {
    let found = m[0]
    const { mail, url, phone } = m.groups
    // Punctuation that ends the sentence isn't part of the link
    if (!phone) {
      found = found.replace(/[.,;:!?'"”’*]+$/, '')
      while (/[)\]]$/.test(found) && (found.match(/[([]/g) ?? []).length < (found.match(/[)\]]/g) ?? []).length) {
        found = found.slice(0, -1).replace(/[.,;:!?]+$/, '')
      }
    }
    const href = mail ? `mailto:${found}`
      : phone ? `tel:${found.replace(/[^\d+]/g, '')}`
      : url && /^https?:\/\//i.test(found) ? found : `https://${found}`
    if (m.index > at) out.push({ text: s.slice(at, m.index) })
    out.push({ text: found, href })
    at = m.index + found.length
  }
  if (at < s.length) out.push({ text: s.slice(at) })
  return out
}
