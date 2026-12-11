/**
 * Minimal peer-to-peer transport abstraction.
 *
 * - TrysteroTransport: real WebRTC data channels. Signalling (finding each other)
 *   runs over three independent public networks at once (Nostr relays, BitTorrent
 *   trackers, MQTT brokers); once connected, game data flows directly between devices.
 * - LocalTransport: BroadcastChannel between tabs of one browser (dev & tests).
 */
export type Json = null | boolean | number | string | Json[] | { [k: string]: Json }

export type NetStatus = 'connecting' | 'online' | 'offline'

export interface Transport {
  /** Send to one peer (by transport peer id) or to everybody. */
  send(data: Json, to?: string): void
  onMessage(cb: (data: Json, peer: string) => void): void
  onPeerJoin(cb: (peer: string) => void): void
  onPeerLeave(cb: (peer: string) => void): void
  onStatus(cb: (s: NetStatus) => void): void
  close(): Promise<void>
}

type Handlers = {
  msg: ((d: Json, p: string) => void)[]
  join: ((p: string) => void)[]
  leave: ((p: string) => void)[]
  status: ((s: NetStatus) => void)[]
}

abstract class Base implements Transport {
  protected h: Handlers = { msg: [], join: [], leave: [], status: [] }
  abstract send(data: Json, to?: string): void
  abstract close(): Promise<void>
  onMessage(cb: Handlers['msg'][number]) {
    this.h.msg.push(cb)
  }
  onPeerJoin(cb: Handlers['join'][number]) {
    this.h.join.push(cb)
  }
  onPeerLeave(cb: Handlers['leave'][number]) {
    this.h.leave.push(cb)
  }
  onStatus(cb: Handlers['status'][number]) {
    this.h.status.push(cb)
  }
  protected emitMsg(d: Json, p: string) {
    for (const f of this.h.msg) f(d, p)
  }
  protected emitJoin(p: string) {
    for (const f of this.h.join) f(p)
  }
  protected emitLeave(p: string) {
    for (const f of this.h.leave) f(p)
  }
  protected emitStatus(s: NetStatus) {
    for (const f of this.h.status) f(s)
  }
}

import { APP_ID, REDUNDANCY } from './relays.js'
export { APP_ID }

/* ------------------------------------------------------------------ */

interface TrysteroRoom {
  makeAction: (ns: string) => {
    send: (d: Json, o?: { target?: string | null }) => Promise<void>
    onMessage: (h: (d: Json, ctx: { peerId: string }) => void) => () => void
  }
  onPeerJoin: (h: (ctx: { peerId: string }) => void) => () => void
  onPeerLeave: (h: (ctx: { peerId: string }) => void) => () => void
  onError: (h: (e: unknown) => void) => () => void
  leave: () => Promise<void>
}

export class TrysteroTransport extends Base {
  private rooms: { tag: string; room: TrysteroRoom; send: ReturnType<TrysteroRoom['makeAction']>['send'] }[] = []
  private peers = new Set<string>()
  private closed = false

