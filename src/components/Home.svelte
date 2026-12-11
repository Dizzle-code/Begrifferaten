<script lang="ts">
  import { fly } from 'svelte/transition'
  import RarityLadder from './RarityLadder.svelte'
  import Avatar from './Avatar.svelte'
  import { COLORS, cleanCode } from '../lib/ui/util'
  import type { Profile } from '../lib/game/engine'

  let {
    profile = $bindable(),
    initialCode = '',
    busy = false,
    error = null,
    onstart
  }: {
    profile: Profile
    initialCode?: string
    busy?: boolean
    error?: string | null
    onstart: (mode: 'host' | 'join' | 'solo', code?: string) => void
  } = $props()

  let code = $state(cleanCode(initialCode))
  let joining = $state(!!initialCode)
  let nameEl: HTMLInputElement | undefined = $state()
  let codeEl: HTMLInputElement | undefined = $state()
  let nameOk = $derived(profile.name.trim().length > 0)

  const example = {
    0: [{ id: 'a', text: 'Brot' }],
    1: [{ id: 'b', text: 'Vollkornbrot' }],
    2: [{ id: 'c', text: 'Sauerteigbrot' }],
    3: [{ id: 'd', text: 'Pumpernickel' }],
    4: [{ id: 'e', text: 'Malzbrot' }],
    5: [{ id: 'f', text: 'Vinschgauer' }]
  }

  function go(mode: 'host' | 'join' | 'solo') {
    if (!nameOk) {
      nameEl?.focus()
      return
    }
    if (mode === 'join') {
      if (!joining) {
        joining = true
        queueMicrotask(() => codeEl?.focus())
        return
      }
      if (code.length !== 5) {
        codeEl?.focus()
        return
      }
    }
    onstart(mode, code)
  }
</script>

