<script lang="ts">
  import { fly, scale } from 'svelte/transition'
  import { flip } from 'svelte/animate'
  import type { GameSession } from '../lib/net/session.svelte'
  import { saveSettings } from '../lib/net/session.svelte'
  import { CATEGORIES } from '../lib/data'
  import type { CategoryId, Settings } from '../lib/game/types'
  import { inviteLink, buzz } from '../lib/ui/util'
  import Avatar from './Avatar.svelte'
  import Qr from './Qr.svelte'

  let { session }: { session: GameSession } = $props()
  const s = $derived(session.state!)
  const host = $derived(session.isHost)
  const solo = $derived(session.code === 'SOLO')
  const link = $derived(inviteLink(session.code))
  let copied = $state(false)
  let showQr = $state(false)

  function update(patch: Partial<Settings>) {
    const next = { ...s.settings, ...patch }
    saveSettings(next)
    session.act({ t: 'settings', settings: next })
  }
  function toggleCat(c: CategoryId) {
    const has = s.settings.cats.includes(c)
    if (has && s.settings.cats.length === 1) return
    update({ cats: has ? s.settings.cats.filter((x) => x !== c) : [...s.settings.cats, c] })
  }
  async function share() {
    const text = `Spiel Begrifferaten mit mir! Raumcode: ${session.code}`
    const data = link ? { title: 'Begrifferaten', text, url: link } : { title: 'Begrifferaten', text }
    try {
      if (navigator.share) {
        await navigator.share(data)
        return
      }
    } catch {
      /* cancelled – fall back to copy */
    }
    await copy()
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link ?? session.code)
      copied = true
      buzz()
      setTimeout(() => (copied = false), 1800)
    } catch {
      showQr = true
    }
  }
</script>

