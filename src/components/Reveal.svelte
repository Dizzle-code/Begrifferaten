<script lang="ts">
  import { fly, scale } from 'svelte/transition'
  import { backOut } from 'svelte/easing'
  import type { GameSession } from '../lib/net/session.svelte'
  import type { RevealEntry, Tier } from '../lib/game/types'
  import { scoreRound, effectiveTier, isAccepted, tally, TIER_NAMES, TIER_POINTS } from '../lib/game/scoring'
  import { votable } from '../lib/game/engine'
  import { clock } from '../lib/ui/clock.svelte'
  import { buzz, initials, sound } from '../lib/ui/util'
  import Avatar from './Avatar.svelte'
  import RarityLadder, { type LadderToken } from './RarityLadder.svelte'

  let { session }: { session: GameSession } = $props()
  const s = $derived(session.state!)
  const meId = $derived(session.me.id)
  const players = $derived(new Map(s.players.map((p) => [p.id, p])))
  const scores = $derived(new Map(scoreRound(s.entries).map((x) => [x.playerId, x])))

  /** Fixed reveal order: plain answers first, the rarest last. */
  const rank = (e: RevealEntry) =>
    e.status === 'none' || e.status === 'invalid' ? -1
    : e.status === 'generic' ? 0
    : e.status === 'unknown' ? -0.5
    : e.tier + (e.cool ? 0.4 : 0)
  const order = $derived([...s.entries].sort((a, b) => rank(a) - rank(b) || a.playerId.localeCompare(b.playerId)))

  const started = $derived(s.deadline - s.span)
  const elapsed = $derived(clock.now + (session.hostNow() - Date.now()) - started)
  const shown = $derived(Math.min(order.length, Math.max(1, Math.floor(elapsed / 750) + 1)))
  const visible = $derived(order.slice(0, shown))
  const all = $derived(shown >= order.length)

  let lastShown = 0
  $effect(() => {
    if (shown > lastShown) {
      const e = order[shown - 1]
      if (e && shown > 1) sound.play(effectiveTier(e) >= 4 || e.cool ? 'rare' : 'pop')
      lastShown = shown
    }
  })

  const tokens = $derived.by(() => {
    const t: Partial<Record<0 | Tier, LadderToken[]>> = {}
    for (const e of visible) {
      if (!isAccepted(e)) continue
      const row = e.status === 'generic' ? 0 : (effectiveTier(e) as Tier)
      const p = players.get(e.playerId)
      ;(t[row] ??= []).push({ id: e.playerId, text: e.label ?? e.text, color: p?.color ?? 0, tag: initials(p?.name ?? '?') })
    }
    return t
  })

  const me = $derived(players.get(meId))
  const here = $derived(s.players.filter((p) => p.connected))
  const readyCount = $derived(here.filter((p) => p.ready).length)
  const openVotes = $derived(s.entries.filter((e) => e.playerId !== meId && votable(e) && e.votes[meId] === undefined).length)

  function statusLine(e: RevealEntry): string {
    const sc = scores.get(e.playerId)
    switch (e.status) {
      case 'none': return 'Keine Antwort'
      case 'invalid': return 'Kein gültiges Wort'
      case 'generic': return 'Nur der Oberbegriff'
      case 'free':
        return e.ok === true ? `${TIER_NAMES[e.tier as Tier]} · freie Antwort, vom Gastgeber anerkannt`
          : e.ok === false ? 'Freie Antwort – vom Gastgeber nicht anerkannt'
          : 'Freie Antwort – wartet auf den Gastgeber'
      case 'auto':
      case 'compound': {
        if (!isAccepted(e)) return 'Von der Runde abgelehnt'
        const what = e.status === 'auto' ? 'aus dem erweiterten Wörterbuch' : 'eigene Wortschöpfung'
        return `${TIER_NAMES[e.tier as Tier]} · ${what}${votable(e) ? ' – gilt, solange keiner widerspricht' : ''}`
      }
      case 'unknown': return 'Nicht im Wörterbuch – zählt nicht'
      default:
        return [TIER_NAMES[e.tier as Tier], sc && sc.shared > 1 ? `${sc.shared}× genannt` : '']
          .filter(Boolean).join(' · ')
    }
  }

  const isHost = $derived(s.hostId === meId)
  const solo = $derived(here.length <= 1)
  const openFree = $derived(isHost && !solo ? s.entries.filter((e) => e.status === 'free' && e.ok === undefined).length : 0)

  function confirm(e: RevealEntry, ok: boolean) {
    buzz(10)
    session.act({ t: 'confirm', round: s.round, target: e.playerId, ok })
  }

  function vote(e: RevealEntry, accept: boolean) {
    buzz(10)
    session.act({ t: 'vote', round: s.round, target: e.playerId, accept })
  }
  function spark(e: RevealEntry) {
    buzz(14)
    session.act({ t: 'spark', round: s.round, target: e.playerId, on: !e.sparks.includes(meId) })
  }
