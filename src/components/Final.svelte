<script lang="ts">
  import { fly, scale } from 'svelte/transition'
  import { backOut } from 'svelte/easing'
  import type { GameSession } from '../lib/net/session.svelte'
  import { TIER_NAMES } from '../lib/game/scoring'
  import type { Tier } from '../lib/game/types'
  import { sound, buzz } from '../lib/ui/util'
  import Avatar from './Avatar.svelte'

  let { session, onleave }: { session: GameSession; onleave: () => void } = $props()
  const s = $derived(session.state!)
  const ranked = $derived([...s.players].sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt))
  const podium = $derived(ranked.slice(0, 3))
  const rest = $derived(ranked.slice(3))
  const winner = $derived(ranked[0])
  const iWon = $derived(winner?.id === session.me.id)
  const highlights = $derived(s.history.filter((h) => h.best))
  const name = (id: string) => s.players.find((p) => p.id === id)?.name ?? 'Weg'

  $effect(() => {
    sound.play('win')
    buzz([30, 60, 30])
  })

  // podium order on screen: 2 – 1 – 3
  const slots = $derived([podium[1], podium[0], podium[2]].map((p, i) => ({ p, place: [2, 1, 3][i] })).filter((x) => x.p))
</script>

<div class="fin">
  <section class="hero">
    <p class="kick">{iWon ? 'Du hast gewonnen' : 'Gewonnen hat'}</p>
    <h1 in:scale={{ start: 0.7, duration: 600, easing: backOut }}>{winner?.name}</h1>
    <div class="podium">
      {#each slots as { p, place }, i (p.id)}
        <div class="slot p{place}" in:fly={{ y: 60, duration: 600, delay: 300 + i * 150, easing: backOut }}>
          <Avatar name={p.name} color={p.color} size={place === 1 ? 64 : 48} />
          <span class="pn">{p.name}</span>
          <div class="block"><span class="num">{p.score}</span><small>{place}.</small></div>
        </div>
      {/each}
    </div>
  </section>

  {#if rest.length}
    <ol class="rest" start="4">
      {#each rest as p, i}
        <li><span class="num rk">{i + 4}</span><Avatar name={p.name} color={p.color} size={32} /><span class="nm">{p.name}</span><span class="num">{p.score}</span></li>
      {/each}
    </ol>
  {/if}

  {#if highlights.length}
    <section class="hl">
      <h3>Die besten Begriffe</h3>
      <ul>
        {#each highlights as h}
          <li>
            <span class="mute q">{h.prompt}</span>
            <span class="w"><b>{h.best!.text}</b> <span class="mute">· {name(h.best!.playerId)}{h.best!.tier ? ` · ${TIER_NAMES[h.best!.tier as Tier]}` : ''}</span></span>
            <span class="num pts">+{h.best!.pts}</span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <div class="go">
    {#if session.isHost}
      <button class="btn gold big" onclick={() => session.act({ t: 'start' })}>Revanche</button>
      <button class="btn ghost big" onclick={() => session.act({ t: 'again' })}>Regeln ändern</button>
    {:else}
      <p class="mute wait">Der Gastgeber kann eine Revanche starten.</p>
    {/if}
    <button class="btn ghost big" onclick={onleave}>Verlassen</button>
  </div>
</div>

<style>
  .fin { display: grid; gap: 20px; align-content: start; flex: 1; }
  .hero { background: var(--field); color: #fff; border-radius: 28px; padding: 22px 18px 0; display: grid; gap: 6px; overflow: hidden; text-align: center; }
  .kick { font-weight: 600; opacity: 0.85; }
  .hero h1 { font-size: clamp(36px, 11vw, 64px); overflow-wrap: anywhere; }
  .podium { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: end; gap: 8px; margin-top: 18px; }
  .slot { display: grid; justify-items: center; gap: 6px; }
  .pn { font-weight: 600; font-size: 15px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .block { width: 100%; border-radius: 14px 14px 0 0; display: grid; place-content: center; gap: 2px; padding: 10px 0; background: rgb(255 255 255 / 0.16); }
  .block .num { font-size: 22px; font-weight: 800; }
  .block small { font: 700 14px/1 var(--display); opacity: 0.8; }
  .p1 .block { height: 130px; background: var(--gold); color: var(--gold-ink); }
  .p1 .block .num { font-size: 30px; }
  .p2 .block { height: 96px; }
  .p3 .block { height: 72px; }
  .rest { list-style: none; padding: 0; margin: 0; display: grid; gap: 6px; }
  .rest li { display: grid; grid-template-columns: 24px auto minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 6px 12px 6px 6px; border-radius: 14px; background: var(--panel); }
  .rk { color: var(--mute); text-align: center; font-weight: 700; }
  .nm { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .hl h3 { margin-bottom: 10px; }
  .hl ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0; }
  .hl li { display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--line); }
  .hl .q { grid-column: 1 / -1; font-size: 14px; }
  .hl .w { overflow-wrap: anywhere; }
  .hl b { font-family: var(--display); font-size: 17px; }
  .hl .pts { font-weight: 800; align-self: center; }
  .go { display: grid; gap: 10px; padding-bottom: calc(6px + var(--safe-b)); }
  .big { min-height: 56px; }
  .wait { text-align: center; padding: 8px; }
  @media (min-width: 900px) {
    .fin { grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); column-gap: 28px; }
    .hero { grid-row: 1 / 4; align-self: start; padding: 32px 28px 0; }
    .go { grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); }
  }
</style>
