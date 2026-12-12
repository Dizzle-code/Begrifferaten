import { describe, expect, it } from 'vitest'
import { PROMPTS, PROMPT_BY_ID, parseLexikon } from '../src/lib/data'
import { check, matchAnswer, suggest, translate } from '../src/lib/game/match'
import { distance, normalize } from '../src/lib/game/normalize'
import { scoreRound, TIER_POINTS } from '../src/lib/game/scoring'
import { apply, createLobby, adoptState, nextHost, outranks, pickQueue, setConnected, tick } from '../src/lib/game/engine'
import type { RevealEntry } from '../src/lib/game/types'

const brot = PROMPT_BY_ID.get('brot')!

describe('lexikon', () => {
  it('parses all prompts with enough answers', () => {
    expect(PROMPTS.length).toBeGreaterThanOrEqual(30)
    for (const p of PROMPTS) {
      expect(p.answers.length, p.id).toBeGreaterThanOrEqual(25)
      expect(p.heads.length, p.id).toBeGreaterThan(0)
      for (let t = 1; t <= 5; t++) expect(p.answers.some((a) => a.tier === t), `${p.id} tier ${t}`).toBe(true)
    }
  })
  it('has unique ids', () => {
    expect(new Set(PROMPTS.map((p) => p.id)).size).toBe(PROMPTS.length)
  })
  it('rejects malformed entries', () => {
    expect(() => parseLexikon('# x | essen | t | | a\nFoo')).toThrow()
  })
})

describe('normalize & distance', () => {
  it('folds umlauts, articles and punctuation', () => {
    expect(normalize('  Die Brötchen! ')).toBe('broetchen')
    expect(normalize('Weißbrot')).toBe(normalize('Weissbrot'))
    expect(normalize('Crème brûlée')).toBe('cremebrulee')
  })
  it('counts swaps as one edit', () => {
    expect(distance('pumpernickel', 'pumpenrickel')).toBe(1)
    expect(distance('abc', 'xyz', 1)).toBe(2)
  })
})

describe('matching', () => {
  it('umbrella term is generic', () => {
    expect(matchAnswer(brot, 'Brot').kind).toBe('generic')
    expect(matchAnswer(brot, 'Brote').kind).toBe('generic')
  })
  it('specific breads beat the umbrella term', () => {
    const m = matchAnswer(brot, 'Vollkornbrot')
    expect(m.kind).toBe('exact')
    expect(m.tier).toBeGreaterThanOrEqual(1)
    expect(matchAnswer(brot, 'Pumpernickel').tier).toBeGreaterThan(m.tier)
  })
  it('never corrects typos silently, but suggests the lexicon word', () => {
    expect(matchAnswer(brot, 'Pumpernikel').kind).toBe('unknown')
    expect(suggest(brot, 'Pumpernikel')).toBe('Pumpernickel')
    expect(suggest(brot, 'Vollkornbrott')).toBe('Vollkornbrot')
    expect(suggest(brot, 'Pumpernickel')).toBeNull() // already right
    expect(suggest(brot, 'Kuchen')).toBeNull() // nothing similar
    expect(suggest(brot, 'Brott')).toBeNull() // short words: no guessing
    // a typo that happens to end in a known word is still a typo, not a compound
    expect(matchAnswer(brot, 'Vollkornbrott').kind).toBe('unknown')
    expect(matchAnswer(PROMPT_BY_ID.get('element')!, 'Sauestoff').kind).toBe('unknown')
    expect(suggest(PROMPT_BY_ID.get('element')!, 'Sauestoff')).toBe('Sauerstoff')
  })
  it('tolerates plurals and aliases', () => {
    expect(matchAnswer(brot, 'Vinschger').label).toBe('Vinschgauer')
    expect(matchAnswer(brot, 'baguettes').label).toBe('Baguette')
  })
  it('recognises compounds of known words', () => {
    const m = matchAnswer(brot, 'Kürbiskern-Vollkornbrot')
    expect(m.kind).toBe('compound')
    // worth what the known word is worth: gluing on a prefix doesn't pay off
    expect(m.tier).toBe(matchAnswer(brot, 'Vollkornbrot').tier)
    expect(matchAnswer(brot, 'Quinoabrot').kind).toBe('compound')
  })
  it('flags nonsense and unknown words', () => {
    expect(matchAnswer(brot, 'xx').kind).toBe('invalid')
    expect(matchAnswer(brot, 'bcdfg').kind).toBe('invalid')
    expect(matchAnswer(brot, 'Kuchen').kind).toBe('unknown')
  })
})

