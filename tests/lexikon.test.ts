import { expect, it } from 'vitest'
import { PROMPTS } from '../src/lib/data'
import { matchAnswer } from '../src/lib/game/match'

it('every lexicon entry finds itself', () => {
  const bad: string[] = []
  for (const p of PROMPTS) {
    for (const a of p.answers) {
      for (const k of a.keys) {
        const m = matchAnswer(p, k)
        if (m.label !== a.label) bad.push(`${p.id}: ${k} -> ${m.kind} ${m.label ?? ''}`)
      }
    }
  }
  expect(bad).toEqual([])
})
