/**
 * Host-authoritative game engine. Pure state transitions on plain JSON so the
 * whole state can be broadcast, persisted, and adopted by a new host.
 */
import type {
  Action,
  CategoryId,
  MissedAnswer,
  Player,
  PromptDef,
  PublicState,
  RevealEntry,
  Settings
} from './types'
import { matchAnswer } from './match'
import { FREE_TIER, scoreRound } from './scoring'
import { PROMPTS, PROMPT_BY_ID } from '../data'

export const MAX_PLAYERS = 12
export const REVEAL_MS = 35_000
export const SCORES_MS = 10_000
export const DEFAULT_SETTINGS: Settings = {
  rounds: 8,
  seconds: 40,
  cats: ['essen', 'tiere', 'natur', 'alltag', 'berufe', 'sport', 'welt', 'kultur', 'wissen'],
  free: false,
  votes: false
}

export interface HostState {
  pub: PublicState
  /** Hidden during the question phase. */
  answers: Record<string, { text: string; left: number }>
}

export interface Profile {
  id: string
  name: string
  color: number
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

export function sanitizeName(name: string): string {
  const n = name.replace(/[\u0000-\u001f<>]/g, '').trim().replace(/\s+/g, ' ').slice(0, 16)
  return n || 'Gast'
}

export function sanitizeSettings(s: Partial<Settings> | undefined): Settings {
  const cats = (s?.cats ?? DEFAULT_SETTINGS.cats).filter((c, i, a) =>
    DEFAULT_SETTINGS.cats.includes(c as CategoryId) && a.indexOf(c) === i
  ) as CategoryId[]
  return {
    rounds: clamp(Math.round(Number(s?.rounds) || DEFAULT_SETTINGS.rounds), 3, 15),
    seconds: clamp(Math.round(Number(s?.seconds) || DEFAULT_SETTINGS.seconds), 15, 120),
    cats: cats.length ? cats : [...DEFAULT_SETTINGS.cats],
    free: s?.free === true,
    votes: s?.votes === true
  }
}

function newPlayer(p: Profile, now: number): Player {
  return {
    id: p.id,
    name: sanitizeName(p.name),
    color: clamp(Math.round(p.color) || 0, 0, 11),
    score: 0,
    connected: true,
    joinedAt: now,
    answered: false,
    ready: false,
    last: 0
  }
}

export function createLobby(code: string, host: Profile, now: number, settings?: Partial<Settings>): HostState {
  return {
    pub: {
      v: 1,
      code,
      hostId: host.id,
      phase: 'lobby',
      round: 0,
      settings: sanitizeSettings(settings),
      players: [newPlayer(host, now)],
      deadline: 0,
      span: 0,
      entries: [],
      missed: [],
      history: [],
      queue: [],
      kicked: [],
      epoch: 1,
      seq: 1
    },
    answers: {}
  }
}

/** Continue a game from the last public snapshot (host migration). */
export function adoptState(pub: PublicState, newHostId: string, now: number): HostState {
  const hs: HostState = { pub: structuredClone(pub), answers: {} }
  const p = hs.pub
  p.hostId = newHostId
  p.epoch = (p.epoch ?? 1) + 1
  for (const pl of p.players) pl.connected = pl.id === newHostId ? true : pl.connected
  if (p.phase === 'question') {
    // answers were hidden from us – replay the question with fresh time
    for (const pl of p.players) pl.answered = false
    p.deadline = now + p.settings.seconds * 1000
    p.span = p.settings.seconds * 1000
  } else if (p.phase === 'reveal') {
    p.deadline = now + REVEAL_MS
  } else if (p.phase === 'scores') {
    p.deadline = now + SCORES_MS
  }
  p.seq++
  return hs
}

/** Entries the room can vote on (only with the setting "Abstimmungen"). */
export const votable = (e: RevealEntry) => !!e.vote

const connected = (p: PublicState) => p.players.filter((x) => x.connected)
const player = (p: PublicState, id: string) => p.players.find((x) => x.id === id)

function shuffle<T>(arr: T[], rnd: () => number): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Choose prompts: spread over categories, avoid recently played ones. */
export function pickQueue(settings: Settings, avoid: string[], rnd: () => number): string[] {
  const pool = PROMPTS.filter((p) => settings.cats.includes(p.cat))
  const fresh = pool.filter((p) => !avoid.includes(p.id))
  const source = fresh.length >= settings.rounds ? fresh : pool
  // round-robin over shuffled categories so one category doesn't dominate
  const byCat = new Map<string, PromptDef[]>()
  for (const p of shuffle(source, rnd)) {
    if (!byCat.has(p.cat)) byCat.set(p.cat, [])
    byCat.get(p.cat)!.push(p)
  }
  const cats = shuffle([...byCat.keys()], rnd)
  const out: string[] = []
  while (out.length < settings.rounds && cats.some((c) => byCat.get(c)!.length)) {
    for (const c of cats) {
      const next = byCat.get(c)!.shift()
      if (next && out.length < settings.rounds) out.push(next.id)
    }
  }
  return out
}

function beginQuestion(hs: HostState, now: number) {
  const p = hs.pub
  p.round++
  const def = PROMPT_BY_ID.get(p.queue[p.round - 1])!
  p.prompt = { id: def.id, cat: def.cat, text: def.text, hint: def.hint, count: def.answers.length }
  p.phase = 'question'
  p.span = p.settings.seconds * 1000
  p.deadline = now + p.span
  p.entries = []
  p.missed = []
  hs.answers = {}
  for (const pl of p.players) {
    pl.answered = false
    pl.ready = false
  }
}

function endQuestion(hs: HostState, now: number) {
  const p = hs.pub
  const def = PROMPT_BY_ID.get(p.prompt!.id)!
  const entries: RevealEntry[] = []
  for (const pl of p.players) {
    const a = hs.answers[pl.id]
    if (!a) {
      if (pl.connected) {
        entries.push({
          playerId: pl.id, text: '', key: '-' + pl.id, tier: 0, cool: false,
          status: 'none', left: 0, votes: {}, sparks: []
        })
      }
      continue
    }
    const m = matchAnswer(def, a.text)
    const free = m.kind === 'unknown' && p.settings.free
    const status =
      m.kind === 'exact' ? (m.auto ? 'auto' : 'valid')
      : m.kind === 'invalid' ? 'invalid'
      : free ? 'free'
      : m.kind
    entries.push({
      playerId: pl.id,
      text: a.text,
      label: m.label,
      key: status === 'invalid' ? '-' + pl.id : m.key,
      tier: free ? FREE_TIER : m.tier,
      cool: m.cool,
      status,
      vote: p.settings.votes && (status === 'auto' || status === 'compound'),
      // free answers wait for the host – unless nobody else is playing
      ...(status === 'free' && connected(p).length <= 1 ? { ok: true } : {}),
      left: a.left,
      votes: {},
      sparks: []
    })
  }
  p.entries = entries
  // Show what else would have counted: rare and cool ones first.
  const given = new Set(entries.map((e) => e.key))
  const rest = def.answers.filter((a) => !a.auto && !given.has(a.keys[0]))
  const pick = (f: (t: (typeof rest)[number]) => boolean, n: number) =>
    shuffle(rest.filter(f), Math.random).slice(0, n)
  const missed: MissedAnswer[] = [
    ...pick((a) => a.tier >= 4, 3),
    ...pick((a) => a.tier === 3, 2),
    ...pick((a) => a.tier <= 2, 1)
  ].map((a) => ({ label: a.label, tier: a.tier, cool: a.cool }))
  p.missed = missed
  p.phase = 'reveal'
  p.span = REVEAL_MS
  p.deadline = now + REVEAL_MS
  for (const pl of p.players) pl.ready = false
}

function endReveal(hs: HostState, now: number) {
  const p = hs.pub
  const scores = scoreRound(p.entries)
  let best: (typeof p.history)[number]['best']
  for (const pl of p.players) pl.last = 0
  for (const s of scores) {
    const pl = player(p, s.playerId)
    if (!pl) continue
    pl.score += s.total
    pl.last = s.total
    const e = p.entries.find((x) => x.playerId === s.playerId)!
    if (s.total > 0 && (!best || s.total > best.pts)) {
      best = { playerId: pl.id, text: e.label ?? e.text, pts: s.total, tier: s.tier }
    }
  }
  p.history.push({ round: p.round, prompt: p.prompt!.text, best })
  p.phase = 'scores'
  p.span = SCORES_MS
  p.deadline = now + SCORES_MS
  for (const pl of p.players) pl.ready = false
}

function endScores(hs: HostState, now: number) {
  const p = hs.pub
  if (p.round >= p.queue.length) {
    p.phase = 'final'
    p.deadline = 0
    p.span = 0
  } else {
    beginQuestion(hs, now)
  }
}

/** Everyone still here is done with the current phase? */
function phaseComplete(hs: HostState): boolean {
  const p = hs.pub
  const here = connected(p)
  if (!here.length) return false
  if (p.phase === 'question') return here.every((x) => x.answered)
  if (p.phase === 'reveal' || p.phase === 'scores') return here.every((x) => x.ready)
  return false
}

function advance(hs: HostState, now: number) {
  switch (hs.pub.phase) {
    case 'question':
      return endQuestion(hs, now)
    case 'reveal':
      return endReveal(hs, now)
    case 'scores':
      return endScores(hs, now)
  }
}

/** Advance on timeouts. Returns true if something changed. */
export function tick(hs: HostState, now: number): boolean {
  const p = hs.pub
  if (p.phase === 'lobby' || p.phase === 'final') return false
  if (now >= p.deadline || phaseComplete(hs)) {
    advance(hs, now)
    p.seq++
    return true
  }
  return false
}

export interface ApplyOptions {
  now: number
  rnd?: () => number
  /** Recently played prompt ids, avoided when starting a game. */
  avoid?: string[]
}

/**
 * Apply an action sent by player `action.id`. The transport layer guarantees
 * that the id belongs to the sender. Returns true if the state changed.
 */
export function apply(hs: HostState, action: Action, opts: ApplyOptions): boolean {
  const p = hs.pub
  const { now } = opts
  const rnd = opts.rnd ?? Math.random
  const isHost = action.id === p.hostId
  const me = player(p, action.id)
  let changed = false

  switch (action.t) {
    case 'hello': {
      if (p.kicked.includes(action.id)) break
      if (me) {
        me.name = sanitizeName(action.name)
        me.color = clamp(Math.round(action.color) || 0, 0, 11)
        me.connected = true
        changed = true
      } else if (p.players.length < MAX_PLAYERS) {
        p.players.push(newPlayer(action, now))
        changed = true
      }
      break
    }
    case 'settings': {
      if (isHost && p.phase === 'lobby') {
        p.settings = sanitizeSettings(action.settings)
        changed = true
      }
      break
    }
    case 'start': {
      if (isHost && (p.phase === 'lobby' || p.phase === 'final')) {
        for (const pl of p.players) {
          pl.score = 0
          pl.last = 0
        }
        p.players = p.players.filter((x) => x.connected)
        p.history = []
        p.round = 0
        p.queue = pickQueue(p.settings, opts.avoid ?? [], rnd)
        beginQuestion(hs, now)
        changed = true
      }
      break
    }
    case 'again': {
      if (isHost && p.phase === 'final') {
        p.phase = 'lobby'
        p.round = 0
        p.history = []
        p.entries = []
        p.missed = []
        p.prompt = undefined
        p.players = p.players.filter((x) => x.connected)
        for (const pl of p.players) {
          pl.score = 0
          pl.last = 0
          pl.ready = false
          pl.answered = false
        }
        changed = true
      }
      break
    }
    case 'answer': {
      if (me && p.phase === 'question' && action.round === p.round && !hs.answers[me.id]) {
        const text = String(action.text).slice(0, 40)
        const left = clamp((p.deadline - now) / p.span, 0, 1)
        hs.answers[me.id] = { text, left }
        me.answered = true
        changed = true
      }
      break
    }
    case 'vote': {
      if (me && p.phase === 'reveal' && action.round === p.round) {
        const e = p.entries.find((x) => x.playerId === action.target)
        if (e && e.playerId !== me.id && votable(e)) {
          e.votes[me.id] = !!action.accept
          changed = true
        }
      }
      break
    }
    case 'confirm': {
      // only the host decides on free answers (their own included: they are the referee)
      if (me && me.id === p.hostId && p.phase === 'reveal' && action.round === p.round) {
        const e = p.entries.find((x) => x.playerId === action.target)
        if (e && e.status === 'free' && e.ok !== !!action.ok) {
          e.ok = !!action.ok
          changed = true
        }
      }
      break
    }
    case 'spark': {
      if (me && p.phase === 'reveal' && action.round === p.round) {
        const e = p.entries.find((x) => x.playerId === action.target)
        if (e && e.playerId !== me.id && e.status !== 'none' && e.status !== 'invalid') {
          const has = e.sparks.includes(me.id)
          if (action.on && !has) e.sparks.push(me.id)
          if (!action.on && has) e.sparks = e.sparks.filter((x) => x !== me.id)
          changed = true
        }
      }
      break
    }
    case 'ready': {
      if (me && action.round === p.round && action.phase === p.phase && !me.ready) {
        me.ready = true
        changed = true
      }
      break
    }
    case 'kick': {
      if (isHost && action.target !== p.hostId) {
        const before = p.players.length
        p.players = p.players.filter((x) => x.id !== action.target)
        delete hs.answers[action.target]
        if (!p.kicked.includes(action.target)) p.kicked.push(action.target)
        changed = p.players.length !== before
      }
      break
    }
    case 'leave': {
      if (me) {
        if (p.phase === 'lobby' || p.phase === 'final') {
          p.players = p.players.filter((x) => x.id !== me.id)
        } else {
          me.connected = false
        }
        changed = true
      }
      break
    }
  }
  if (changed) {
    if (phaseComplete(hs)) advance(hs, now)
    p.seq++
  }
  return changed
}

/** Connection state reported by the transport. */
export function setConnected(hs: HostState, id: string, on: boolean, now: number): boolean {
  const p = hs.pub
  const pl = player(p, id)
  if (!pl || pl.connected === on || id === p.hostId) return false
  if (!on && p.phase === 'lobby') {
    p.players = p.players.filter((x) => x.id !== id)
  } else {
    pl.connected = on
  }
  if (phaseComplete(hs)) advance(hs, now)
  p.seq++
  return true
}

/**
 * Conflict resolution between two hosts' states (after a network split, or when a
 * backgrounded host wakes up): newer epoch wins, then the earlier-joined host.
 */
export function outranks(a: PublicState, b: PublicState): boolean {
  if (a.epoch !== b.epoch) return a.epoch > b.epoch
  const ja = a.players.find((x) => x.id === a.hostId)?.joinedAt ?? Infinity
  const jb = b.players.find((x) => x.id === b.hostId)?.joinedAt ?? Infinity
  return ja !== jb ? ja < jb : a.hostId < b.hostId
}

/** Deterministic successor if the host vanishes: earliest-joined connected player. */
export function nextHost(p: PublicState, gone: Set<string>): string | undefined {
  return [...p.players]
    .filter((x) => x.id !== p.hostId && !gone.has(x.id) && x.connected)
    .sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id))[0]?.id
}
