/**
 * GameSession glues the transport to the host-authoritative engine.
 *
 * Topology: full mesh. Every device talks to every other device directly.
 * One device (the host, initially the room creator) runs the engine and
 * broadcasts the public state; everyone else sends actions. If the host
 * disappears, the earliest-joined remaining player takes over deterministically
 * from the last snapshot, so a game survives the host closing the app.
 */
import type { Action, PublicState } from '../game/types'
import {
  adoptState,
  apply,
  createLobby,
  nextHost,
  outranks,
  setConnected,
  tick,
  votable,
  type HostState,
  type Profile
} from '../game/engine'
import {
  LocalTransport,
  NullTransport,
  TrysteroTransport,
  type Json,
  type NetStatus,
  type Transport
} from './transport'

export type NetMode = 'p2p' | 'local' | 'none'
export type SessionStatus = 'connecting' | 'searching' | 'ready' | 'closed' | 'error'

type Wire =
  | { k: 'a'; mid: string; from: string; a: Action }
  | { k: 's'; mid: string; from: string; s: PublicState; now: number }
  | { k: 'bye'; mid: string; from: string }

interface Pending {
  a: Action
  until: number
  done: (s: PublicState) => boolean
}

const HOST_GRACE_MS = 5000
const SEARCH_ADOPT_MS = 9000
const HEARTBEAT_MS = 2500
/** A host that is connected but has sent nothing for this long is treated as gone. */
const HOST_SILENT_MS = 9000

const rid = () => Math.random().toString(36).slice(2, 12)

export class GameSession {
  state = $state<PublicState | null>(null)
  status = $state<SessionStatus>('connecting')
  net = $state<NetStatus>('connecting')
  /** Live peer count (for the connection badge). */
  peerCount = $state(0)
  isHost = $state(false)
  /** The host removed us from the room. */
  kicked = $state(false)
  error = $state<string | null>(null)
  /** Locally submitted answer (optimistic UI). */
  myAnswer = $state<{ round: number; text: string; deadline: number } | null>(null)

  readonly me: Profile
  readonly code: string
  private t: Transport
  private hs: HostState | null = null
  private offset = 0
  private offsetSet = false
  private peerToPlayer = new Map<string, string>()
  private seen = new Set<string>()
  private seenOrder: string[] = []
  private pending: Pending[] = []
  private timers: ReturnType<typeof setInterval>[] = []
  private hostGoneSince = 0
  private triedHosts = new Set<string>()
  private startedAt = Date.now()
  private lastBeat = 0
  private lastStateAt = 0

  private constructor(me: Profile, code: string, t: Transport) {
    this.me = me
    this.code = code
    this.t = t
  }

  static async start(opts: {
    me: Profile
    code: string
    host: boolean
    net: NetMode
  }): Promise<GameSession> {
    const t: Transport =
      opts.net === 'none'
        ? new NullTransport()
        : opts.net === 'local'
          ? new LocalTransport(opts.code)
          : await TrysteroTransport.open(opts.code)
    const s = new GameSession(opts.me, opts.code, t)
    if (opts.net === 'none') s.net = 'online'
    s.wire()
    if (opts.host) {
      s.becomeHost(createLobby(opts.code, opts.me, Date.now(), loadSettings()))
    } else {
      s.status = 'searching'
      s.queue({ t: 'hello', ...opts.me })
    }
    s.timers.push(setInterval(() => s.loop(), 200))
    return s
  }

  /* ---------------- public API ---------------- */

  /** Host clock "now", for countdowns. */
  hostNow(): number {
    return Date.now() + this.offset
  }

  /** Send an action as the local player. */
  act(a: DistributiveOmit<Action, 'id'>) {
    const action = { ...a, id: this.me.id } as Action
    if (action.t === 'answer') this.myAnswer = { round: action.round, text: action.text, deadline: this.state?.deadline ?? 0 }
    if (this.hs) {
      this.applyAsHost(action)
    } else {
      this.queue(action)
    }
  }

  async leave() {
    this.act({ t: 'leave' })
    this.broadcast({ k: 'bye', mid: rid(), from: this.me.id })
    for (const t of this.timers) clearInterval(t)
    this.status = 'closed'
    try {
      sessionStorage.removeItem('bg.room')
    } catch {
      /* ignore */
    }
    await new Promise((r) => setTimeout(r, 150))
    await this.t.close()
  }

  /* ---------------- wiring ---------------- */

  private wire() {
    this.t.onStatus((s) => (this.net = s))
    this.t.onPeerJoin((peer) => {
      this.peerCount = this.livePeers().size
      // Introduce ourselves; the host also sends the current state right away.
      this.sendTo(peer, { k: 'a', mid: rid(), from: this.me.id, a: { t: 'hello', ...this.me } })
      if (this.hs) this.sendTo(peer, this.stateFrame())
    })
    this.t.onPeerLeave((peer) => {
      const pid = this.peerToPlayer.get(peer)
      this.peerToPlayer.delete(peer)
      this.peerCount = this.livePeers().size
      if (pid && !this.isLive(pid) && this.hs) {
        if (setConnected(this.hs, pid, false, Date.now())) this.publish()
      }
    })
    this.t.onMessage((data, peer) => this.receive(data as unknown as Wire, peer))
  }