  static async open(code: string): Promise<TrysteroTransport> {
    const t = new TrysteroTransport()
    t.emitStatus('connecting')
    const config = {
      appId: APP_ID,
      // The room code doubles as password: discovery metadata on the public relays is encrypted.
      password: `begriffe:${code}`,
      identity: 'none' as const,
      maxUsers: 16,
      rtcConfig: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'stun:stun.cloudflare.com:3478' },
          { urls: 'stun:global.stun.twilio.com:3478' }
        ]
      },
      turnConfig: readTurnConfig()
    }
    const roomId = `raum-${code}`
    const strategies: [string, number, () => Promise<{ joinRoom: (c: object, r: string) => unknown }>][] = [
      ['n', REDUNDANCY.nostr, () => import('trystero') as never],
      ['t', REDUNDANCY.torrent, () => import('@trystero-p2p/torrent') as never],
      ['q', REDUNDANCY.mqtt, () => import('@trystero-p2p/mqtt') as never]
    ]
    const results = await Promise.allSettled(
      strategies.map(async ([tag, redundancy, load]) => {
        const mod = await load()
        const room = mod.joinRoom({ ...config, relayConfig: { redundancy } }, roomId) as TrysteroRoom
        t.attach(tag, room)
      })
    )
    if (results.every((r) => r.status === 'rejected')) {
      t.emitStatus('offline')
      throw new Error('Kein Verbindungsnetz erreichbar')
    }
    return t
  }

  private attach(tag: string, room: TrysteroRoom) {
    const action = room.makeAction('m')
    this.rooms.push({ tag, room, send: action.send })
    const id = (p: string) => `${tag}:${p}`
    action.onMessage((d, ctx) => this.emitMsg(d, id(ctx.peerId)))
    room.onPeerJoin(({ peerId }) => {
      this.peers.add(id(peerId))
      this.emitStatus('online')
      this.emitJoin(id(peerId))
    })
    room.onPeerLeave(({ peerId }) => {
      this.peers.delete(id(peerId))
      this.emitLeave(id(peerId))
    })
    room.onError((e) => console.warn('[p2p]', tag, e))
  }

  send(data: Json, to?: string) {
    if (this.closed) return
    for (const r of this.rooms) {
      if (to) {
        const [tag, ...rest] = to.split(':')
        if (tag !== r.tag) continue
        r.send(data, { target: rest.join(':') }).catch(() => {})
      } else {
        r.send(data).catch(() => {})
      }
    }
  }

  async close() {
    this.closed = true
    await Promise.allSettled(this.rooms.map((r) => r.room.leave()))
    this.rooms = []
  }
}

/** Optional TURN relay for very strict NATs, configurable in the settings. */
function readTurnConfig(): { urls: string; username?: string; credential?: string }[] | undefined {
  try {
    const raw = localStorage.getItem('bg.turn')
    if (!raw) return undefined
    const t = JSON.parse(raw)
    if (typeof t?.urls === 'string' && t.urls.startsWith('turn')) return [t]
  } catch {
    /* ignore */
  }
  return undefined
}

/* ------------------------------------------------------------------ */

type LocalFrame =
  | { k: 'hi'; from: string; reply?: boolean }
  | { k: 'bye'; from: string }
  | { k: 'beat'; from: string }
  | { k: 'msg'; from: string; to?: string; data: Json }

/** Tabs of the same browser act as peers. Used for development and automated tests. */
export class LocalTransport extends Base {
  private ch: BroadcastChannel
  private self = Math.random().toString(36).slice(2, 10)
  private seen = new Map<string, number>()
  private timer: ReturnType<typeof setInterval>

  constructor(code: string) {
    super()
    this.ch = new BroadcastChannel(`begrifferaten-${code}`)
    this.ch.onmessage = (ev) => this.onFrame(ev.data as LocalFrame)
    this.timer = setInterval(() => {
      this.post({ k: 'beat', from: this.self })
      const now = Date.now()
      for (const [p, t] of this.seen) {
        if (now - t > 5000) {
          this.seen.delete(p)
          this.emitLeave(p)
        }
      }
    }, 1000)
    queueMicrotask(() => {
      this.emitStatus('online')
      this.post({ k: 'hi', from: this.self })
    })
    addEventListener('pagehide', () => this.post({ k: 'bye', from: this.self }))
  }

  private post(f: LocalFrame) {
    try {
      this.ch.postMessage(f)
    } catch {
      /* closed */
    }
  }

  private touch(p: string) {
    const known = this.seen.has(p)
    this.seen.set(p, Date.now())
    if (!known) this.emitJoin(p)
  }

  private onFrame(f: LocalFrame) {
    if (f.from === this.self) return
    switch (f.k) {
      case 'hi':
        if (!f.reply) this.post({ k: 'hi', from: this.self, reply: true })
        this.touch(f.from)
        break
      case 'beat':
        this.touch(f.from)
        break
      case 'bye':
        if (this.seen.delete(f.from)) this.emitLeave(f.from)
        break
      case 'msg':
        if (f.to && f.to !== this.self) return
        this.touch(f.from)
        this.emitMsg(f.data, f.from)
        break
    }
  }

  send(data: Json, to?: string) {
    this.post({ k: 'msg', from: this.self, to, data })
  }

  async close() {
    clearInterval(this.timer)
    this.post({ k: 'bye', from: this.self })
    this.ch.close()
  }
}

/** No network at all (solo practice). */
export class NullTransport extends Base {
  send() {}
  async close() {}
}
