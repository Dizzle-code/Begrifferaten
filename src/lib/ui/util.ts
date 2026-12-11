import type { Profile } from '../game/engine'
import type { Tier } from '../game/types'

/** Player colours: distinct on white and on the dark ground. */
export const COLORS = [
  '#ff5b3a', '#ffb000', '#2bb673', '#1aa3ff', '#7b5cff', '#ff4fa3',
  '#00b3b3', '#a3c400', '#ff8a00', '#5f6bff', '#d9467a', '#3e8e5a'
]

/** Rarity ramp along the curve: pale → deep ultramarine → gold. */
export const TIER_COLORS: Record<Tier | 0, string> = {
  0: 'var(--t0)',
  1: 'var(--t1)',
  2: 'var(--t2)',
  3: 'var(--t3)',
  4: 'var(--t4)',
  5: 'var(--t5)'
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function newCode(len = 5): string {
  const buf = new Uint32Array(len)
  crypto.getRandomValues(buf)
  return [...buf].map((n) => ALPHABET[n % ALPHABET.length]).join('')
}

export function cleanCode(raw: string): string {
  return raw
    .toUpperCase()
    .split('')
    .filter((c) => ALPHABET.includes(c))
    .join('')
    .slice(0, 5)
}

export function newId(): string {
  const b = new Uint8Array(9)
  crypto.getRandomValues(b)
  return [...b].map((x) => x.toString(36).padStart(2, '0')).join('').slice(0, 14)
}

/** Profile: name/colour persist per device; the player id persists per tab (survives reloads). */
export function loadProfile(): Profile {
  let id = ''
  try {
    id = sessionStorage.getItem('bg.id') ?? ''
    if (!id) {
      id = newId()
      sessionStorage.setItem('bg.id', id)
    }
  } catch {
    id = newId()
  }
  let name = ''
  let color = Math.floor(Math.random() * COLORS.length)
  try {
    const p = JSON.parse(localStorage.getItem('bg.profile') ?? 'null')
    if (p) {
      name = String(p.name ?? '')
      color = Number(p.color) || 0
    }
  } catch {
    /* ignore */
  }
  return { id, name, color }
}

export function saveProfile(p: Profile) {
  try {
    localStorage.setItem('bg.profile', JSON.stringify({ name: p.name, color: p.color }))
  } catch {
    /* ignore */
  }
}

const isNative = () =>
  !!(globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()

/**
 * Link that opens the game with the room code prefilled. Inside the native app
 * the page lives on https://localhost, so the public web address (VITE_PUBLIC_URL)
 * is used instead; without one, only the code is shared.
 */
export function inviteLink(code: string): string | null {
  const configured = import.meta.env.VITE_PUBLIC_URL as string | undefined
  if (isNative() && !configured) return null
  const u = new URL(isNative() ? configured! : location.href)
  u.hash = code
  u.search = new URLSearchParams(location.search).get('net') === 'local' ? '?net=local' : ''
  return u.toString()
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/)
  const s = parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2)
  return s.toUpperCase()
}

export function buzz(pattern: number | number[] = 12) {
  try {
    navigator.vibrate?.(pattern)
  } catch {
    /* unsupported */
  }
}

/* ---------- tiny synth: no audio files needed ---------- */

let ctx: AudioContext | null = null
export const sound = {
  on: (() => {
    try {
      return localStorage.getItem('bg.sound') !== 'off'
    } catch {
      return true
    }
  })(),
  toggle() {
    this.on = !this.on
    try {
      localStorage.setItem('bg.sound', this.on ? 'on' : 'off')
    } catch {
      /* ignore */
    }
    return this.on
  },
  play(kind: 'tick' | 'pop' | 'submit' | 'rare' | 'win') {
    if (!this.on) return
    try {
      ctx ??= new AudioContext()
      if (ctx.state === 'suspended') void ctx.resume()
      const notes: Record<typeof kind, [number, number, number][]> = {
        tick: [[880, 0, 0.05]],
        pop: [[520, 0, 0.08]],
        submit: [[660, 0, 0.07], [990, 0.07, 0.1]],
        rare: [[660, 0, 0.08], [880, 0.08, 0.08], [1320, 0.16, 0.16]],
        win: [[523, 0, 0.15], [659, 0.12, 0.15], [784, 0.24, 0.15], [1047, 0.36, 0.35]]
      }
      const t0 = ctx.currentTime
      for (const [f, at, dur] of notes[kind]) {
        const o = ctx.createOscillator()
        const g = ctx.createGain()
        o.type = 'triangle'
        o.frequency.value = f
        g.gain.setValueAtTime(0.0001, t0 + at)
        g.gain.exponentialRampToValueAtTime(0.12, t0 + at + 0.01)
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur)
        o.connect(g).connect(ctx.destination)
        o.start(t0 + at)
        o.stop(t0 + at + dur + 0.02)
      }
    } catch {
      /* audio unavailable */
    }
  }
}
