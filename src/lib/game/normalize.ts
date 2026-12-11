/**
 * Text normalisation for answer matching.
 * "Die Brötchen!" → "broetchen"
 */
const ARTICLES = /^(der|die|das|den|dem|des|ein|eine|einen|einem|einer|eines|the|a|an)\s+/

export function normalize(input: string): string {
  let s = input.toLowerCase().normalize('NFKC').trim()
  s = s.replace(/\s+/g, ' ')
  s = s.replace(ARTICLES, '')
  s = s
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
  // strip remaining accents (é → e)
  s = s.normalize('NFD').replace(/[̀-ͯ]/g, '')
  // keep only letters and digits
  s = s.replace(/[^a-z0-9]/g, '')
  return s
}

/** Light German stemming: removes common plural / inflection endings. */
export function stem(n: string): string {
  if (n.length <= 4) return n
  for (const suf of ['innen', 'en', 'er', 'es', 'n', 'e', 's']) {
    if (n.endsWith(suf) && n.length - suf.length >= 4) return n.slice(0, -suf.length)
  }
  return n
}

/** Optimal-string-alignment distance (Levenshtein + adjacent swaps). */
export function distance(a: string, b: string, max = 3): number {
  if (a === b) return 0
  if (Math.abs(a.length - b.length) > max) return max + 1
  const rows = a.length + 1
  const cols = b.length + 1
  const d: number[][] = Array.from({ length: rows }, (_, i) => {
    const r = new Array<number>(cols).fill(0)
    r[0] = i
    return r
  })
  for (let j = 0; j < cols; j++) d[0][j] = j
  for (let i = 1; i < rows; i++) {
    let rowMin = d[i][0]
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let v = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, d[i - 2][j - 2] + 1)
      }
      d[i][j] = v
      if (v < rowMin) rowMin = v
    }
    if (rowMin > max) return max + 1
  }
  return d[a.length][b.length]
}

/** Allowed typo distance depending on word length. */
export function tolerance(len: number): number {
  if (len < 5) return 0
  if (len < 9) return 1
  return 2
}
