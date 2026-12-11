import type { AnswerDef, CategoryId, PromptDef, Tier } from '../game/types'
import { normalize } from '../game/normalize'
import a from './lexikon-a'
import b from './lexikon-b'
import c from './lexikon-c'
import generated from './generated.json'

export interface CategoryInfo {
  id: CategoryId
  name: string
}

export const CATEGORIES: CategoryInfo[] = [
  { id: 'essen', name: 'Essen & Trinken' },
  { id: 'tiere', name: 'Tiere' },
  { id: 'natur', name: 'Natur' },
  { id: 'alltag', name: 'Alltag' },
  { id: 'berufe', name: 'Berufe' },
  { id: 'sport', name: 'Sport' },
  { id: 'welt', name: 'Welt' },
  { id: 'kultur', name: 'Kultur' },
  { id: 'wissen', name: 'Wissen' }
]

export const CATEGORY_NAME = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.name])) as Record<
  CategoryId,
  string
>

export function parseLexikon(src: string): PromptDef[] {
  const out: PromptDef[] = []
  const blocks = src.split(/^#\s*/m).filter((b) => b.trim())
  for (const block of blocks) {
    const nl = block.indexOf('\n')
    const head = block.slice(0, nl < 0 ? undefined : nl)
    const body = nl < 0 ? '' : block.slice(nl + 1)
    const [id, cat, text, hint, heads] = head.split('|').map((s) => s.trim())
    const seen = new Set<string>()
    const answers: AnswerDef[] = []
    for (const raw of body.split(/[;\n]/)) {
      const item = raw.trim()
      if (!item) continue
      const m = item.match(/^(.+?)=([1-5])(!?)$/)
      if (!m) throw new Error(`Lexikon "${id}": unlesbarer Eintrag "${item}"`)
      const names = m[1].split('/').map((s) => s.trim()).filter(Boolean)
      const keys = [...new Set(names.map(normalize))].filter((k) => k && !seen.has(k))
      if (!keys.length) continue // duplicate entry: first one wins
      keys.forEach((k) => seen.add(k))
      answers.push({ label: names[0], keys, tier: Number(m[2]) as Tier, cool: m[3] === '!' })
    }
    out.push({
      id,
      cat: cat as CategoryId,
      text,
      hint: hint || undefined,
      heads: (heads ?? '').split(',').map(normalize).filter(Boolean),
      answers
    })
  }
  return out
}

/** Shape of generated.json (built by scripts/build-lexicon.py from ConceptNet + wordfreq). */
export interface Extension {
  /** [label, tier, extra spellings?] */
  add: [string, number, string[]?][]
  /** curated label -> extra spellings (inflected forms) */
  alias: Record<string, string[]>
  /** extra umbrella terms (sub-categories like "Greifvogel") */
  heads: string[]
  /** English -> German label */
  en: Record<string, string>
}

/**
 * Extend curated prompts with the open-data dictionary. Curated entries always win:
 * a generated word never overrides a curated key, tier or umbrella term.
 */
export function extend(prompts: PromptDef[], ext: Record<string, Extension>): PromptDef[] {
  return prompts.map((p) => {
    const x = ext[p.id]
    if (!x) return p
    const seen = new Set(p.answers.flatMap((a) => a.keys))
    p.heads.forEach((h) => seen.add(h))
    const answers = p.answers.map((a) => {
      const extra = (x.alias[a.label] ?? []).filter((k) => !seen.has(k))
      extra.forEach((k) => seen.add(k))
      return extra.length ? { ...a, keys: [...a.keys, ...extra] } : a
    })
    const heads = [...p.heads, ...x.heads.filter((h) => !seen.has(h))]
    heads.forEach((h) => seen.add(h))
    for (const [label, tier, alias] of x.add) {
      const keys = [...new Set([normalize(label), ...(alias ?? [])])].filter((k) => k && !seen.has(k))
      if (!keys.length) continue
      keys.forEach((k) => seen.add(k))
      answers.push({ label, keys, tier: Math.min(4, Math.max(1, tier)) as Tier, cool: false, auto: true })
    }
    return { ...p, heads, answers, en: x.en }
  })
}

export const CURATED: PromptDef[] = [...parseLexikon(a), ...parseLexikon(b), ...parseLexikon(c)]
export const PROMPTS: PromptDef[] = extend(
  CURATED,
  (generated as unknown as { prompts: Record<string, Extension> }).prompts
)
export const PROMPT_BY_ID = new Map(PROMPTS.map((p) => [p.id, p]))