const entry = (playerId: string, over: Partial<RevealEntry>): RevealEntry => ({
  playerId, text: 'x', key: playerId, tier: 1, cool: false, status: 'valid',
  left: 0, votes: {}, sparks: [], ...over
})

describe('scoring', () => {
  it('rare beats common beats generic', () => {
    const s = scoreRound([
      entry('a', { key: 'oberbegriff', status: 'generic', tier: 0 }),
      entry('b', { key: 'vollkornbrot', tier: 1 }),
      entry('c', { key: 'pumpernickel', tier: 3 })
    ])
    expect(s[0].total).toBeLessThan(s[1].total)
    expect(s[1].total).toBeLessThan(s[2].total)
  })
  it('identical answers share their points', () => {
    const s = scoreRound([entry('a', { key: 'k', tier: 3 }), entry('b', { key: 'k', tier: 3 })])
    expect(s[0].parts[0].pts).toBe(Math.round(TIER_POINTS[3] / 2))
  })
  it('unknown answers never count; compounds count, with "Abstimmungen" unless vetoed', () => {
    const u = entry('a', { status: 'unknown', tier: 0, votes: { b: true, c: true } })
    expect(scoreRound([u])[0].total).toBe(0)
    const c = entry('a', { status: 'compound', tier: 3, votes: { b: false } })
    expect(scoreRound([c])[0].accepted).toBe(true) // no voting: a "no" changes nothing
    c.vote = true
    expect(scoreRound([c])[0].accepted).toBe(false)
  })
  it('free answers only count once the host confirms them', () => {
    const f = entry('a', { status: 'free', tier: 2 })
    expect(scoreRound([f])[0].accepted).toBe(false)
    f.ok = true
    expect(scoreRound([f])[0].total).toBeGreaterThan(0)
    f.ok = false
    expect(scoreRound([f])[0].accepted).toBe(false)
  })
  it('authors cannot vote or spark for themselves', () => {
    const u = entry('a', { status: 'compound', tier: 3, vote: true, votes: { a: true, b: false }, sparks: ['a'] })
    expect(scoreRound([u])[0].total).toBe(0)
    const v = entry('a', { status: 'compound', tier: 3, votes: {}, sparks: ['a'] })
    expect(scoreRound([v])[0].parts.some((x) => x.label.includes('Geistesblitz'))).toBe(false)
  })
  it('speed bonus never outweighs one rarity tier', () => {
    const fast = scoreRound([entry('a', { tier: 1, left: 1 })])[0].total
    const slow = scoreRound([entry('a', { tier: 2, left: 0 })])[0].total
    expect(slow).toBeGreaterThan(fast)
  })
})

