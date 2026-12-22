<script lang="ts">
  import { formatMs } from '../format';

  /** Round-trip time of each ping reply, in the order the packets were sent. */
  let { samples }: { samples: number[] } = $props();

  const HEIGHT = 84;
  const PAD = { top: 12, right: 14, bottom: 20, left: 44 };

  let width = $state(0);
  let active = $state<number | null>(null);

  let ceiling = $derived.by(() => {
    const max = Math.max(...samples, 1);
    const unit = 10 ** Math.floor(Math.log10(max));
    return [1, 2, 5, 10].map((n) => n * unit).find((n) => n >= max) ?? max;
  });
  let points = $derived(
    samples.map((value, i) => ({
      value,
      x: PAD.left + (i / (samples.length - 1)) * Math.max(0, width - PAD.left - PAD.right),
      y: PAD.top + (1 - value / ceiling) * (HEIGHT - PAD.top - PAD.bottom),
    }))
  );

  function onmove(e: PointerEvent) {
    const x = e.clientX - (e.currentTarget as Element).getBoundingClientRect().left;
    active = points.reduce((best, p, i) => (Math.abs(p.x - x) < Math.abs(points[best].x - x) ? i : best), 0);
  }
</script>

<figure bind:clientWidth={width}>
  <figcaption>Round-trip time of each reply</figcaption>
  {#if width > 0}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <svg
      {width}
      height={HEIGHT}
      role="img"
      aria-label={`Round-trip times: ${samples.map(formatMs).join(', ')}`}
      onpointermove={onmove}
      onpointerleave={() => (active = null)}
    >
      {#each [0, ceiling] as tick (tick)}
        {const y = $derived(PAD.top + (1 - tick / ceiling) * (HEIGHT - PAD.top - PAD.bottom))}
        <line class="grid" x1={PAD.left} x2={width - PAD.right} y1={y} y2={y} />
        <text class="tick" x={PAD.left - 8} y={y + 4} text-anchor="end">{tick} ms</text>
      {/each}
      {#if active !== null}
        <line class="cross" x1={points[active].x} x2={points[active].x} y1={PAD.top} y2={HEIGHT - PAD.bottom} />
      {/if}
      <polyline points={points.map((p) => `${p.x},${p.y}`).join(' ')} />
      {#each points as p, i (i)}
        <circle cx={p.x} cy={p.y} r={active === i ? 5 : 4} />
        <text class="tick" x={p.x} y={HEIGHT - 4} text-anchor="middle">{i + 1}</text>
      {/each}
    </svg>
    {#if active !== null}
      <div class="tip" style:left="{Math.min(width - 110, Math.max(0, points[active].x - 50))}px">
        <strong>{formatMs(points[active].value)}</strong> reply {active + 1}
      </div>
    {/if}
  {/if}
</figure>

<style>
  figure {
    position: relative;
    margin: 0;
  }
  figcaption {
    color: var(--ink-3);
    font-size: 12px;
  }
  svg {
    display: block;
  }
  .grid {
    stroke: var(--line);
  }
  .cross {
    stroke: var(--line-strong);
  }
  .tick {
    fill: var(--ink-3);
    font-size: 12px;
  }
  polyline {
    fill: none;
    stroke: var(--data);
    stroke-width: 2;
    stroke-linejoin: round;
  }
  circle {
    fill: var(--data);
    stroke: var(--surface);
    stroke-width: 2;
  }
  .tip {
    position: absolute;
    top: -8px;
    padding: 3px 8px;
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
  }
</style>
