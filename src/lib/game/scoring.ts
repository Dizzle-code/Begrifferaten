import type { EntryScore, RevealEntry, ScorePart, Tier } from './types'

/** Base points per rarity tier. Grows faster than linear: rare words are a real risk. */
export const TIER_POINTS: Record<Tier, number> = { 1: 10, 2: 25, 3: 45, 4: 70, 5: 100 }
export const TIER_NAMES: Record<Tier, string> = {
  1: 'Häufig',
  2: 'Geläufig',
  3: 'Selten',
  4: 'Rar',
  5: 'Exotisch'
}
/** The umbrella term ("Brot") is valid, but barely worth it. */
export const GENERIC_POINTS = 3
/** Free answers (not in the dictionary, allowed by the room's settings) count as "geläufig":
 *  making words up must not pay off. */
export const FREE_TIER: Tier = 2
export const COOL_BONUS = 20
export const SPARK_POINTS = 10
export const SPARK_MAX = 30
export const SPEED_MAX = 10
export const UNIQUE_BONUS = 5

export interface VoteTally {
  yes: number
  no: number
}

export function tally(e: RevealEntry): VoteTally {
  let yes = 0
  let no = 0
  for (const [pid, v] of Object.entries(e.votes)) {
    if (pid === e.playerId) continue
    if (v) yes++
    else no++
  }
  return { yes, no }
}

/** Is this entry accepted? */
export function isAccepted(e: RevealEntry): boolean {
  switch (e.status) {
    case 'generic':
    case 'valid':
      return true
    // Free answer: only once the host has confirmed it
    case 'free':
      return e.ok === true
    // Extended dictionary, unlisted compound: count – with "Abstimmungen" only as long
    // as the majority doesn't object
    case 'auto':
    case 'compound': {
      if (!e.vote) return true
      const { yes, no } = tally(e)
      return no <= yes
    }
    // Unknown words can't be submitted without "Freie Antworten": they never count
    default:
      return false
  }
}

export function effectiveTier(e: RevealEntry): Tier | 0 {
  if (!isAccepted(e) || e.status === 'generic') return 0
  return e.tier
}

/**
 * Score every entry of a round.
 *
 * - base points from rarity tier (the umbrella term only gets GENERIC_POINTS)
 * - identical answers split their base points (the crowd makes a word common)
 * - "Unikat" bonus when nobody else had a valid answer with the same key
 * - small speed bonus (max SPEED_MAX), never more than the rarity difference of one tier
 * - curated "Glanzstück" bonus and peer-awarded "Geistesblitz" sparks
 */
export function scoreRound(entries: RevealEntry[]): EntryScore[] {
  const accepted = entries.filter((e) => isAccepted(e))
  const groups = new Map<string, number>()
  for (const e of accepted) groups.set(e.key, (groups.get(e.key) ?? 0) + 1)
  const answering = entries.filter((e) => e.status !== 'none').length

  return entries.map((e) => {
    const parts: ScorePart[] = []
    const ok = isAccepted(e)
    if (!ok) {
      return { playerId: e.playerId, total: 0, parts, tier: 0, shared: 0, accepted: false }
    }
    const shared = groups.get(e.key) ?? 1
    if (e.status === 'generic') {
      parts.push({ label: 'Oberbegriff', pts: GENERIC_POINTS })
      return { playerId: e.playerId, total: GENERIC_POINTS, parts, tier: 0, shared, accepted: true }
    }
    const tier = effectiveTier(e) as Tier
    const base = TIER_POINTS[tier]
    if (shared > 1) {
      parts.push({ label: `${TIER_NAMES[tier]}, geteilt durch ${shared}`, pts: Math.round(base / shared) })
    } else {
      parts.push({ label: TIER_NAMES[tier], pts: base })
      if (answering >= 2) parts.push({ label: 'Unikat', pts: UNIQUE_BONUS })
    }
    const speed = Math.round(Math.max(0, Math.min(1, e.left)) * SPEED_MAX)
    if (speed > 0) parts.push({ label: 'Tempo', pts: speed })
    if (e.cool) parts.push({ label: 'Glanzstück', pts: COOL_BONUS })
    const sparks = e.sparks.filter((p) => p !== e.playerId).length
    if (sparks > 0) {
      parts.push({
        label: sparks === 1 ? '1 Geistesblitz' : `${sparks} Geistesblitze`,
        pts: Math.min(SPARK_MAX, sparks * SPARK_POINTS)
      })
    }
    const total = parts.reduce((s, p) => s + p.pts, 0)
    return { playerId: e.playerId, total, parts, tier, shared, accepted: true }
  })
}
