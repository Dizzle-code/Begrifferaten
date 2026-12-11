<script lang="ts">
  import { fly, scale } from 'svelte/transition'
  import { backOut } from 'svelte/easing'
  import type { GameSession } from '../lib/net/session.svelte'
  import { CATEGORY_NAME } from '../lib/data'
  import { clock } from '../lib/ui/clock.svelte'
  import { buzz, sound } from '../lib/ui/util'
  import Avatar from './Avatar.svelte'
  import RarityLadder from './RarityLadder.svelte'

  let { session }: { session: GameSession } = $props()
  const s = $derived(session.state!)
  const prompt = $derived(s.prompt!)
  const me = $derived(s.players.find((p) => p.id === session.me.id))
  // a restarted question (host takeover) has a new deadline: answer again
  const mine = $derived(session.myAnswer?.round === s.round && session.myAnswer.deadline === s.deadline ? session.myAnswer : null)
  const submitted = $derived(!!mine || !!me?.answered)
  const shownText = $derived(session.myAnswer?.round === s.round ? session.myAnswer.text : '…')
  const here = $derived(s.players.filter((p) => p.connected))
  const done = $derived(here.filter((p) => p.answered).length)
  const left = $derived(Math.max(0, s.deadline - (clock.now + (session.hostNow() - Date.now()))))
  const secs = $derived(Math.ceil(left / 1000))

  let draft = $state('')
  let input: HTMLInputElement | undefined = $state()
  let lastTick = 0

  // focus the field when a new task appears
  $effect(() => {
    void s.round
    void s.deadline
    draft = ''
    if (matchMedia('(pointer: fine)').matches) queueMicrotask(() => input?.focus())
  })

  // countdown ticks + auto-submit a typed draft just before time runs out
  $effect(() => {
    if (submitted) return
    if (secs <= 5 && secs > 0 && secs !== lastTick) {
      lastTick = secs
      sound.play('tick')
    }
    if (left < 700 && left > 0 && draft.trim()) submit()
  })

  function submit() {
    const text = draft.trim()
    if (!text || submitted) return
    session.act({ t: 'answer', round: s.round, text })
    sound.play('submit')
    buzz(18)
    input?.blur()
  }
</script>

<div class="q">
  {#key s.round}
    <section class="field" in:fly={{ y: 24, duration: 450, easing: backOut }}>
      <div class="meta">
        <span class="cat">{CATEGORY_NAME[prompt.cat]}</span>
        <span class="secs num" class:hurry={secs <= 5} aria-label="{secs} Sekunden übrig">{secs}</span>
      </div>
      <h2 class="task">{prompt.text}</h2>
      {#if prompt.hint}<p class="hint">{prompt.hint}</p>{/if}
      <p class="lex">{prompt.count} Begriffe im Lexikon – und alles, was die Runde gelten lässt.</p>
    </section>
  {/key}

  <section class="scale" aria-label="Punkte">
    <RarityLadder compact />
  </section>

  <section class="status" aria-live="polite">
    <div class="avs">
      {#each here as p (p.id)}
        <Avatar name={p.name} color={p.color} size={36} mark={p.answered ? 'done' : null} />
      {/each}
    </div>
    <span class="mute">{done} von {here.length} fertig</span>
  </section>

  <form class="answer" onsubmit={(e) => { e.preventDefault(); submit() }}>
    {#if submitted}
      <div class="locked" in:scale={{ start: 0.92, duration: 300, easing: backOut }}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="var(--ok)" /><path d="M7 12.3l3.2 3.2L17 8.7" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /></svg>
        <span>Abgegeben: <b>{shownText}</b></span>
      </div>
    {:else}
      <label class="sr" for="ans">Deine Antwort</label>
      <input
        id="ans"
        class="field-in"
        bind:this={input}
        bind:value={draft}
        maxlength="40"
        autocomplete="off"
        autocorrect="off"
        spellcheck="false"
        enterkeyhint="send"
        placeholder="Dein Begriff …"
      />
      <button class="btn send" type="submit" disabled={!draft.trim()} aria-label="Abgeben">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 12h13m-5-6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </button>
    {/if}
  </form>
</div>

<style>
  .q { display: grid; gap: 14px; flex: 1; grid-template-rows: auto auto auto 1fr; }
  .field { background: var(--field); color: #fff; border-radius: 24px; padding: 18px 20px 20px; display: grid; gap: 8px; }
  .meta { display: flex; justify-content: space-between; align-items: center; }
  .cat { font-size: 14px; font-weight: 600; padding: 6px 12px; border-radius: 999px; background: rgb(255 255 255 / 0.16); }
  .secs { font-size: 28px; font-weight: 800; min-width: 2ch; text-align: right; transition: color 0.2s; }
  .secs.hurry { color: var(--gold); animation: pulse 1s infinite; }
  .task { font-size: clamp(28px, 7.4vw, 44px); font-weight: 800; color: #fff; text-wrap: balance; }
  .hint { font-size: 17px; opacity: 0.9; }
  .lex { font-size: 14px; opacity: 0.75; }
  .scale { padding: 4px 2px; }
  .status { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .avs { display: flex; gap: 6px; flex-wrap: wrap; }
  .status .mute { font-size: 15px; margin-left: auto; }
  .answer {
    position: sticky; bottom: 0; align-self: end; display: flex; gap: 10px;
    padding: 10px 0 calc(6px + var(--safe-b)); background: linear-gradient(to top, var(--bg) 75%, transparent);
  }
  .field-in {
    flex: 1; min-height: 60px; padding: 0 20px; border-radius: 999px; border: 2px solid var(--line);
    background: var(--bg); color: var(--ink); font: 700 19px/1 var(--display); letter-spacing: -0.01em;
  }
  .field-in:focus { outline: none; border-color: var(--blue); box-shadow: 0 0 0 4px color-mix(in srgb, var(--blue) 18%, transparent); }
  .field-in::placeholder { font-family: var(--text); font-weight: 500; color: var(--mute); }
  .send { width: 60px; min-height: 60px; padding: 0; flex: none; }
  .locked { flex: 1; display: flex; align-items: center; gap: 12px; min-height: 60px; padding: 0 20px; border-radius: 999px; background: var(--panel); font-size: 17px; }
  .locked b { font-family: var(--display); }
  @keyframes pulse { 50% { transform: scale(1.12); } }
  @media (min-width: 900px) {
    .q { grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); grid-template-rows: auto auto 1fr; column-gap: 28px; }
    .field { grid-column: 1; grid-row: 1 / 3; align-content: center; padding: 32px; min-height: 300px; }
    .scale { grid-column: 2; grid-row: 1; }
    .status { grid-column: 2; grid-row: 2; align-self: start; }
    .answer { grid-column: 1 / -1; grid-row: 3; position: static; max-width: 720px; width: 100%; justify-self: center; align-self: start; }
  }
</style>