describe('engine', () => {
  const host = { id: 'h', name: 'Hanna', color: 1 }
  const bob = { id: 'b', name: 'Bob', color: 2 }

  function game() {
    let now = 1000
    const hs = createLobby('ABCDE', host, now, { rounds: 3, seconds: 30, cats: ['essen'] })
    apply(hs, { t: 'hello', ...bob }, { now: now + 500 })
    return { hs, now }
  }

  it('runs a full round', () => {
    const { hs } = game()
    let now = 2000
    apply(hs, { t: 'start', id: 'h' }, { now, rnd: () => 0.3 })
    expect(hs.pub.phase).toBe('question')
    expect(hs.pub.queue).toHaveLength(3)
    hs.pub.prompt = { ...hs.pub.prompt!, id: 'brot' } // force known prompt
    apply(hs, { t: 'answer', id: 'h', round: 1, text: 'Brot' }, { now: now + 1000 })
    expect(hs.pub.phase).toBe('question')
    apply(hs, { t: 'answer', id: 'b', round: 1, text: 'Pumpernickel' }, { now: now + 5000 })
    expect(hs.pub.phase).toBe('reveal')
    const e = hs.pub.entries
    expect(e.find((x) => x.playerId === 'h')!.status).toBe('generic')
    expect(e.find((x) => x.playerId === 'b')!.label).toBe('Pumpernickel')
    apply(hs, { t: 'ready', id: 'h', round: 1, phase: 'reveal' }, { now: now + 6000 })
    apply(hs, { t: 'ready', id: 'b', round: 1, phase: 'reveal' }, { now: now + 6000 })
    expect(hs.pub.phase).toBe('scores')
    const [h, b] = hs.pub.players
    expect(b.score).toBeGreaterThan(h.score)
    expect(h.score).toBe(3)
    now += 60_000
    tick(hs, now)
    expect(hs.pub.phase).toBe('question')
    expect(hs.pub.round).toBe(2)
  })

  it('ignores answers after the first and from strangers', () => {
    const { hs } = game()
    apply(hs, { t: 'start', id: 'h' }, { now: 2000 })
    expect(apply(hs, { t: 'answer', id: 'x', round: 1, text: 'a' }, { now: 2100 })).toBe(false)
    apply(hs, { t: 'answer', id: 'h', round: 1, text: 'Brot' }, { now: 2100 })
    expect(apply(hs, { t: 'answer', id: 'h', round: 1, text: 'Pumpernickel' }, { now: 2200 })).toBe(false)
  })

  it('only the host may start or change settings', () => {
    const { hs } = game()
    expect(apply(hs, { t: 'start', id: 'b' }, { now: 2000 })).toBe(false)
    expect(apply(hs, { t: 'settings', id: 'b', settings: { rounds: 5, seconds: 20, cats: ['tiere'], free: true, votes: true } }, { now: 2000 })).toBe(false)
  })

  it('"Freie Antworten" is off by default; free answers need the host when on', () => {
    const play = (free: boolean) => {
      const hs = createLobby('ABCDE', host, 1000, { rounds: 3, seconds: 30, cats: ['essen'], free })
      apply(hs, { t: 'hello', ...bob }, { now: 1500 })
      apply(hs, { t: 'start', id: 'h' }, { now: 2000 })
      hs.pub.prompt = { ...hs.pub.prompt!, id: 'brot' }
      apply(hs, { t: 'answer', id: 'h', round: 1, text: 'Quatschwort' }, { now: 3000 })
      apply(hs, { t: 'answer', id: 'b', round: 1, text: 'Pumpernickel' }, { now: 3000 })
      return hs
    }
    expect(createLobby('ABCDE', host, 0).pub.settings.free).toBe(false)
    const off = play(false)
    expect(off.pub.entries.find((x) => x.playerId === 'h')!.status).toBe('unknown')
    expect(scoreRound(off.pub.entries)[0].total).toBe(0)

    const on = play(true)
    const e = on.pub.entries.find((x) => x.playerId === 'h')!
    expect(e.status).toBe('free')
    expect(e.tier).toBe(2)
    expect(e.vote).toBe(false)
    expect(scoreRound(on.pub.entries)[0].accepted).toBe(false) // waits for the host
    // Bob can neither vote on it nor confirm it
    expect(apply(on, { t: 'vote', id: 'b', round: 1, target: 'h', accept: true }, { now: 4000 })).toBe(false)
    expect(apply(on, { t: 'confirm', id: 'b', round: 1, target: 'h', ok: true }, { now: 4000 })).toBe(false)
    expect(scoreRound(on.pub.entries)[0].accepted).toBe(false)
    // the host confirms
    expect(apply(on, { t: 'confirm', id: 'h', round: 1, target: 'h', ok: true }, { now: 4100 })).toBe(true)
    expect(scoreRound(on.pub.entries)[0].accepted).toBe(true)
    // nonsense stays nonsense
    expect(on.pub.entries.find((x) => x.playerId === 'b')!.status).not.toBe('free')
  })

  it('without "Abstimmungen" nobody can veto, with it the room can', () => {
    for (const votes of [false, true]) {
      const hs = createLobby('ABCDE', host, 1000, { rounds: 3, seconds: 30, cats: ['essen'], votes })
      apply(hs, { t: 'hello', ...bob }, { now: 1500 })
      apply(hs, { t: 'start', id: 'h' }, { now: 2000 })
      hs.pub.prompt = { ...hs.pub.prompt!, id: 'brot' }
      apply(hs, { t: 'answer', id: 'h', round: 1, text: 'Quatschbrötchen' }, { now: 3000 })
      apply(hs, { t: 'answer', id: 'b', round: 1, text: 'Pumpernickel' }, { now: 3000 })
      const e = hs.pub.entries.find((x) => x.playerId === 'h')!
      expect(e.status).toBe('compound')
      expect(apply(hs, { t: 'vote', id: 'b', round: 1, target: 'h', accept: false }, { now: 4000 })).toBe(votes)
      expect(scoreRound(hs.pub.entries)[0].accepted).toBe(!votes)
    }
    expect(createLobby('ABCDE', host, 0).pub.settings.votes).toBe(false)
  })

  it('only the host may toggle "Freie Antworten"', () => {
    const { hs } = game()
    expect(apply(hs, { t: 'settings', id: 'h', settings: { ...hs.pub.settings, free: true } }, { now: 2000 })).toBe(true)
    expect(hs.pub.settings.free).toBe(true)
    // anything but true is off
    apply(hs, { t: 'settings', id: 'h', settings: { ...hs.pub.settings, free: 'yes' as unknown as boolean } }, { now: 2100 })
    expect(hs.pub.settings.free).toBe(false)
  })

  it('does not wait for disconnected players', () => {
    const { hs } = game()
    apply(hs, { t: 'start', id: 'h' }, { now: 2000 })
    apply(hs, { t: 'answer', id: 'h', round: 1, text: 'Brot' }, { now: 2100 })
    setConnected(hs, 'b', false, 2200)
    expect(hs.pub.phase).toBe('reveal')
  })

  it('a new host can take over mid-game', () => {
    const { hs } = game()
    apply(hs, { t: 'start', id: 'h' }, { now: 2000 })
    const succ = nextHost(hs.pub, new Set(['h']))
    expect(succ).toBe('b')
    const taken = adoptState(hs.pub, 'b', 9000)
    expect(taken.pub.hostId).toBe('b')
    expect(taken.pub.phase).toBe('question')
    expect(taken.pub.deadline).toBe(9000 + 30_000)
  })

  it('resolves two hosts: newer epoch first, then earlier joiner', () => {
    const { hs } = game()
    const takeover = adoptState(hs.pub, 'b', 5000)
    expect(outranks(takeover.pub, hs.pub)).toBe(true)
    expect(outranks(hs.pub, takeover.pub)).toBe(false)
    const both = adoptState(hs.pub, 'h', 5000)
    expect(outranks(both.pub, takeover.pub)).toBe(true) // same epoch, h joined first
  })

  it('kicked players cannot rejoin', () => {
    const { hs } = game()
    apply(hs, { t: 'kick', id: 'h', target: 'b' }, { now: 3000 })
    expect(hs.pub.players.map((p) => p.id)).toEqual(['h'])
    expect(apply(hs, { t: 'hello', ...bob }, { now: 3100 })).toBe(false)
  })

  it('spreads prompts over categories and avoids recent ones', () => {
    const q = pickQueue({ rounds: 9, seconds: 30, cats: ['essen', 'tiere', 'welt'], free: false, votes: false }, ['brot'], Math.random)
    expect(q).toHaveLength(9)
    expect(q).not.toContain('brot')
    expect(new Set(q).size).toBe(9)
  })
})

