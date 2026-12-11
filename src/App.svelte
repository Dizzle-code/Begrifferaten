<script lang="ts">
  import { fade } from 'svelte/transition'
  import Home from './components/Home.svelte'
  import TopBar from './components/TopBar.svelte'
  import Lobby from './components/Lobby.svelte'
  import Question from './components/Question.svelte'
  import Reveal from './components/Reveal.svelte'
  import Scores from './components/Scores.svelte'
  import Final from './components/Final.svelte'
  import { GameSession, type NetMode } from './lib/net/session.svelte'
  import { cleanCode, loadProfile, newCode, saveProfile } from './lib/ui/util'
  import { clock } from './lib/ui/clock.svelte'

  const params = new URLSearchParams(location.search)
  const net: NetMode = params.get('net') === 'local' ? 'local' : 'p2p'

  let profile = $state(loadProfile())
  let session = $state<GameSession | null>(null)
  let busy = $state(false)
  let error = $state<string | null>(null)
  let hashCode = $state(cleanCode(location.hash.slice(1)))
  let searchStart = $state(0)

  async function start(mode: 'host' | 'join' | 'solo', code = '') {
    error = null
    profile.name = profile.name.trim().slice(0, 16)
    saveProfile(profile)
    busy = true
    try {
      const roomCode = mode === 'solo' ? 'SOLO' : mode === 'host' ? newCode() : code
      session = await GameSession.start({
        me: $state.snapshot(profile),
        code: roomCode,
        host: mode !== 'join',
        net: mode === 'solo' ? 'none' : net
      })
      searchStart = Date.now()
      if (mode !== 'solo') history.replaceState(null, '', `${location.pathname}${location.search}#${roomCode}`)
    } catch (e) {
      error = 'Verbindung nicht möglich. Bist du online? Bitte versuche es noch einmal.'
      console.error(e)
    } finally {
      busy = false
    }
  }

  async function leave() {
    const s = session
    session = null
    hashCode = ''
    history.replaceState(null, '', `${location.pathname}${location.search}`)
    await s?.leave()
  }

  // Rejoin automatically after a reload (same tab keeps its player id).
  $effect.pre(() => {
    let room: string | null = null
    try {
      room = sessionStorage.getItem('bg.room')
    } catch {
      /* ignore */
    }
    if (room && room !== 'SOLO' && room === hashCode && profile.name) void start('join', room)
  })

  // Keep the screen awake during a game where supported.
  let lock: { release: () => Promise<void> } | null = null
  $effect(() => {
    const active = !!session
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    if (active && nav.wakeLock && !lock) nav.wakeLock.request('screen').then((l) => (lock = l)).catch(() => {})
    if (!active && lock) {
      void lock.release()
      lock = null
    }
  })

  // Test hook for the automated browser test (local mode only).
  if (net === 'local') {
    void import('./lib/data').then((d) => {
      ;(window as unknown as Record<string, unknown>).__bg = {
        session: () => session,
        answers: (id: string) => d.PROMPT_BY_ID.get(id)?.answers.map((a) => ({ label: a.label, tier: a.tier, auto: !!a.auto })),
        prompt: (id: string) => {
          const p = d.PROMPT_BY_ID.get(id)
          return p && { heads: p.heads, en: p.en ?? {} }
        }
      }
    })
  }

  const phase = $derived(session?.state?.phase ?? null)
  const searchingLong = $derived(!!session && session.status === 'searching' && clock.now - searchStart > 15000)
</script>

{#if !session}
  <Home bind:profile initialCode={hashCode} {busy} {error} onstart={start} />
{:else}
  <main class="screen game">
    <TopBar {session} onleave={leave} />
    {#if session.kicked}
      <div class="search" in:fade>
        <h2>Du wurdest aus dem Raum entfernt</h2>
        <p class="mute">Der Gastgeber hat dich aus dieser Runde genommen.</p>
        <button class="btn" onclick={leave}>Zum Start</button>
      </div>
    {:else if session.status === 'searching' || !session.state}
      <div class="search" in:fade>
        <div class="pulse" aria-hidden="true"><i></i><i></i><i></i></div>
        <h2>Suche Raum <span class="num">{session.code}</span></h2>
        <p class="mute">Dein Gerät sucht die anderen Spieler und baut eine direkte Verbindung auf.</p>
        {#if searchingLong}
          <p class="warn">
            Das dauert ungewöhnlich lange. Stimmt der Code? Der Gastgeber muss das Spiel geöffnet haben.
            In sehr strengen Firmen- oder Mobilnetzen kann ein WLAN helfen.
          </p>
        {/if}
        <button class="btn ghost" onclick={leave}>Abbrechen</button>
      </div>
    {:else}
      {#key phase}
        <div class="phase" in:fade={{ duration: 180 }}>
          {#if phase === 'lobby'}
            <Lobby {session} />
          {:else if phase === 'question'}
            <Question {session} />
          {:else if phase === 'reveal'}
            <Reveal {session} />
          {:else if phase === 'scores'}
            <Scores {session} />
          {:else if phase === 'final'}
            <Final {session} onleave={leave} />
          {/if}
        </div>
      {/key}
    {/if}
  </main>
{/if}

<style>
  .game { gap: 0; }
  .phase { flex: 1; display: flex; flex-direction: column; }
  .search { flex: 1; display: grid; place-content: center; justify-items: center; text-align: center; gap: 14px; max-width: 420px; margin: 0 auto; padding-bottom: 10vh; }
  .warn { color: var(--coral); font-weight: 600; font-size: 15px; }
  .pulse { position: relative; width: 120px; height: 120px; margin-bottom: 8px; }
  .pulse i { position: absolute; inset: 0; border-radius: 50%; border: 3px solid var(--blue); animation: ring 2.4s infinite cubic-bezier(0.2, 0.6, 0.3, 1); opacity: 0; }
  .pulse i:nth-child(2) { animation-delay: 0.8s; }
  .pulse i:nth-child(3) { animation-delay: 1.6s; }
  @keyframes ring { 0% { transform: scale(0.2); opacity: 1; } 100% { transform: scale(1); opacity: 0; } }
</style>
