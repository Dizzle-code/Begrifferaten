import type { AnswerDef, PromptDef, Tier } from './types'
import { distance, normalize, stem, tolerance } from './normalize'

export type MatchKind =
  /** Exactly one of the curated answers. */
  | 'exact'
  /** The generic umbrella term itself ("Brot" for "Nenne ein Brot"). */
  | 'generic'
  /** Not curated, but a compound ending in a known answer / the umbrella term
   *  ("Kürbiskernbrot"). Accepted unless the room objects. */
  | 'compound'
  /** Nothing known – the room decides. */
  | 'unknown'
  /** Empty or nonsense. */
  | 'invalid'

export interface MatchResult {
  kind: MatchKind
  /** Grouping key (players with the same key share points). */
  key: string
  label?: string
  tier: Tier | 0
  cool: boolean
  /** Matched an entry of the extended (non-curated) dictionary. */
  auto?: boolean
  /** Typed in English, counted as the German answer ("cheese" -> Käse). */
  translated?: boolean
}

interface Indexed {
  def: AnswerDef
  key: string
  stem: string
}

const cache = new WeakMap<PromptDef, Indexed[]>()
const byKey = new WeakMap<PromptDef, Map<string, Indexed>>()

function lookup(p: PromptDef, key: string): Indexed | undefined {
  let m = byKey.get(p)
  if (!m) {
    m = new Map()
    for (const e of index(p)) if (!m.has(e.key)) m.set(e.key, e)
    byKey.set(p, m)
  }
  return m.get(key)
}

function index(p: PromptDef): Indexed[] {
  let idx = cache.get(p)
  if (!idx) {
    idx = []
    for (const def of p.answers) {
      for (const k of def.keys) idx.push({ def, key: k, stem: stem(k) })
    }
    // Longer keys first so compound detection prefers the most specific head.
    idx.sort((a, b) => b.key.length - a.key.length)
    cache.set(p, idx)
  }
  return idx
}

const result = (kind: MatchKind, def: AnswerDef, extra: Partial<MatchResult> = {}): MatchResult => ({
  kind,
  key: def.keys[0],
  label: def.label,
  tier: def.tier,
  cool: def.cool,
  ...(def.auto ? { auto: true } : {}),
  ...extra
})

/** Does the text look like an actual word (not "asdf", not "…")? */
export function plausible(raw: string): boolean {
  const t = raw.trim()
  if (t.length < 2 || t.length > 40) return false
  const n = normalize(t)
  if (n.length < 2) return false
  if (/(.)\1\1\1/.test(n)) return false // "aaaa"
  if (!/[aeiouy]/.test(n)) return false // needs a vowel
  return true
}

export function matchAnswer(prompt: PromptDef, raw: string): MatchResult {
  const n = normalize(raw)
  const idx = index(prompt)
  // 1) exact key (curated answers win, even short ones like "BH" or "LKW")
  const hit = n ? lookup(prompt, n) : undefined
  if (hit) return result('exact', hit.def)
  if (!plausible(raw)) return { kind: 'invalid', key: n || '-', tier: 0, cool: false }

  // 2) the umbrella term
  const heads = prompt.heads
  if (heads.includes(n) || heads.some((h) => stem(h) === stem(n))) {
    return { kind: 'generic', key: 'oberbegriff', label: capitalise(raw), tier: 0, cool: false }
  }

  // 3) English word for a known answer: counts as the German one ("cheese" -> Käse) –
  //    before inflections, or "rhine" would be read as a form of the river "Rhin"
  const de = translate(prompt, raw)
  if (de) {
    const k = normalize(de)
    if (heads.includes(k)) {
      return { kind: 'generic', key: 'oberbegriff', label: capitalise(de), tier: 0, cool: false, translated: true }
    }
    const e = lookup(prompt, k)
    if (e) return result('exact', e.def, { translated: true })
  }
  // 3b) inflection (plural etc.)
  const s = stem(n)
  for (const e of idx) if (e.stem === s) return result('exact', e.def)
  // 4) one letter off a lexicon word: a typo ("Schribtisch"), even if it ends like a known word
  if (nearest(prompt, n, 1)) return { kind: 'unknown', key: n, label: capitalise(raw), tier: 0, cool: false }
  // 5) compound of a known answer: "<modifier><answer>" ("Kürbiskern|vollkornbrot")
  if (n.length >= 6) {
    for (const e of idx) {
      if (e.key.length >= 4 && n.length - e.key.length >= 3 && n.endsWith(e.key)) {
        // worth what the known word is worth: gluing on a prefix must not pay off
        const tier = Math.min(4, e.def.tier) as Tier
        return { kind: 'compound', key: n, label: capitalise(raw), tier, cool: false }
      }
    }
  }
  // 6) almost a lexicon word: a typo, never accepted as it is ("Sauestoff" isn't a kind of "Stoff")
  if (nearest(prompt, n)) return { kind: 'unknown', key: n, label: capitalise(raw), tier: 0, cool: false }
  // 7) compound of the umbrella term: "<modifier><umbrella term>"
  if (n.length >= 6) {
    for (const h of heads) {
      if (h.length >= 3 && n.length - h.length >= 3 && n.endsWith(h)) {
        return { kind: 'compound', key: n, label: capitalise(raw), tier: 2, cool: false }
      }
    }
  }
  return { kind: 'unknown', key: n, label: capitalise(raw), tier: 0, cool: false }
}

