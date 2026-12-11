<script lang="ts">
  import { flip } from 'svelte/animate'
  import { fly } from 'svelte/transition'
  import { Tween } from 'svelte/motion'
  import { cubicOut } from 'svelte/easing'
  import type { GameSession } from '../lib/net/session.svelte'
  import { buzz } from '../lib/ui/util'
  import Avatar from './Avatar.svelte'

  let { session }: { session: GameSession } = $props()
  const s = $derived(session.state!)
  const meId = $derived(session.me.id)
  // Start in the previous order, then glide into the new one.
  let settled = $state(false)
  $effect(() => {
    const t = setTimeout(() => (settled = true), 650)
    return () => clearTimeout(t)
  })
  const ranked = $derived(
    [...s.players].sort((a, b) =>
      settled ? b.score - a.score || a.joinedAt - b.joinedAt : b.score - b.last - (a.score - a.last) || a.joinedAt - b.joinedAt
    )
  )
  const top = $derived(Math.max(1, ...s.players.map((p) => p.score)))
  const best = $derived(s.history.at(-1)?.best)
  const bestName = $derived(best ? s.players.find((p) => p.id === best.playerId)?.name : undefined)
  const me = $derived(s.players.find((p) => p.id === meId))
  const here = $derived(s.players.filter((p) => p.connected))
  const readyCount = $derived(here.filter((p) => p.ready).length)
  const lastRound = $derived(s.round >= s.queue.length)

  const grow = new Tween(0, { duration: 900, easing: cubicOut })
  $effect(() => {
    void grow.set(1)
  })
</script>

<div class="sc">
  {#if best && bestName}
    <section class="best" in:fly={{ y: 16, duration: 400 }}>
      <p>Begriff der Runde</p>
      <h2>{best.text}</h2>
      <p class="by">{bestName} · <span class="num">+{best.pts}</span></p>
    </section>
  {:else}
    <section class="best none"><p>Diesmal hat niemand gepunktet.</p></section>
  {/if}

  <section class="table">
    <h3>Stand nach Runde {s.round}</h3>
    <ol>
      {#each ranked as p, i (p.id)}
        {@const shownScore = Math.round(p.score - p.last + p.last * grow.current)}
        <li animate:flip={{ duration: 600, easing: cubicOut }} class:me={p.id === meId}>
          <span class="rk num">{i + 1}</span>
          <Avatar name={p.name} color={p.color} size={40} dim={!p.connected} mark={p.ready ? 'done' : null} />
          <div class="bar-wrap">
            <span class="nm">{p.name}</span>
            <div class="bar"><div style:width="{(shownScore / top) * 100}%"></div></div>
          </div>
          <span class="score num">{shownScore}</span>
          <span class="delta num" class:z={!p.last}>+{p.last}</span>
        </li>
      {/each}
    </ol>
  </section>

  <div class="go">
    <button class="btn wide big" class:gold={lastRound} disabled={me?.ready} onclick={() => { buzz(); session.act({ t: 'ready', round: s.round, phase: 'scores' }) }}>
      {me?.ready ? `Warte · ${readyCount}/${here.length}` : lastRound ? 'Zum Endergebnis' : `Nächste Aufgabe · ${readyCount}/${here.length}`}
    </button>
  </div>
</div>

<style>
  .sc { display: grid; gap: 18px; flex: 1; align-content: start; grid-template-rows: auto auto 1fr; }
  .best { background: var(--gold); color: var(--gold-ink); border-radius: 24px; padding: 20px; display: grid; gap: 6px; }
  .best p { font-weight: 600; font-size: 15px; }
  .best h2 { font-size: clamp(30px, 8vw, 48px); overflow-wrap: anywhere; }
  .best .by { font-size: 17px; }
  .best.none { background: var(--panel); color: var(--ink); }
  .table h3 { margin-bottom: 12px; }
  ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  li { display: grid; grid-template-columns: 28px auto minmax(0, 1fr) auto 52px; align-items: center; gap: 10px; padding: 8px 12px 8px 8px; border-radius: 16px; background: var(--panel); }
  li.me { box-shadow: inset 0 0 0 2px var(--blue); }
  .rk { font-size: 16px; font-weight: 700; text-align: center; color: var(--mute); }
  .bar-wrap { display: grid; gap: 6px; }
  .nm { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bar { height: 8px; border-radius: 8px; background: var(--panel2); overflow: hidden; }
  .bar div { height: 100%; background: var(--blue); border-radius: 8px; }
  .score { font-size: 20px; font-weight: 800; text-align: right; }
  .delta { font-size: 14px; font-weight: 700; color: var(--ok); text-align: right; }
  .delta.z { color: var(--mute); }
  .go { position: sticky; bottom: 0; align-self: end; padding: 10px 0 calc(4px + var(--safe-b)); background: linear-gradient(to top, var(--bg) 75%, transparent); }
  .big { min-height: 58px; }
  @media (min-width: 900px) {
    .sc { grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); column-gap: 28px; grid-template-rows: auto 1fr; }
    .best { align-self: start; padding: 32px; min-height: 260px; align-content: end; }
    .go { grid-column: 1 / -1; max-width: 520px; width: 100%; justify-self: center; }
  }
</style>