describe('extended dictionary', () => {
  const brot = PROMPT_BY_ID.get('brot')!

  it('adds many open-data words on top of the curated lexicon', () => {
    const auto = PROMPTS.reduce((n, p) => n + p.answers.filter((a) => a.auto).length, 0)
    const curated = PROMPTS.reduce((n, p) => n + p.answers.filter((a) => !a.auto).length, 0)
    expect(auto).toBeGreaterThan(curated * 2)
  })

  it('recognises dictionary words, never above "rar"', () => {
    const m = matchAnswer(brot, 'Dreikornbrot')
    expect(m.kind).toBe('exact')
    expect(m.auto).toBe(true)
    expect(m.tier).toBeLessThanOrEqual(4)
    expect(PROMPTS.flatMap((p) => p.answers).filter((a) => a.auto && a.tier > 4)).toEqual([])
  })

  it('curated entries keep priority over generated ones', () => {
    const m = matchAnswer(brot, 'Pumpernickel')
    expect(m.auto).toBeUndefined()
    expect(m.tier).toBe(PROMPT_BY_ID.get('brot')!.answers.find((a) => a.label === 'Pumpernickel')!.tier)
  })

  it('dictionary words count; with "Abstimmungen" unless the room vetoes them', () => {
    const e = (votes: Record<string, boolean>): RevealEntry => ({
      playerId: 'a', text: 'Dreikornbrot', label: 'Dreikornbrot', key: 'dreikornbrot', tier: 4, cool: false,
      status: 'auto', vote: true, left: 0, votes, sparks: []
    })
    expect(scoreRound([e({})])[0].total).toBe(TIER_POINTS[4])
    expect(scoreRound([e({ b: false, c: false, d: true })])[0].total).toBe(0)
  })
})

