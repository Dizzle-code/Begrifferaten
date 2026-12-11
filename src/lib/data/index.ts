import type { AnswerDef, CategoryId, PromptDef, Tier } from '../game/types'
import { normalize } from '../game/normalize'
import a from './lexikon-a'
import b from './lexikon-b'
import c from './lexikon-c'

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

export const PROMPTS: PromptDef[] = [...parseLexikon(a), ...parseLexikon(b), ...parseLexikon(c)]
export const PROMPT_BY_ID = new Map(PROMPTS.map((p) => [p.id, p]))
