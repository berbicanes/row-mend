export function decode(bytes: Uint8Array, encoding = detectEncoding(bytes)) {
  return { encoding, text: new TextDecoder(encoding).decode(bytes) }
}

export function detectEncoding(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le'
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be'
  // UTF-16 without a mark: every other byte of plain text is zero.
  const start = bytes.subarray(0, 1000)
  const zeros = [0, 0]
  start.forEach((b, i) => b === 0 && zeros[i % 2]!++)
  if (zeros[1]! > start.length * 0.3 && zeros[0]! === 0) return 'utf-16le'
  if (zeros[0]! > start.length * 0.3 && zeros[1]! === 0) return 'utf-16be'
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return 'utf-8'
  } catch {
    // Old Excel exports. Central European and Western files share most bytes, so
    // weigh letters common in one and rare in the other.
    let central = 0
    let western = 0
    for (const b of bytes) {
      if (b < 0x80) continue
      // š ž Š Ž ś ź ć đ č Ć Đ Č ł ą ż ę ě ř ů ő ű
      if (CENTRAL.has(b)) central++
      // à â ã å ç ê ì ñ ò õ ø ù û and capitals
      if (WESTERN.has(b)) western++
    }
    return central > western ? 'windows-1250' : 'windows-1252'
  }
}
const CENTRAL = new Set([
  0x9a, 0x9e, 0x8a, 0x8e, 0x9c, 0x9f, 0xe6, 0xf0, 0xe8, 0xc6, 0xd0, 0xc8, 0xb3, 0xb9, 0xbf, 0xec, 0xf8, 0xf9, 0xf5, 0xfb,
])
const WESTERN = new Set([
  0xe0, 0xe2, 0xe3, 0xe5, 0xe7, 0xea, 0xf1, 0xf2, 0xf4, 0xe9, 0xc0, 0xc7, 0xc9, 0xd1, 0xc5,
])
