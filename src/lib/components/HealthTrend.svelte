<script lang="ts">
  import { formatDateTime } from '../format';
  import type { HistorySummary } from '../types';
  import Status from './Status.svelte';

  let { runs }: { runs: HistorySummary[] } = $props();

  const HEIGHT = 172;
  const PAD = { top: 14, right: 40, bottom: 24, left: 34 };
  const TICKS = [0, 50, 100];

  let width = $state(0);
  let active = $state<number | null>(null);

  let points = $derived.by(() => {
    const ordered = [...runs].reverse();
    const span = Math.max(0, width - PAD.left - PAD.right);
    return ordered.map((run, i) => ({
      run,
      x: PAD.left + (ordered.length === 1 ? 0 : (i / (ordered.length - 1)) * span),
      y: yOf(run.health_score),
    }));
  });
  let last = $derived(points[points.length - 1]);

  function yOf(score: number): number {
    return PAD.top + (1 - score / 100) * (HEIGHT - PAD.top - PAD.bottom);
  }

  function onmove(e: PointerEvent) {
    const x = e.clientX - (e.currentTarget as Element).getBoundingClientRect().left;
    active = points.reduce((best, p, i) => (Math.abs(p.x - x) < Math.abs(points[best].x - x) ? i : best), 0);
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const from = active ?? points.length - 1;
    active = Math.max(0, Math.min(points.length - 1, from + (e.key === 'ArrowRight' ? 1 : -1)));
  }
</script>

<div class="chart" bind:clientWidth={width}>
  {#if width > 0 && last}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <svg
      {width}
      height={HEIGHT}
      role="img"
      tabindex="0"
      aria-label={`Health score over the last ${runs.length} runs, now ${last.run.health_score} out of 100. The table below lists every value.`}
      onpointermove={onmove}
      onpointerleave={() => (active = null)}
      onblur={() => (active = null)}
      {onkeydown}
    >
      {#each TICKS as tick (tick)}
        <line class="grid" x1={PAD.left} x2={width - PAD.right} y1={yOf(tick)} y2={yOf(tick)} />
        <text x={PAD.left - 10} y={yOf(tick) + 4} text-anchor="end">{tick}</text>
      {/each}
      <text x={PAD.left} y={HEIGHT - 4}>{formatDateTime(points[0].run.started_at)}</text>
      <text x={width - PAD.right} y={HEIGHT - 4} text-anchor="end">{formatDateTime(last.run.started_at)}</text>

      {#if active !== null && points[active]}
        <line class="cross" x1={points[active].x} x2={points[active].x} y1={PAD.top} y2={HEIGHT - PAD.bottom} />
      {/if}
      <polyline points={points.map((p) => `${p.x},${p.y}`).join(' ')} />
      <circle cx={last.x} cy={last.y} r="4.5" />
      <text class="value" x={last.x + 10} y={last.y + 5}>{last.run.health_score}</text>
      {#if active !== null && points[active]}
        <circle cx={points[active].x} cy={points[active].y} r="5" />
      {/if}
    </svg>
    {#if active !== null && points[active]}
      {const point = $derived(points[active])}
      <div class="tip" style:left="{Math.min(width - 180, Math.max(0, point.x + 14))}px">
        <strong>{point.run.health_score}</strong> of 100
        <div>{formatDateTime(point.run.started_at)}</div>
        <Status status={point.run.overall_status} />
      </div>
    {/if}
  {/if}
</div>

<style>
  .chart {
    position: relative;
    margin-top: 10px;
  }
  svg {
    display: block;
  }
  text {
    fill: var(--ink-3);
    font-size: 12px;
  }
  text.value {
    fill: var(--ink);
    font: 600 15px var(--font-display);
  }
  .grid {
    stroke: var(--line);
  }
  .cross {
    stroke: var(--line-strong);
  }
  polyline {
    fill: none;
    stroke: var(--data);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  circle {
    fill: var(--data);
    stroke: var(--surface);
    stroke-width: 2;
  }
  .tip {
    position: absolute;
    top: 0;
    padding: 8px 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-control);
    background: var(--surface);
    box-shadow: var(--shadow-pop);
    color: var(--ink-2);
    font-size: 12px;
    white-space: nowrap;
    pointer-events: none;
  }
  .tip strong {
    color: var(--ink);
    font: 600 16px var(--font-display);
  }
</style>
