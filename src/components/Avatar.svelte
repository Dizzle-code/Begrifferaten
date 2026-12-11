<script lang="ts">
  import { COLORS, initials } from '../lib/ui/util'
  let {
    name,
    color,
    size = 40,
    dim = false,
    mark = null
  }: { name: string; color: number; size?: number; dim?: boolean; mark?: 'done' | 'host' | null } = $props()
</script>

<span
  class="av"
  class:dim
  style:--c={COLORS[color % COLORS.length]}
  style:--s="{size}px"
  title={name}
  aria-hidden="true"
>
  <span class="in">{initials(name)}</span>
  {#if mark === 'done'}
    <svg class="mk" viewBox="0 0 16 16"><circle cx="8" cy="8" r="8" fill="var(--ok)" /><path d="M4.5 8.2l2.2 2.2 4.6-4.7" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
  {:else if mark === 'host'}
    <svg class="mk" viewBox="0 0 16 16"><circle cx="8" cy="8" r="8" fill="var(--gold)" /><path d="M4 10.5l.8-5 2 2L8 4.5l1.2 3 2-2 .8 5z" fill="#1d1600" /></svg>
  {/if}
</span>

<style>
  .av {
    position: relative; flex: none; display: inline-grid; place-items: center;
    width: var(--s); height: var(--s); border-radius: 32%;
    background: var(--c); color: #fff;
    font: 700 calc(var(--s) * 0.36) / 1 var(--display); letter-spacing: -0.02em;
    transition: opacity 0.3s, filter 0.3s;
  }
  .in { text-shadow: 0 1px 0 rgb(0 0 0 / 0.18); }
  .dim { opacity: 0.4; filter: grayscale(0.8); }
  .mk { position: absolute; right: -4px; bottom: -4px; width: max(14px, calc(var(--s) * 0.42)); height: auto; filter: drop-shadow(0 0 0 2px var(--bg)); }
  .mk circle { stroke: var(--bg); stroke-width: 2px; }
</style>