</script>

<div class="rv">
  <section class="board">
    <div class="task">
      <p class="mute">Runde {s.round}</p>
      <h2>{s.prompt?.text}</h2>
    </div>
    <RarityLadder {tokens} animate={false} />
  </section>

  <section class="list" aria-live="polite">
    {#each visible as e (e.playerId)}
      {@const p = players.get(e.playerId)}
      {@const sc = scores.get(e.playerId)}
      {@const mineEntry = e.playerId === meId}
      {@const t = tally(e)}
      {@const tier = effectiveTier(e)}
      <article class="card" class:mine={mineEntry} class:out={!isAccepted(e)} in:fly={{ y: 20, duration: 420, easing: backOut }}>
        <Avatar name={p?.name ?? '?'} color={p?.color ?? 0} size={42} dim={!p?.connected} />
        <div class="body">
          <p class="who mute">{p?.name ?? 'Weg'}{mineEntry ? ' (du)' : ''}</p>
          <p class="word">
            {#if e.status === 'none'}<span class="mute">–</span>
            {:else}
              <span class:strike={!isAccepted(e)}>{e.label ?? e.text}</span>
              {#if e.cool && isAccepted(e)}<span class="star" title="Glanzstück">Glanzstück</span>{/if}
            {/if}
          </p>
          <p class="st">
            {#if isAccepted(e) && e.status !== 'generic'}<i class="dot t{tier}"></i>{/if}
            {statusLine(e)}
          </p>
          {#if sc && sc.parts.length > 1}
            <p class="parts mute">{sc.parts.map((x) => `${x.label} ${x.pts}`).join(' · ')}</p>
          {/if}
          {#if isHost && !solo && e.status === 'free'}
            <div class="acts">
              <button class="vote yes" aria-pressed={e.ok === true} onclick={() => confirm(e, true)}>Anerkennen</button>
              <button class="vote no" aria-pressed={e.ok === false} onclick={() => confirm(e, false)}>Nicht anerkennen</button>
            </div>
          {/if}
          {#if !mineEntry && e.status !== 'none' && e.status !== 'invalid'}
            <div class="acts">
              {#if votable(e)}
                <button class="vote yes" aria-pressed={e.votes[meId] === true} onclick={() => vote(e, true)}>Gilt{t.yes ? ` · ${t.yes}` : ''}</button>
                <button class="vote no" aria-pressed={e.votes[meId] === false} onclick={() => vote(e, false)}>Gilt nicht{t.no ? ` · ${t.no}` : ''}</button>
              {/if}
              <button class="spark" aria-pressed={e.sparks.includes(meId)} onclick={() => spark(e)} aria-label="Geistesblitz vergeben">
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M13.5 2 4 14h7l-1.5 8L20 10h-7z" fill="currentColor" /></svg>
                Geistesblitz{e.sparks.length ? ` · ${e.sparks.length}` : ''}
              </button>
            </div>
          {:else if mineEntry && (votable(e) || e.sparks.length)}
            <p class="parts mute">
              {votable(e) ? `${t.yes} dafür, ${t.no} dagegen` : ''}{votable(e) && e.sparks.length ? ' · ' : ''}{e.sparks.length ? `${e.sparks.length} Geistesblitz${e.sparks.length > 1 ? 'e' : ''}` : ''}
            </p>
          {/if}
        </div>
        <span class="pts num" class:zero={!sc?.total}>
          {#key sc?.total}<span in:scale={{ start: 1.4, duration: 300 }}>+{sc?.total ?? 0}</span>{/key}
        </span>
      </article>
    {/each}

    {#if all && s.missed.length}
      <div class="missed" in:fly={{ y: 16, duration: 400, delay: 200 }}>
        <p class="label">Das hätte es auch gegeben</p>
        <div class="mchips">
          {#each s.missed as m}
            <span class="mchip"><i class="dot t{m.tier}"></i>{m.label}<small class="num">{TIER_POINTS[m.tier]}</small></span>
          {/each}
        </div>
      </div>
    {/if}
  </section>

  <div class="go">
    {#if all}
      {#if openFree > 0}
        <p class="nudge">Entscheide noch über {openFree === 1 ? 'eine freie Antwort' : `${openFree} freie Antworten`} – unbestätigt zählen sie nicht.</p>
      {/if}
      {#if openVotes > 0}
        <p class="nudge">Stimm noch über {openVotes === 1 ? 'eine Antwort' : `${openVotes} Antworten`} ab.</p>
      {/if}
      <button class="btn wide big" disabled={me?.ready} onclick={() => { buzz(); session.act({ t: 'ready', round: s.round, phase: 'reveal' }) }}>
        {me?.ready ? `Warte auf die anderen · ${readyCount}/${here.length}` : `Weiter · ${readyCount}/${here.length} bereit`}
      </button>
    {/if}
  </div>
</div>

<style>
  .rv { display: grid; gap: 16px; flex: 1; align-content: start; grid-template-rows: auto 1fr auto; }
  .board { background: var(--panel); border-radius: 24px; padding: 16px 16px 12px; display: grid; gap: 14px; }
  .task { display: grid; gap: 4px; }
  .task p { font-size: 14px; font-weight: 600; }
  .task h2 { font-size: clamp(22px, 5.4vw, 30px); }
  .list { display: grid; gap: 10px; align-content: start; }
  .card {
    display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 12px; align-items: start;
    padding: 14px; border-radius: 20px; background: var(--bg); box-shadow: inset 0 0 0 2px var(--line);
  }
  .card.mine { box-shadow: inset 0 0 0 2px var(--blue); }
  .card.out .word { color: var(--mute); }
  .body { display: grid; gap: 3px; }
  .who { font-size: 14px; font-weight: 600; }
  .word { font: 700 20px/1.15 var(--display); letter-spacing: -0.015em; overflow-wrap: anywhere; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .strike { text-decoration: line-through; text-decoration-thickness: 2px; }
  .star { font: 700 12px/1 var(--text); letter-spacing: 0; padding: 5px 8px; border-radius: 999px; background: var(--gold); color: var(--gold-ink); }
  .typed { font-size: 14px; }
  .st { font-size: 15px; display: flex; align-items: center; gap: 6px; }
  .parts { font-size: 13px; }
  .dot { width: 10px; height: 10px; border-radius: 3px; flex: none; display: inline-block; }
  .dot.t0 { background: var(--t0); } .dot.t1 { background: var(--t1); } .dot.t2 { background: var(--t2); }
  .dot.t3 { background: var(--t3); } .dot.t4 { background: var(--t4); } .dot.t5 { background: var(--t5); }
  .pts { font-size: 22px; font-weight: 800; color: var(--blue); padding-top: 18px; }
  :global(:root[data-theme='dark']) .pts { color: var(--gold); }
  @media (prefers-color-scheme: dark) { :global(:root:not([data-theme='light'])) .pts { color: var(--gold); } }
  .pts.zero { color: var(--mute) !important; }
  .acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
  .vote, .spark {
    min-height: 40px; padding: 0 14px; border-radius: 999px; border: 2px solid var(--line);
    background: transparent; font: 600 14px/1 var(--text); cursor: pointer; display: inline-flex; align-items: center; gap: 6px;
    transition: all 0.15s; touch-action: manipulation;
  }
  .vote.yes[aria-pressed='true'] { background: var(--ok); border-color: var(--ok); color: #fff; }
  .vote.no[aria-pressed='true'] { background: var(--coral); border-color: var(--coral); color: #fff; }
  .spark[aria-pressed='true'] { background: var(--gold); border-color: var(--gold); color: var(--gold-ink); }
  .vote:active, .spark:active { transform: scale(0.95); }
  .vote:focus-visible, .spark:focus-visible { outline: 3px solid var(--gold); outline-offset: 2px; }
  .missed { padding: 6px 2px; }
  .mchips { display: flex; flex-wrap: wrap; gap: 8px; }
  .mchip { display: inline-flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: 999px; background: var(--panel); font-weight: 600; }
  .mchip small { color: var(--mute); font-size: 13px; }
  .go { position: sticky; bottom: 0; padding: 10px 0 calc(4px + var(--safe-b)); background: linear-gradient(to top, var(--bg) 75%, transparent); display: grid; gap: 8px; }
  .nudge { text-align: center; font-size: 15px; font-weight: 600; color: var(--coral); }
  .big { min-height: 58px; }
  @media (min-width: 900px) {
    .rv { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); grid-template-rows: 1fr auto; column-gap: 28px; }
    .board { align-self: start; position: sticky; top: 76px; padding: 24px; }
    .go { grid-column: 1 / -1; max-width: 520px; width: 100%; justify-self: center; }
  }
</style>