describe('submit check', () => {
  const p = (id: string) => PROMPT_BY_ID.get(id)!

  it('offers the German word for English answers', () => {
    expect(check(p('kaese'), 'cheese')).toMatchObject({ kind: 'translate', label: 'Käse' })
    expect(check(p('obst'), 'Strawberries')).toMatchObject({ kind: 'translate', label: 'Erdbeere' })
    expect(check(p('saeugetier'), 'elephant')).toMatchObject({ kind: 'translate', label: 'Elefant' })
    expect(translate(p('instrument'), 'violin')).toBe('Geige')
    // English beats a German inflection: "rhine" is the Rhein, not a form of the river "Rhin"
    expect(check(p('fluss'), 'rhine')).toMatchObject({ kind: 'translate', label: 'Rhein' })
  })

  it('suggests a lexicon word for typos', () => {
    expect(check(p('brot'), 'Pumpernikel')).toMatchObject({ kind: 'typo', label: 'Pumpernickel' })
  })

  it('refuses words the dictionary doesn\'t know (they would not count)', () => {
    expect(check(p('brot'), 'Quatschwort')).toMatchObject({ kind: 'unknown' })
    expect(check(p('brot'), 'Kürbiskernbrot')).toBeNull() // compounds of known words are fine
    // one letter off a known word is a typo, even if it ends like another one
    expect(check(p('moebel'), 'Schribtisch')).toMatchObject({ kind: 'typo', label: 'Schreibtisch' })
  })

  it('warns about the bare umbrella term and nonsense', () => {
    expect(check(p('brot'), 'Brot')).toMatchObject({ kind: 'generic' })
    expect(check(p('brot'), 'xqzt')).toMatchObject({ kind: 'invalid' })
  })

  it('stays quiet for good answers', () => {
    expect(check(p('brot'), 'Pumpernickel')).toBeNull()
    expect(check(p('brot'), 'Dreikornbrot')).toBeNull()
    expect(check(p('kaese'), 'Gouda')).toBeNull()
  })
})

describe('bigger dictionary', () => {
  const p = (id: string) => PROMPT_BY_ID.get(id)!

  it('knows brands and newer words', () => {
    expect(matchAnswer(p('getraenk'), 'Fanta')).toMatchObject({ kind: 'exact', label: 'Fanta', tier: 1 })
    expect(matchAnswer(p('suesses'), 'Kinder Bueno')).toMatchObject({ kind: 'exact' })
    expect(matchAnswer(p('fahrzeug'), 'Porsche')).toMatchObject({ kind: 'exact' })
    expect(matchAnswer(p('beruf'), 'Influencerin')).toMatchObject({ kind: 'exact', label: 'Influencer' })
  })

  it('knows small German towns, rarer the smaller they are', () => {
    const big = matchAnswer(p('stadt'), 'Berlin')
    const small = matchAnswer(p('stadt'), 'Herdecke')
    expect(small.kind).toBe('exact')
    expect(small.tier).toBeGreaterThan(big.tier)
  })

  it('counts English answers as the German word, and English-only words as they are', () => {
    const cheese = matchAnswer(p('kaese'), 'Gouda')
    expect(matchAnswer(p('obst'), 'apples')).toMatchObject({ kind: 'exact', label: 'Apfel', translated: true })
    expect(matchAnswer(p('kaese'), 'cheese')).toMatchObject({ kind: 'generic', translated: true })
    expect(cheese.translated).toBeUndefined()
    expect(matchAnswer(p('suesses'), 'brownie')).toMatchObject({ kind: 'exact', label: 'Brownie' })
  })
})