<main class="screen home">
  <header class="top" in:fly={{ y: -12, duration: 400 }}>
    <h1>Begriffe&shy;raten</h1>
    <p class="lead">Nenne einen Begriff zur Aufgabe. Je seltener dein Wort, desto mehr Punkte.</p>
  </header>

  <section class="poster" aria-label="Beispielrunde" in:fly={{ y: 16, duration: 500, delay: 80 }}>
    <div class="task">
      <span class="cat">Beispiel · Essen &amp; Trinken</span>
      <p class="q">Nenne ein Brot.</p>
    </div>
    <div class="board">
      <RarityLadder tokens={example} />
    </div>
  </section>

  <section class="form" in:fly={{ y: 16, duration: 500, delay: 160 }}>
    <label class="label" for="name">Dein Name</label>
    <div class="who">
      <Avatar name={profile.name || '?'} color={profile.color} size={54} />
      <input
        id="name"
        class="field"
        bind:this={nameEl}
        bind:value={profile.name}
        maxlength="16"
        autocomplete="nickname"
        placeholder="z. B. Lena"
        enterkeyhint="go"
        onkeydown={(e) => e.key === 'Enter' && go(joining ? 'join' : 'host')}
      />
    </div>
    <div class="swatches" role="radiogroup" aria-label="Farbe">
      {#each COLORS as c, i}
        <button
          class="sw"
          role="radio"
          aria-checked={profile.color === i}
          aria-label="Farbe {i + 1}"
          style:background={c}
          onclick={() => (profile.color = i)}
        ></button>
      {/each}
    </div>

    {#if joining}
      <div class="join" in:fly={{ y: -8, duration: 250 }}>
        <label class="label" for="code">Raumcode</label>
        <input
          id="code"
          class="field code"
          bind:this={codeEl}
          value={code}
          oninput={(e) => (code = cleanCode(e.currentTarget.value))}
          maxlength="5"
          autocapitalize="characters"
          autocomplete="off"
          spellcheck="false"
          placeholder="ABCDE"
          enterkeyhint="go"
          onkeydown={(e) => e.key === 'Enter' && go('join')}
        />
      </div>
    {/if}

    {#if error}
      <p class="err" role="alert">{error}</p>
    {/if}

    <div class="actions">
      {#if joining}
        <button class="btn wide" disabled={busy} onclick={() => go('join')}>
          {busy ? 'Verbinde …' : 'Raum beitreten'}
        </button>
        <button class="btn ghost wide" disabled={busy} onclick={() => go('host')}>Eigenen Raum erstellen</button>
      {:else}
        <button class="btn wide" disabled={busy} onclick={() => go('host')}>
          {busy ? 'Öffne Raum …' : 'Raum erstellen'}
        </button>
        <button class="btn ghost wide" disabled={busy} onclick={() => go('join')}>Mit Code beitreten</button>
      {/if}
      <button class="link" disabled={busy} onclick={() => go('solo')}>Allein üben</button>
    </div>
    <p class="fine mute">
      Direkte Verbindung zwischen euren Geräten – ohne Spielserver und ohne Konto.
    </p>
    <p class="fine mute credit">
      Erweitertes Wörterbuch:
      <a href="https://en-word.net" target="_blank" rel="noopener">Open English WordNet</a>,
      <a href="https://github.com/hdaSprachtechnologie/odenet" target="_blank" rel="noopener">OdeNet</a>,
      <a href="https://conceptnet.io" target="_blank" rel="noopener">ConceptNet</a>,
      <a href="https://de.wiktionary.org" target="_blank" rel="noopener">Wiktionary</a>
      (via <a href="https://kaikki.org" target="_blank" rel="noopener">wiktextract</a>),
      <a href="https://www.openthesaurus.de" target="_blank" rel="noopener">OpenThesaurus</a>,
      <a href="https://www.wikidata.org" target="_blank" rel="noopener">Wikidata</a>,
      <a href="https://www.geonames.org" target="_blank" rel="noopener">GeoNames</a> und
      <a href="https://github.com/rspeer/wordfreq" target="_blank" rel="noopener">wordfreq</a>
      (<a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a> /
      <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>).
    </p>
  </section>
</main>

<style>
  .home {
    display: grid; gap: 20px; align-content: start;
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: 'top' 'poster' 'form';
  }
  .top { grid-area: top; display: grid; gap: 10px; padding-top: 8px; }
  .lead { font-size: 18px; max-width: 30ch; color: var(--mute); }
  .poster {
    grid-area: poster; border-radius: 24px; overflow: hidden;
    background: var(--panel);
  }
  .task { background: var(--field); color: #fff; padding: 18px 20px 20px; display: grid; gap: 6px; }
  .cat { font-size: 14px; font-weight: 600; opacity: 0.85; }
  .q { font: 700 clamp(26px, 7vw, 38px) / 1.08 var(--display); letter-spacing: -0.02em; }
  .board { padding: 18px 16px 14px; }
  .form { grid-area: form; display: grid; gap: 0; align-content: start; }
  .who { display: flex; gap: 12px; align-items: center; }
  .swatches { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 18px; }
  .sw {
    width: 34px; height: 34px; border-radius: 32%; border: 0; cursor: pointer;
    box-shadow: inset 0 0 0 2px rgb(0 0 0 / 0.08); transition: transform 0.15s;
  }
  .sw[aria-checked='true'] { box-shadow: 0 0 0 3px var(--bg), 0 0 0 5px var(--ink); transform: scale(1.05); }
  .sw:focus-visible { outline: 3px solid var(--gold); outline-offset: 3px; }
  .join { margin-bottom: 16px; }
  .code { font: 700 28px/1 var(--display); letter-spacing: 0.3em; text-transform: uppercase; text-align: center; height: 64px; }
  .actions { display: grid; gap: 10px; }
  .credit { font-size: 13px; margin-top: 4px; }
  .credit a { color: inherit; }
  .link {
    background: none; border: 0; min-height: 44px; font-weight: 600; color: var(--blue); cursor: pointer;
    text-decoration: underline; text-underline-offset: 4px;
  }
  :global(:root[data-theme='dark']) .link { color: var(--t2); }
  @media (prefers-color-scheme: dark) { :global(:root:not([data-theme='light'])) .link { color: var(--t2); } }
  .err { color: var(--coral); font-weight: 600; margin-bottom: 12px; }
  .fine { font-size: 14px; margin-top: 14px; text-align: center; }

  @media (min-width: 900px) {
    .home {
      grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
      grid-template-areas: 'top form' 'poster form';
      column-gap: 48px; align-content: center; min-height: min(100svh, 860px);
    }
    .form { align-self: center; padding: 28px; border-radius: 24px; background: var(--panel); }
    .fine { text-align: left; }
  }
</style>