  private receive(w: Wire, peer: string) {
    if (!w || typeof w !== 'object' || typeof w.mid !== 'string' || typeof w.from !== 'string') return
    if (this.seen.has(w.mid)) return
    this.remember(w.mid)
    // Trust on first use: a transport peer speaks for exactly one player.
    const known = this.peerToPlayer.get(peer)
    if (known && known !== w.from) return
    if (!known) {
      this.peerToPlayer.set(peer, w.from)
      this.peerCount = this.livePeers().size
    }

    if (w.k === 'a') {
      if (!w.a || w.a.id !== w.from) return
      if (this.hs) this.applyAsHost(w.a)
    } else if (w.k === 's') {
      this.receiveState(w.s, w.from, w.now)
    } else if (w.k === 'bye') {
      for (const [p, id] of this.peerToPlayer) if (id === w.from) this.peerToPlayer.delete(p)
      this.peerCount = this.livePeers().size
      if (this.hs && setConnected(this.hs, w.from, false, Date.now())) this.publish()
    }
  }

  private receiveState(s: PublicState, from: string, now: number) {
    if (!s || s.v !== 1 || s.code !== this.code || s.hostId !== from || from === this.me.id) return
    const cur = this.state
    if (this.hs) {
      // Two hosts at once: the loser yields and follows the winner.
      if (!outranks(s, this.hs.pub)) {
        this.publish()
        return
      }
      this.hs = null
      this.isHost = false
    } else if (cur) {
      if (from === cur.hostId) {
        if (s.epoch === cur.epoch ? s.seq < cur.seq : s.epoch < cur.epoch) return
      } else if (this.hostAlive(cur) && !outranks(s, cur)) {
        return
      }
    }
    const off = now - Date.now()
    this.offset = this.offsetSet ? this.offset * 0.7 + off * 0.3 : off
    this.offsetSet = true
    this.setState(s)
    this.lastStateAt = Date.now()
    this.hostGoneSince = 0
    this.status = 'ready'
    if (s.kicked?.includes(this.me.id)) {
      this.kicked = true
      this.pending = []
      return
    }
    if (!s.players.some((p) => p.id === this.me.id)) this.queue({ t: 'hello', ...this.me })
  }

  /* ---------------- host side ---------------- */

  private becomeHost(hs: HostState) {
    this.hs = hs
    this.isHost = true
    this.offset = 0
    this.status = 'ready'
    this.pending = []
    // Mark everyone we can't reach as disconnected.
    for (const p of hs.pub.players) {
      if (p.id !== this.me.id && !this.isLive(p.id)) setConnected(hs, p.id, false, Date.now())
    }
    this.publish()
  }

  private applyAsHost(a: Action) {
    if (!this.hs) return
    if (apply(this.hs, a, { now: Date.now(), avoid: loadRecent() })) this.publish()
  }

  private stateFrame(): Wire {
    return { k: 's', mid: rid(), from: this.me.id, s: this.hs!.pub, now: Date.now() }
  }

  private publish() {
    if (!this.hs) return
    this.setState(structuredClone(this.hs.pub))
    this.broadcast(this.stateFrame())
    this.lastBeat = Date.now()
  }

  /* ---------------- shared ---------------- */

  private setState(s: PublicState) {
    this.state = s
    try {
      sessionStorage.setItem(`bg.snap.${this.code}`, JSON.stringify(s))
      sessionStorage.setItem('bg.room', this.code)
    } catch {
      /* quota / private mode */
    }
    if (s.queue.length) rememberRecent(s.queue.slice(0, s.round))
    // drop confirmed pending actions
    this.pending = this.pending.filter((p) => !p.done(s))
  }

