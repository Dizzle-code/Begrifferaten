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
}

interface Indexed {
  def: AnswerDef
  key: string
  stem: string
}

const cache = new WeakMap<PromptDef, Indexed[]>()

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
  if (n) for (const e of idx) if (e.key === n) return result('exact', e.def)
  if (!plausible(raw)) return { kind: 'invalid', key: n || '-', tier: 0, cool: false }

  // 2) the umbrella term
  const heads = prompt.heads
  if (heads.includes(n) || heads.some((h) => stem(h) === stem(n))) {
    return { kind: 'generic', key: 'oberbegriff', label: capitalise(raw), tier: 0, cool: false }
  }

  // 3) inflection (plural etc.)
  const s = stem(n)
  for (const e of idx) if (e.stem === s) return result('exact', e.def)
  // 4) almost a lexicon word (typo kept on purpose): never auto-accept, the room votes
  if (nearest(prompt, n)) return { kind: 'unknown', key: n, label: capitalise(raw), tier: 0, cool: false }
  // 5) compound: "<modifier><known answer>" or "<modifier><umbrella term>"
  if (n.length >= 6) {
    for (const e of idx) {
      if (e.key.length >= 4 && n.length - e.key.length >= 3 && n.endsWith(e.key)) {
        const tier = Math.min(5, Math.max(3, e.def.tier + 1)) as Tier
        return { kind: 'compound', key: n, label: capitalise(raw), tier, cool: false }
      }
    }
    for (const h of heads) {
      if (h.length >= 3 && n.length - h.length >= 3 && n.endsWith(h)) {
        return { kind: 'compound', key: n, label: capitalise(raw), tier: 3, cool: false }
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
  if (matchAnswer(prompt, raw).kind !== 'unknown') return null
  return nearest(prompt, normalize(raw))?.def.label ?? null
}

/** Closest lexicon entry within the typo tolerance for this word length. */
function nearest(prompt: PromptDef, n: string): Indexed | undefined {
  const tol = tolerance(n.length)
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