/**
 * Typos are never corrected silently. If an answer isn't recognised but is spelled
 * almost like a lexicon entry, the player is asked "Meinst du …?" before submitting.
 * Returns the suggested label, or null.
 */
export function suggest(prompt: PromptDef, raw: string): string | null {
  const c = check(prompt, raw)
  return c && (c.kind === 'typo' || c.kind === 'translate') ? c.label : null
}

/** What the submit check found – the player decides, nothing is changed silently. */
export type Check =
  /** English word with a known German counterpart ("cheese" -> "Käse"); counts either way. */
  | { kind: 'translate'; label: string; typed: string }
  /** Almost a lexicon word. */
  | { kind: 'typo'; label: string; typed: string }
  /** Only the umbrella term: valid, but worth little. */
  | { kind: 'generic'; typed: string }
  /** Doesn't look like a word at all. */
  | { kind: 'invalid'; typed: string }
  /** Not in the dictionary and nothing similar: wouldn't count, so it can't be submitted. */
  | { kind: 'unknown'; typed: string }

/** Run on submit: translate? typo? too generic? nonsense? unknown? null = fine as it is. */
export function check(prompt: PromptDef, raw: string): Check | null {
  const typed = raw.trim()
  const m = matchAnswer(prompt, typed)
  if (m.translated && m.label) return { kind: 'translate', label: m.label, typed }
  if (m.kind === 'exact') return null
  if (m.kind === 'invalid') return { kind: 'invalid', typed }
  if (m.kind === 'generic') return { kind: 'generic', typed }
  if (m.kind === 'unknown') {
    const near = nearest(prompt, normalize(typed))
    return near ? { kind: 'typo', label: near.def.label, typed } : { kind: 'unknown', typed }
  }
  return null
}

/** English -> German for this prompt ("apples" -> "Apfel"), or null. */
export function translate(prompt: PromptDef, raw: string): string | null {
  const en = prompt.en
  if (!en) return null
  const n = normalize(raw)
  if (n.length < 3) return null
  const forms = [n]
  if (n.endsWith('ies')) forms.push(n.slice(0, -3) + 'y')
  if (n.endsWith('es')) forms.push(n.slice(0, -2))
  if (n.endsWith('s')) forms.push(n.slice(0, -1))
  for (const f of forms) if (Object.hasOwn(en, f)) return en[f]
  return null
}

/** Closest lexicon entry within the typo tolerance for this word length. */
function nearest(prompt: PromptDef, n: string, max = Infinity): Indexed | undefined {
  const tol = Math.min(max, tolerance(n.length))
  if (tol === 0) return undefined
  let best: Indexed | undefined
  let bestD = tol + 1
  for (const e of index(prompt)) {
    const d = Math.min(distance(n, e.key, tol), distance(stem(n), e.stem, tol))
    if (d < bestD) {
      best = e
      bestD = d
    }
  }
  return best
}

export function capitalise(raw: string): string {
  const t = raw.trim().replace(/\s+/g, ' ')
  return t.charAt(0).toUpperCase() + t.slice(1)
}