  private loop() {
    const now = Date.now()
    if (this.hs) {
      if (tick(this.hs, now)) this.publish()
      else if (now - this.lastBeat > HEARTBEAT_MS) this.publish()
      return
    }
    // client: resend unconfirmed actions
    this.pending = this.pending.filter((p) => p.until > now)
    for (const p of this.pending) this.broadcast({ k: 'a', mid: rid(), from: this.me.id, a: p.a })

    const s = this.state
    if (!s) {
      // Still searching. If we were in this room before (reload) and nobody sends a state,
      // continue from our snapshot: either we were the host the others are waiting for,
      // or nobody else is around.
      if (now - this.startedAt > SEARCH_ADOPT_MS) {
        const snap = loadSnapshot(this.code)
        if (
          snap &&
          snap.players.some((p) => p.id === this.me.id) &&
          (snap.hostId === this.me.id || this.livePeers().size === 0)
        ) {
          this.becomeHost(adoptState(snap, this.me.id, now))
        }
      }
      return
    }
    if (this.kicked) return
    // Host vanished (or went silent)? Wait a moment, then the designated successor takes over.
    if (!this.hostAlive(s)) {
      if (!this.hostGoneSince) this.hostGoneSince = now
      const waited = now - this.hostGoneSince
      if (waited > HOST_GRACE_MS) {
        const gone = new Set<string>([s.hostId, ...this.triedHosts])
        for (const p of s.players) if (p.id !== this.me.id && !this.isLive(p.id)) gone.add(p.id)
        const succ = nextHost({ ...s, players: s.players.map((p) => ({ ...p, connected: true })) }, gone)
        if (succ === this.me.id || !succ) {
          this.becomeHost(adoptState($state.snapshot(s) as PublicState, this.me.id, now))
          this.triedHosts.clear()
        } else if (waited > HOST_GRACE_MS * 2.5) {
          // successor didn't step up either – skip them
          this.triedHosts.add(succ)
          this.hostGoneSince = now - HOST_GRACE_MS
        }
      }
    } else {
      this.hostGoneSince = 0
    }
  }

  private queue(a: Action) {
    const me = this.me.id
    const done = confirmation(a, me)
    this.pending = this.pending.filter((p) => !(p.a.t === a.t && sameTarget(p.a, a)))
    this.pending.push({ a, until: Date.now() + 20_000, done })
    this.broadcast({ k: 'a', mid: rid(), from: me, a })
  }

  private broadcast(w: Wire) {
    this.remember(w.mid)
    this.t.send(w as unknown as Json)
  }

  private sendTo(peer: string, w: Wire) {
    this.t.send(w as unknown as Json, peer)
  }

  private remember(mid: string) {
    this.seen.add(mid)
    this.seenOrder.push(mid)
    if (this.seenOrder.length > 2000) this.seen.delete(this.seenOrder.shift()!)
  }

  private livePeers(): Set<string> {
    return new Set(this.peerToPlayer.values())
  }

  private hostAlive(s: PublicState): boolean {
    return this.isLive(s.hostId) && Date.now() - this.lastStateAt < HOST_SILENT_MS
  }

  private isLive(playerId: string): boolean {
    if (playerId === this.me.id) return true
    for (const id of this.peerToPlayer.values()) if (id === playerId) return true
    return false
  }
}

type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never

function sameTarget(a: Action, b: Action): boolean {
  if ('target' in a && 'target' in b) return a.target === b.target
  return true
}

/** When is an action visibly applied by the host? */
function confirmation(a: Action, me: string): (s: PublicState) => boolean {
  const self = (s: PublicState) => s.players.find((p) => p.id === me)
  switch (a.t) {
    case 'hello':
      return (s) => !!self(s)
    case 'answer':
      return (s) => s.round !== a.round || s.phase !== 'question' || !!self(s)?.answered
    case 'ready':
      return (s) => s.round !== a.round || s.phase !== a.phase || !!self(s)?.ready
    case 'vote':
      return (s) => {
        const e = s.entries.find((x) => x.playerId === a.target)
        return s.round !== a.round || s.phase !== 'reveal' || !e || !votable(e) || e.votes[me] === a.accept
      }
    case 'confirm':
      return (s) => {
        const e = s.entries.find((x) => x.playerId === a.target)
        return s.round !== a.round || s.phase !== 'reveal' || !e || e.ok === a.ok
      }
    case 'spark':
      return (s) => {
        const e = s.entries.find((x) => x.playerId === a.target)
        return s.round !== a.round || s.phase !== 'reveal' || !e || e.sparks.includes(me) === a.on
      }
    case 'leave':
      return () => true
    default:
      return (s) => s.hostId === me
  }
}

/* ---------------- persistence helpers ---------------- */

export function loadSnapshot(code: string): PublicState | null {
  try {
    const raw = sessionStorage.getItem(`bg.snap.${code}`)
    return raw ? (JSON.parse(raw) as PublicState) : null
  } catch {
    return null
  }
}

function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem('bg.settings') ?? 'null') ?? undefined
  } catch {
    return undefined
  }
}

export function saveSettings(s: unknown) {
  try {
    localStorage.setItem('bg.settings', JSON.stringify(s))
  } catch {
    /* ignore */
  }
}

function loadRecent(): string[] {
  try {
    return JSON.parse(localStorage.getItem('bg.recent') ?? '[]')
  } catch {
    return []
  }
}

function rememberRecent(ids: string[]) {
  try {
    const cur = loadRecent()
    const next = [...cur.filter((x) => !ids.includes(x)), ...ids].slice(-24)
    localStorage.setItem('bg.recent', JSON.stringify(next))
  } catch {
    /* ignore */
  }
}
