/** Rarity tiers: 1 = sehr häufig … 5 = exotisch. */
export type Tier = 1 | 2 | 3 | 4 | 5

export interface AnswerDef {
  /** Display form, e.g. "Brötchen". */
  label: string
  /** All accepted spellings (normalised at load time). */
  keys: string[]
  tier: Tier
  /** Curated "Glanzstück": especially creative / cool. */
  cool: boolean
  /** From the extended open-data dictionary, not hand-curated: the room may veto it. */
  auto?: boolean
}

export interface PromptDef {
  id: string
  cat: CategoryId
  /** The task, e.g. "Nenne ein Brot." */
  text: string
  /** Optional nudge shown under the task. */
  hint?: string
  /** Normalised umbrella terms ("brot"): valid but worth almost nothing. */
  heads: string[]
  answers: AnswerDef[]
  /** Normalised English word -> German label, for the "Meinst du …?" translation hint. */
  en?: Record<string, string>
}

export type CategoryId =
  | 'essen'
  | 'tiere'
  | 'natur'
  | 'alltag'
  | 'berufe'
  | 'sport'
  | 'welt'
  | 'kultur'
  | 'wissen'

export type Phase = 'lobby' | 'question' | 'reveal' | 'scores' | 'final'

export interface Settings {
  rounds: number
  seconds: number
  cats: CategoryId[]
  /** "Freie Antworten": words outside the dictionary may be submitted. */
  free: boolean
  /** "Abstimmungen": the room may veto words from the extended dictionary and own compounds. */
  votes: boolean
}

export interface Player {
  id: string
  name: string
  color: number
  score: number
  connected: boolean
  joinedAt: number
  /** Answered in the current question phase. */
  answered: boolean
  /** Pressed "weiter" in reveal / scores. */
  ready: boolean
  /** Points gained in the last finished round. */
  last: number
}

/**
 * valid    – curated answer
 * auto     – found in the extended dictionary
 * generic  – the umbrella term itself
 * compound – unlisted compound of a known word (worth what the known word is worth)
 * free     – not in the lexicon, but the room allows free answers: counts ("geläufig") once the host confirms it
 * unknown  – not in the lexicon (never counts)
 * invalid  – nonsense / empty
 * none     – no answer given
 */
export type EntryStatus = 'valid' | 'auto' | 'generic' | 'compound' | 'free' | 'unknown' | 'invalid' | 'none'

export interface RevealEntry {
  playerId: string
  /** What the player typed. */
  text: string
  /** Matched canonical label (valid answers). */
  label?: string
  /** Grouping key: identical keys share points. */
  key: string
  tier: Tier | 0
  cool: boolean
  status: EntryStatus
  /** Fraction of the answer time that was left (0..1). */
  left: number
  /** The room may veto this entry (setting "Abstimmungen"; auto and compound entries). */
  vote?: boolean
  /** Free answers: the host's decision (undefined = not decided yet, doesn't count). */
  ok?: boolean
  /** playerId -> accept? */
  votes: Record<string, boolean>
  /** playerIds awarding a "Geistesblitz". */
  sparks: string[]
}

export interface ScorePart {
  label: string
  pts: number
}

export interface EntryScore {
  playerId: string
  total: number
  parts: ScorePart[]
  /** Effective tier used for scoring (free answers count as "geläufig"). */
  tier: Tier | 0
  shared: number
  accepted: boolean
}

export interface PromptPublic {
  id: string
  cat: CategoryId
  text: string
  hint?: string
  /** Number of known answers (shown as "N Begriffe im Lexikon"). */
  count: number
}

export interface MissedAnswer {
  label: string
  tier: Tier
  cool: boolean
}

export interface HistoryItem {
  round: number
  prompt: string
  best?: { playerId: string; text: string; pts: number; tier: Tier | 0 }
}

export interface PublicState {
  v: 1
  code: string
  hostId: string
  phase: Phase
  round: number
  settings: Settings
  players: Player[]
  prompt?: PromptPublic
  /** Deadline in host clock ms. */
  deadline: number
  /** Total duration of the current timed phase (ms). */
  span: number
  entries: RevealEntry[]
  missed: MissedAnswer[]
  history: HistoryItem[]
  /** Prompt ids of this game (needed if another player has to take over as host). */
  queue: string[]
  /** Players removed by the host; their hello is ignored. */
  kicked: string[]
  /** Incremented on every host takeover; the higher epoch wins a conflict. */
  epoch: number
  seq: number
}

/** Client → host actions. */
export type Action =
  | { t: 'hello'; id: string; name: string; color: number }
  | { t: 'answer'; id: string; round: number; text: string }
  | { t: 'vote'; id: string; round: number; target: string; accept: boolean }
  | { t: 'spark'; id: string; round: number; target: string; on: boolean }
  | { t: 'confirm'; id: string; round: number; target: string; ok: boolean }
  | { t: 'ready'; id: string; round: number; phase: Phase }
  | { t: 'settings'; id: string; settings: Settings }
  | { t: 'start'; id: string }
  | { t: 'again'; id: string }
  | { t: 'kick'; id: string; target: string }
  | { t: 'leave'; id: string }
