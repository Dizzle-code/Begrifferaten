<script lang="ts">
  import type { GameSession } from '../lib/net/session.svelte'
  import { clock } from '../lib/ui/clock.svelte'
  import { sound } from '../lib/ui/util'

  let { session, onleave }: { session: GameSession; onleave: () => void } = $props()
  const s = $derived(session.state)
  let soundOn = $state(sound.on)
  let confirmLeave = $state(false)

  const timed = $derived(!!s && (s.phase === 'question' || s.phase === 'reveal' || s.phase === 'scores') && s.span > 0)
  const left = $derived(s && timed ? Math.max(0, s.deadline - (clock.now + (session.hostNow() - Date.now()))) : 0)
  const frac = $derived(s && timed ? Math.min(1, left / s.span) : 0)
  const others = $derived(s ? s.players.filter((p) => p.id !== session.me.id && p.connected).length : 0)
  const netLabel = $derived(
    session.code === 'SOLO'
      ? 'Solo'
      : session.status === 'searching'
        ? 'Suche Raum …'
        : others === 0
          ? 'Warte auf Mitspieler'
          : session.peerCount >= others
            ? `${others} ${others === 1 ? 'Gerät' : 'Geräte'} direkt verbunden`
            : `${session.peerCount} von ${others} verbunden`
  )
  const netOk = $derived(session.code === 'SOLO' || (others > 0 && session.peerCount >= others))
</script>

<header class="bar">
  <div class="row">
    <button class="icon" aria-label="Raum verlassen" onclick={() => (confirmLeave = true)}>
      <svg viewBox="0 0 24 24" width="22" height="22"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /></svg>
    </button>
    <div class="mid">
      {#if session.code !== 'SOLO'}<span class="code num">{session.code}</span>{/if}
      <span class="net" class:ok={netOk}><i></i>{netLabel}</span>
    </div>
    {#if s && s.round > 0 && s.phase !== 'lobby' && s.phase !== 'final'}
      <span class="round num" aria-label="Runde {s.round} von {s.queue.length}">{s.round}<small>/{s.queue.length}</small></span>
    {/if}
    <button class="icon" aria-label={soundOn ? 'Ton aus' : 'Ton an'} aria-pressed={soundOn} onclick={() => (soundOn = sound.toggle())}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke="none" />
        {#if soundOn}<path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />{:else}<path d="M16 9.5l5 5m0-5l-5 5" />{/if}
      </svg>
    </button>
  </div>
  {#if timed}
    <div class="timer" class:hurry={s?.phase === 'question' && left < 5000} aria-hidden="true">
      <div style:transform="scaleX({frac})"></div>
    </div>
  {/if}
</header>

{#if confirmLeave}
  <div class="scrim" role="presentation" onclick={() => (confirmLeave = false)}>
    <div class="dlg" role="dialog" aria-modal="true" aria-labelledby="lv" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={(e) => e.key === 'Escape' && (confirmLeave = false)}>
      <h3 id="lv">Raum verlassen?</h3>
      <p class="mute">
        {session.isHost && others > 0 ? 'Du bist Gastgeber. Ein anderes Gerät übernimmt automatisch.' : 'Du kannst mit dem Code jederzeit zurückkommen.'}
      </p>
      <div class="dlg-act">
        <button class="btn ghost small" onclick={() => (confirmLeave = false)}>Bleiben</button>
        <button class="btn small" onclick={onleave}>Verlassen</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .bar { position: sticky; top: 0; z-index: 5; background: var(--bg); margin: 0 -4px 10px; }
  .row { display: flex; align-items: center; gap: 8px; min-height: 48px; }
  .icon {
    width: 44px; height: 44px; border-radius: 14px; border: 0; background: var(--panel); cursor: pointer;
    display: grid; place-items: center; flex: none;
  }
  .icon:focus-visible { outline: 3px solid var(--gold); }
  .mid { flex: 1; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; row-gap: 2px; }
  .code { font-size: 15px; font-weight: 700; letter-spacing: 0.12em; padding: 6px 10px; border-radius: 10px; background: var(--panel); }
  .net { display: inline-flex; align-items: center; gap: 6px; font-size: 14px; color: var(--mute); }
  .net i { width: 8px; height: 8px; border-radius: 50%; background: var(--gold); box-shadow: 0 0 0 3px color-mix(in srgb, var(--gold) 30%, transparent); }
  .net.ok i { background: var(--ok); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ok) 25%, transparent); }
  .round { font-size: 20px; font-weight: 800; }
  .round small { font-size: 14px; color: var(--mute); font-weight: 600; }
  .timer { height: 6px; border-radius: 6px; background: var(--panel2); overflow: hidden; margin-top: 6px; }
  .timer div { height: 100%; background: var(--blue); transform-origin: left; transition: transform 0.1s linear, background 0.3s; }
  .timer.hurry div { background: var(--coral); }
  .scrim { position: fixed; inset: 0; background: rgb(5 8 30 / 0.45); display: grid; place-items: end center; z-index: 20; padding: 16px; animation: fade 0.2s; }
  .dlg { width: min(420px, 100%); background: var(--bg); border-radius: 22px; padding: 22px; display: grid; gap: 10px; margin-bottom: var(--safe-b); animation: up 0.25s cubic-bezier(0.2, 0.8, 0.2, 1); }
  .dlg-act { display: flex; gap: 10px; justify-content: flex-end; margin-top: 8px; }
  @media (min-width: 700px) { .scrim { place-items: center; } }
  @keyframes fade { from { opacity: 0; } }
  @keyframes up { from { transform: translateY(30px); opacity: 0; } }
</style>
