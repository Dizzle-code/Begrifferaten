<script lang="ts">
  import { fly, scale } from 'svelte/transition'
  import { backOut } from 'svelte/easing'
  import type { GameSession } from '../lib/net/session.svelte'
  import { CATEGORY_NAME, PROMPT_BY_ID } from '../lib/data'
  import { check, type Check } from '../lib/game/match'
  import { GENERIC_POINTS, TIER_POINTS } from '../lib/game/scoring'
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
  let lastCall = false
  /** Submit check ("Meinst du …?", too generic, not a word) – never changes the answer silently. */
  let hint = $state<Check | null>(null)

  // Identifies the current task. A primitive, so it only changes when a new task
  // starts (or is restarted after a host takeover) – not on every state sync.
  const taskKey = $derived(`${s.round}:${s.deadline}`)

  // clear and focus the field when a new task appears
  $effect(() => {
    void taskKey
    draft = ''
    hint = null
    lastCall = false
    if (matchMedia('(pointer: fine)').matches) queueMicrotask(() => input?.focus())
  })

  // countdown ticks + auto-submit a typed draft just before time runs out
  $effect(() => {
    if (submitted) return
    if (secs <= 5 && secs > 0 && secs !== lastTick) {
      lastTick = secs
      sound.play('tick')
    }
    // time is up: submit exactly what was typed, never a guess – and only if it counts
    if (left < 700 && left > 0 && draft.trim() && !lastCall) {
      lastCall = true
      const text = draft.trim()
      if (counts(text)) send(text)
    }
  })

  /** "Freie Antworten": words outside the dictionary may be submitted. */
  const free = $derived(s.settings.free)
  /** Words that wouldn't count (unknown, typo, nonsense) can't be submitted at all. */
  const blocking = (c: Check | null) =>
    !!c && (c.kind === 'invalid' || (!free && (c.kind === 'unknown' || c.kind === 'typo')))

  function counts(text: string): boolean {
    const def = PROMPT_BY_ID.get(prompt.id)
    return !def || !blocking(check(def, text))
  }

  let nudge = $state(0)

  function submit() {
    const text = draft.trim()
    if (!text || submitted) return
    const def = PROMPT_BY_ID.get(prompt.id)
    const found = def ? check(def, text) : null
    if (blocking(found)) {
      hint = found
      nudge++ // shake the hint again if the same word is pressed twice
      buzz([8, 40, 8])
      return
    }
    // a hint that still allows submitting (English, umbrella term, free answer): second press = submit as it is
    if (found && hint?.typed !== text) {
      hint = found
      buzz(8)
      return
    }
    send(text)
  }

  function rethink() {
    hint = null
    input?.focus()
    input?.select()
  }

  function send(text: string) {
    if (submitted) return
    hint = null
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

  <div class="dock">
  {#if hint && !submitted}
    {#key nudge}
    <div class="toast" class:shake={nudge > 0} role="alertdialog" aria-labelledby="mt" in:fly={{ y: 16, duration: 260, easing: backOut }}>
      {#if hint.kind === 'translate' || hint.kind === 'typo'}
        {@const label = hint.label}
        <p id="mt">Meinst du <b>{label}</b>?</p>
        <div class="t-act">
          <button class="btn small" type="button" onclick={() => send(label)}>Ja, {label}</button>
          {#if hint.kind === 'translate' || free}
            <button class="btn ghost small" type="button" onclick={() => send(hint!.typed)}>Nein, so abgeben</button>
          {:else}
            <button class="btn ghost small" type="button" onclick={rethink}>Anderes Wort</button>
          {/if}
        </div>
        <p class="t-note mute">
          {#if hint.kind === 'translate'}„{hint.typed}" ist Englisch – zählt auch so, auf Deutsch heißt es {label}.
          {:else if free}„{hint.typed}" steht nicht im Wörterbuch – so abgegeben zählt es nur, wenn der Gastgeber es anerkennt.
          {:else}„{hint.typed}" steht nicht im Wörterbuch und würde nicht zählen.{/if}
        </p>
      {:else if hint.kind === 'generic'}
        <p id="mt"><b>{hint.typed}</b> ist nur der Oberbegriff.</p>
        <div class="t-act">
          <button class="btn small" type="button" onclick={rethink}>Genauer werden</button>
          <button class="btn ghost small" type="button" onclick={() => send(hint!.typed)}>So abgeben</button>
        </div>
        <p class="t-note mute">Bringt nur {GENERIC_POINTS} Punkte – eine genaue, seltene Antwort bis zu {TIER_POINTS[5]}.</p>
      {:else if hint.kind === 'unknown' && free}
        <p id="mt"><b>{hint.typed}</b> kennt das Wörterbuch nicht.</p>
        <div class="t-act">
          <button class="btn small" type="button" onclick={() => send(hint!.typed)}>Trotzdem abgeben</button>
          <button class="btn ghost small" type="button" onclick={rethink}>Anderes Wort</button>
        </div>
        <p class="t-note mute">Freie Antworten sind an: zählt als „geläufig"{session.code === 'SOLO' ? '' : ', wenn der Gastgeber sie anerkennt'}.</p>
      {:else if hint.kind === 'unknown'}
        <p id="mt"><b>{hint.typed}</b> kennt das Wörterbuch nicht.</p>
        <div class="t-act">
          <button class="btn small" type="button" onclick={rethink}>Anderes Wort</button>
        </div>
        <p class="t-note mute">Nur Begriffe aus dem Wörterbuch zählen – versuch's mit einem anderen. Der Gastgeber kann „Freie Antworten" einschalten.</p>
      {:else}
        <p id="mt"><b>{hint.typed}</b> sieht nicht nach einem Wort aus.</p>
        <div class="t-act">
          <button class="btn small" type="button" onclick={rethink}>Ändern</button>
        </div>
        <p class="t-note mute">So würde die Antwort nicht zählen.</p>
      {/if}
    </div>
    {/key}
  {/if}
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
        oninput={() => (hint = null)}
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
  .dock {
    position: sticky; bottom: 0; align-self: end; display: grid; gap: 10px;
    padding: 10px 0 calc(6px + var(--safe-b)); background: linear-gradient(to top, var(--bg) 75%, transparent);
  }
  .toast {
    background: var(--ink); color: var(--bg); border-radius: 20px; padding: 14px 16px; display: grid; gap: 10px;
    box-shadow: 0 10px 30px rgb(13 15 31 / 0.25);
  }
  .toast p { font-size: 17px; }
  .toast.shake { animation: shake 0.32s ease-in-out; }
  @keyframes shake { 20%, 60% { transform: translateX(-6px); } 40%, 80% { transform: translateX(6px); } }
  @media (prefers-reduced-motion: reduce) { .toast.shake { animation: none; } }
  .toast b { font-family: var(--display); color: var(--gold); }
  .t-act { display: flex; flex-wrap: wrap; gap: 8px; }
  .t-act .btn.ghost { color: var(--bg); box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--bg) 40%, transparent); }
  .t-act .btn.ghost:hover { background: color-mix(in srgb, var(--bg) 12%, transparent); }
  .toast .t-note { font-size: 14px; color: color-mix(in srgb, var(--bg) 70%, transparent); }
  .answer {
    display: flex; gap: 10px;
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
    .dock { grid-column: 1 / -1; grid-row: 3; position: static; max-width: 720px; width: 100%; justify-self: center; align-self: start; }
  }
</style>