<div class="lobby">
  {#if !solo}
    <section class="invite" in:fly={{ y: 12, duration: 400 }}>
      <p class="kicker">Raumcode</p>
      <div class="tiles" aria-label="Raumcode {session.code.split('').join(' ')}">
        {#each session.code.split('') as ch, i}
          <span class="tile" in:scale={{ start: 0.6, duration: 380, delay: 60 * i }}>{ch}</span>
        {/each}
      </div>
      <div class="inv-act">
        <button class="btn light" onclick={share}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" /></svg>
          {copied ? (link ? 'Link kopiert' : 'Code kopiert') : 'Einladen'}
        </button>
        <button class="btn ghost-l" aria-pressed={showQr} onclick={() => (showQr = !showQr)}>QR-Code</button>
      </div>
      {#if showQr}
        <div class="qr" transition:scale={{ start: 0.9, duration: 200 }}><Qr text={link ?? session.code} /></div>
      {/if}
    </section>
  {/if}

  <section class="players">
    <div class="head">
      <h3>{solo ? 'Übungsrunde' : 'Im Raum'}</h3>
      {#if !solo}<span class="mute num">{s.players.length}/12</span>{/if}
    </div>
    <ul>
      {#each s.players as p (p.id)}
        <li animate:flip={{ duration: 300 }} in:fly={{ x: -16, duration: 300 }}>
          <Avatar name={p.name} color={p.color} size={44} dim={!p.connected} mark={p.id === s.hostId ? 'host' : null} />
          <span class="pn">{p.name}{p.id === session.me.id ? ' (du)' : ''}</span>
          {#if p.id === s.hostId}<span class="badge">Gastgeber</span>{/if}
          {#if host && p.id !== session.me.id}
            <button class="kick" aria-label="{p.name} entfernen" onclick={() => session.act({ t: 'kick', target: p.id })}>
              <svg viewBox="0 0 24 24" width="18" height="18"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" /></svg>
            </button>
          {/if}
        </li>
      {/each}
    </ul>
    {#if !solo && s.players.length < 2}
      <p class="mute hint">Teile den Code. Sobald jemand beitritt, erscheint er hier.</p>
    {/if}
  </section>

  <section class="settings">
    <h3>Spielregeln</h3>
    <div class="grp">
      <span class="label" id="lr">Runden</span>
      <div class="seg" role="group" aria-labelledby="lr">
        {#each [5, 8, 12] as r}
          <button aria-pressed={s.settings.rounds === r} disabled={!host} onclick={() => update({ rounds: r })}>{r}</button>
        {/each}
      </div>
    </div>
    <div class="grp">
      <span class="label" id="lt">Zeit pro Aufgabe</span>
      <div class="seg" role="group" aria-labelledby="lt">
        {#each [25, 40, 60, 90] as t}
          <button aria-pressed={s.settings.seconds === t} disabled={!host} onclick={() => update({ seconds: t })}>{t} s</button>
        {/each}
      </div>
    </div>
    <div class="grp">
      <span class="label" id="lc">Themen</span>
      <div class="chips" role="group" aria-labelledby="lc">
        {#each CATEGORIES as c}
          <button class="chip" aria-pressed={s.settings.cats.includes(c.id)} disabled={!host} onclick={() => toggleCat(c.id)}>{c.name}</button>
        {/each}
      </div>
    </div>
    {#snippet toggle(on: boolean, label: string, sub: string, flip: () => void)}
      <button class="toggle" role="switch" aria-checked={on} disabled={!host} onclick={flip}>
        <span class="tg-text">
          <span class="label">{label}</span>
          <span class="tg-sub mute">{sub}</span>
        </span>
        <span class="knob" aria-hidden="true"><i></i></span>
      </button>
    {/snippet}
    {@render toggle(s.settings.free, 'Freie Antworten', s.settings.free
      ? 'Auch Wörter, die nicht im Wörterbuch stehen, dürfen abgegeben werden. Der Gastgeber entscheidet, ob sie zählen („geläufig“).'
      : 'Nur Begriffe aus dem Wörterbuch werden angenommen.', () => update({ free: !s.settings.free }))}
    {#if !solo}
      {@render toggle(s.settings.votes, 'Abstimmungen', s.settings.votes
        ? 'Die Runde kann Wörter aus dem erweiterten Wörterbuch und eigene Wortschöpfungen per Mehrheit ablehnen.'
        : 'Das Wörterbuch entscheidet – niemand kann Antworten abwählen.', () => update({ votes: !s.settings.votes }))}
    {/if}
  </section>

  <div class="go">
    {#if host}
      <button class="btn gold wide big" onclick={() => { buzz(20); session.act({ t: 'start' }) }}>
        {solo ? 'Los geht’s' : s.players.length < 2 ? 'Trotzdem starten' : `Spiel starten · ${s.players.length} Spieler`}
      </button>
    {:else}
      <p class="wait"><span class="dots"><i></i><i></i><i></i></span> Warte, bis {s.players.find((p) => p.id === s.hostId)?.name ?? 'der Gastgeber'} startet</p>
    {/if}
  </div>
</div>

<style>
  .lobby { display: grid; gap: 18px; grid-template-columns: minmax(0, 1fr); align-content: start; flex: 1; }
  .invite { background: var(--field); color: #fff; border-radius: 24px; padding: 20px; display: grid; gap: 14px; justify-items: start; }
  .kicker { font-weight: 600; opacity: 0.85; font-size: 15px; }
  .tiles { display: flex; gap: 8px; }
  .tile {
    width: clamp(48px, 14vw, 64px); aspect-ratio: 0.86; display: grid; place-items: center;
    background: #fff; color: #0d0f1f; border-radius: 12px;
    font: 800 clamp(26px, 8vw, 36px) / 1 var(--display);
    box-shadow: inset 0 -4px 0 rgb(13 15 31 / 0.12);
  }
  .inv-act { display: flex; gap: 10px; flex-wrap: wrap; }
  .ghost-l { background: transparent; color: #fff; box-shadow: inset 0 0 0 2px rgb(255 255 255 / 0.5); }
  .ghost-l:hover, .ghost-l[aria-pressed='true'] { background: rgb(255 255 255 / 0.14); }
  .qr { background: #fff; border-radius: 16px; padding: 6px; line-height: 0; }
  .head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 10px; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  li { display: flex; align-items: center; gap: 12px; padding: 6px 6px 6px 6px; border-radius: 16px; background: var(--panel); }
  .pn { font-weight: 600; font-size: 17px; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .badge { font-size: 13px; font-weight: 600; padding: 4px 10px; border-radius: 999px; background: var(--gold); color: var(--gold-ink); }
  .kick { width: 40px; height: 40px; border: 0; border-radius: 12px; background: transparent; color: var(--mute); cursor: pointer; display: grid; place-items: center; }
  .kick:hover { background: var(--panel2); color: var(--coral); }
  .hint { font-size: 15px; margin-top: 10px; }
  .settings { display: grid; gap: 16px; }
  .toggle + .toggle { margin-top: 4px; }
  .grp .label { margin-bottom: 8px; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .seg button:disabled, .chip:disabled, .toggle:disabled { cursor: default; }
  .toggle {
    display: flex; align-items: center; gap: 14px; width: 100%; text-align: left;
    border: 0; background: transparent; color: inherit; font: inherit; padding: 0; cursor: pointer;
  }
  .tg-text { flex: 1; display: grid; gap: 4px; }
  .tg-text .label { margin: 0; }
  .tg-sub { font-size: 14px; line-height: 1.35; }
  .knob {
    flex: none; width: 52px; height: 32px; border-radius: 999px; background: var(--panel2);
    box-shadow: inset 0 0 0 2px rgb(0 0 0 / 0.08); position: relative; transition: background 0.2s;
  }
  .knob i {
    position: absolute; top: 4px; left: 4px; width: 24px; height: 24px; border-radius: 50%;
    background: #fff; box-shadow: 0 1px 3px rgb(0 0 0 / 0.25); transition: transform 0.2s cubic-bezier(0.3, 1.4, 0.6, 1);
  }
  .toggle[aria-checked='true'] .knob { background: var(--ok); }
  .toggle[aria-checked='true'] .knob i { transform: translateX(20px); }
  .toggle:disabled .knob { opacity: 0.6; }
  .toggle:focus-visible .knob { outline: 3px solid var(--gold); outline-offset: 2px; }
  .go { position: sticky; bottom: 0; padding: 12px 0 calc(4px + var(--safe-b)); background: linear-gradient(to top, var(--bg) 70%, transparent); margin-top: auto; }
  .big { min-height: 60px; font-size: 18px; }
  .wait { text-align: center; color: var(--mute); font-weight: 600; display: flex; gap: 10px; justify-content: center; align-items: center; min-height: 60px; }
  .dots { display: inline-flex; gap: 4px; }
  .dots i { width: 7px; height: 7px; border-radius: 50%; background: currentColor; animation: b 1.2s infinite ease-in-out; }
  .dots i:nth-child(2) { animation-delay: 0.15s; }
  .dots i:nth-child(3) { animation-delay: 0.3s; }
  @keyframes b { 0%, 80%, 100% { opacity: 0.25; transform: translateY(0); } 40% { opacity: 1; transform: translateY(-3px); } }

  @media (min-width: 900px) {
    .lobby { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); column-gap: 32px; grid-template-areas: 'invite settings' 'players settings' 'go go'; }
    .invite { grid-area: invite; }
    .players { grid-area: players; }
    .settings { grid-area: settings; align-content: start; background: var(--panel); border-radius: 24px; padding: 24px; }
    .settings .seg { background: var(--bg); }
    .go { grid-area: go; max-width: 520px; justify-self: center; width: 100%; }
    .lobby:not(:has(.invite)) { grid-template-areas: 'players settings' 'go go'; }
  }
</style>
