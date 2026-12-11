<script lang="ts" module>
  export interface LadderToken {
    id: string
    text: string
    color?: number
    /** short label shown inside the coloured dot */
    tag?: string
  }
</script>

<script lang="ts">
  import { scale, fly } from 'svelte/transition'
  import { backOut } from 'svelte/easing'
  import { TIER_POINTS, TIER_NAMES, GENERIC_POINTS } from '../lib/game/scoring'
  import { COLORS } from '../lib/ui/util'

  let {
    tokens = {},
    compact = false,
    highlight = null,
    animate = true
  }: {
    tokens?: Partial<Record<0 | 1 | 2 | 3 | 4 | 5, LadderToken[]>>
    compact?: boolean
    highlight?: number | null
    animate?: boolean
  } = $props()

  const rows = [
    { tier: 0, name: 'Oberbegriff', pts: GENERIC_POINTS, w: 94 },
    { tier: 1, name: TIER_NAMES[1], pts: TIER_POINTS[1], w: 78 },
    { tier: 2, name: TIER_NAMES[2], pts: TIER_POINTS[2], w: 61 },
    { tier: 3, name: TIER_NAMES[3], pts: TIER_POINTS[3], w: 45 },
    { tier: 4, name: TIER_NAMES[4], pts: TIER_POINTS[4], w: 31 },
    { tier: 5, name: TIER_NAMES[5], pts: TIER_POINTS[5], w: 19 }
  ] as const

  let mounted = $state(!animate)
  $effect(() => {
    if (animate) requestAnimationFrame(() => (mounted = true))
  })
</script>

<div class="ladder" class:compact role="list" aria-label="Seltenheitsleiter: je seltener, desto mehr Punkte">
  {#each rows as r, i (r.tier)}
    {@const list = tokens[r.tier] ?? []}
    <div class="row" class:hl={highlight === r.tier} role="listitem" style:--d="{i * 60}ms">
      <div class="track">
        <div class="bar t{r.tier}" style:width={mounted ? r.w + '%' : '0%'}>
          <span class="name">{r.name}</span>
        </div>
        {#each list as tk, j (tk.id)}
          <span
            class="tok"
            in:fly={{ x: 24, duration: 420, delay: 120 + j * 90, easing: backOut }}
            out:scale={{ duration: 150 }}
          >
            {#if tk.color !== undefined}
              <i style:background={COLORS[tk.color % COLORS.length]}>{tk.tag ?? ''}</i>
            {/if}
            {tk.text}
          </span>
        {/each}
      </div>
      <span class="pts num">{r.pts}</span>
    </div>
  {/each}
  <div class="axis mute" aria-hidden="true">
    <span>häufig gesagt</span>
    <svg viewBox="0 0 40 8" width="40" height="8"><path d="M0 4h36m-4-3 4 3-4 3" fill="none" stroke="currentColor" stroke-width="1.5" /></svg>
    <span>selten gesagt</span>
    <span class="axpts">Punkte</span>
  </div>
</div>

<style>
  .ladder { display: grid; gap: 6px; }
  .row { display: grid; grid-template-columns: minmax(0, 1fr) 46px; align-items: center; gap: 10px; }
  .track {
    position: relative; display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center;
    gap: 6px; min-height: 40px; padding: 4px 0;
  }
  .bar {
    position: absolute; left: 0; top: 0;
    height: 40px; border-radius: 6px 12px 12px 6px; display: flex; align-items: center;
    padding: 0 12px; overflow: hidden; white-space: nowrap; min-width: max-content;
    font: 600 14px/1 var(--text);
    transition: width 0.7s cubic-bezier(0.2, 0.8, 0.2, 1) var(--d);
  }
  .compact .bar { height: 30px; font-size: 13px; border-radius: 5px 10px 10px 5px; }
  .compact .track { min-height: 30px; padding: 0; }
  .bar.t0 { background: var(--t0); color: var(--ink); }
  .bar.t1 { background: var(--t1); color: light-dark(#0d0f1f, #fff); }
  .bar.t2 { background: var(--t2); color: #fff; }
  .bar.t3 { background: var(--t3); color: #fff; }
  .bar.t4 { background: var(--t4); color: #fff; }
  .bar.t5 { background: var(--t5); color: var(--gold-ink); }
  .name { overflow: hidden; text-overflow: ellipsis; }
  .pts { text-align: right; font-size: 17px; font-weight: 700; }
  .compact .pts { font-size: 14px; }
  .row.hl .bar { box-shadow: 0 0 0 3px var(--bg), 0 0 0 5px var(--ink); }
  .row.hl .pts { color: var(--blue); }
  :global(:root[data-theme='dark']) .row.hl .pts { color: var(--gold); }
  .tok {
    position: relative; z-index: 1;
    display: inline-flex; align-items: center; gap: 6px; max-width: 100%;
    padding: 3px 10px 3px 3px; border-radius: 999px; background: var(--bg);
    box-shadow: 0 0 0 1px var(--line), 0 2px 6px rgb(13 15 31 / 0.08);
    font: 700 14px/1.2 var(--display); letter-spacing: -0.01em;
    overflow-wrap: anywhere;
  }
  .tok:not(:has(i)) { padding-left: 10px; }
  .tok i {
    flex: none; width: 26px; height: 26px; border-radius: 30%; display: grid; place-items: center;
    color: #fff; font: 700 10px/1 var(--display); font-style: normal;
  }
  .axis { display: grid; grid-template-columns: auto auto minmax(0, 1fr) 46px; align-items: center; gap: 8px; font-size: 13px; margin-top: 2px; }
  .axis > span:nth-child(3) { justify-self: start; }
  .axpts { text-align: right; }
</style>
