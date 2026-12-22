<script lang="ts">
  import { onMount } from 'svelte';
  import { formatMs, isProblem, plural } from '../format';
  import { telemetry } from '../stores/telemetry.svelte';
  import type { TestResult } from '../types';
  import Icon from './Icon.svelte';
  import Status from './Status.svelte';

  let { onmeasure }: { onmeasure: (centres: number[]) => void } = $props();

  let table: HTMLDivElement;
  let body: HTMLDivElement;
  let layers = $derived([...telemetry.layers].sort((a, b) => b.id - a.id));
  let slowest = $derived(Math.max(1, ...telemetry.results.map((r) => r.metrics.latency_ms)));
  let allSelected = $derived(telemetry.selectedLayerIds.length === 7);
  let someSelected = $derived(telemetry.selectedLayerIds.length > 0 && !allSelected);

  onMount(() => {
    const id = telemetry.returnToLayerId;
    telemetry.returnToLayerId = null;
    if (id !== null) body.querySelector<HTMLButtonElement>(`[data-layer="${id}"]`)?.focus({ preventScroll: true });
  });

  function problemNote(result: TestResult): string {
    const problems = result.sub_results.filter((r) => isProblem(r.status));
    if (problems.length === 0) return '';
    const rest = problems.length > 1 ? `, and ${problems.length - 1} more` : '';
    return `Look at: ${problems[0].name}${rest}`;
  }

  /** Skipped checks, such as unplugged adapters, do not count against a layer. */
  function checkCount(result: TestResult) {
    const count = (status: string) => result.sub_results.filter((r) => r.status === status).length;
    const skipped = count('Skipped');
    const ran = result.sub_results.length - skipped;
    const title = `${count('Passed')} of ${plural(ran, 'check')} passed${skipped ? `, ${skipped} skipped` : ''}`;
    return { passed: count('Passed'), ran, title };
  }

  $effect(() => {
    if (layers.length === 0) return;
    const measure = () => {
      // The observer can fire once more while the table is being removed.
      if (!body.isConnected || body.clientHeight === 0) return;
      const top = table.getBoundingClientRect().top;
      onmeasure(
        [...body.children].map((row) => {
          const box = row.getBoundingClientRect();
          return box.top - top + box.height / 2;
        })
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    measure();
    return () => observer.disconnect();
  });
</script>

<div class="table" role="table" aria-label="Results by layer" bind:this={table}>
  <div class="row head" role="row">
    <span role="columnheader">
      <input
        type="checkbox"
        aria-label="Include all layers in the next run"
        checked={allSelected}
        indeterminate={someSelected}
        disabled={telemetry.isRunning}
        onchange={() => telemetry.toggleAllLayers()}
      />
    </span>
    <span role="columnheader">Layer</span>
    <span role="columnheader">Status</span>
    <span role="columnheader">Result</span>
    <span role="columnheader" class="latency-head"><span class="wide">Average latency</span><span class="narrow">Latency</span></span>
    <span role="columnheader" class="checks">Checks</span>
    <span></span>
  </div>

  <div class="body" role="rowgroup" bind:this={body}>
    {#each layers as layer (layer.id)}
      {const result = $derived(telemetry.liveResults[layer.id])}
      {const running = $derived(telemetry.runningLayerIds.includes(layer.id))}
      {const latency = $derived(result?.metrics.latency_ms ?? 0)}
      <div
        class={['row', telemetry.hoveredLayerId === layer.id && 'hovered']}
        role="row"
        tabindex="-1"
        onpointerenter={() => (telemetry.hoveredLayerId = layer.id)}
        onpointerleave={() => (telemetry.hoveredLayerId = null)}
      >
        <span role="cell">
          <input
            type="checkbox"
            aria-label={`Include ${layer.short_name} in the next run`}
            checked={telemetry.selectedLayerIds.includes(layer.id)}
            disabled={telemetry.isRunning}
            onchange={() => telemetry.toggleLayer(layer.id)}
          />
        </span>

        <span role="cell" class="layer">
          <button
            type="button"
            class="open"
            data-layer={layer.id}
            onclick={() => telemetry.focusLayer(layer.id)}
            onfocus={(e) => {
              if (e.currentTarget.matches(':focus-visible')) telemetry.hoveredLayerId = layer.id;
            }}
            onblur={() => (telemetry.hoveredLayerId = null)}
          >
            <span class="number">{layer.id}</span>
            {layer.short_name}
          </button>
          <span class="protocols">{layer.protocols.slice(0, 2).join(', ')}</span>
        </span>

        <span role="cell"><Status status={result?.status} {running} /></span>

        <span role="cell" class="result">
          {#if result}
            {const note = $derived(isProblem(result.status) ? problemNote(result) : '')}
            <span class={['message', note && 'short']} title={result.message}>{result.message}</span>
            {#if note}
              <span class="note">{note}</span>
            {/if}
          {:else}
            <span class="message muted">{layer.description}</span>
          {/if}
        </span>

        <span role="cell" class="latency">
          {#if latency > 0}
            <span class="bar"><i style:width="{Math.max(2, (latency / slowest) * 100)}%"></i></span>
            <span class="num">{formatMs(latency)}</span>
          {:else if result}
            <span class="muted">Not measured</span>
          {/if}
        </span>

        <span role="cell" class="checks num">
          {#if result && result.sub_results.length > 0}
            {const checks = $derived(checkCount(result))}
            <span title={checks.title}>{checks.passed}/{checks.ran}</span>
          {/if}
        </span>

        <span class="chevron"><Icon name="chevron" size={14} /></span>
      </div>
    {/each}
  </div>

  <p class="foot">
    {telemetry.selectedLayerIds.length} of 7 layers selected for the next run
  </p>
</div>

<style>
  .table {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-width: 0;
    container-type: inline-size;
  }

  .row {
    position: relative;
    display: grid;
    grid-template-columns: 16px 146px 100px minmax(0, 1fr) 124px 44px 14px;
    align-items: center;
    gap: 14px;
    padding: 0 20px 0 14px;
  }

  .head {
    flex-shrink: 0;
    height: 36px;
    color: var(--ink-3);
    font-size: 12px;
    font-weight: 600;
  }

  .body {
    display: grid;
    flex: 1;
    grid-template-rows: repeat(7, minmax(58px, 96px));
    align-content: start;
    min-height: 0;
  }

  .foot {
    flex-shrink: 0;
    height: 36px;
    padding: 10px 14px 0;
    color: var(--ink-3);
    font-size: 12px;
  }

  .body .row {
    border-top: 1px solid var(--line);
  }

  .body .row:last-child {
    border-bottom: 1px solid var(--line);
  }

  .row.hovered {
    background: var(--surface-2);
  }

  input {
    display: block;
    position: relative;
    z-index: 1;
    width: 16px;
    height: 16px;
    margin: 0;
    accent-color: var(--ink-2);
  }

  .open {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 0;
    border: 0;
    background: none;
    font: 600 15px/1.3 var(--font-display);
    text-align: left;
    white-space: nowrap;
  }

  /* The whole row opens the layer; the checkbox sits above this. */
  .open::after {
    position: absolute;
    inset: 0;
    content: '';
  }

  .open:focus-visible {
    outline: none;
  }

  .open:focus-visible::after {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .number {
    min-width: 12px;
    color: var(--ink-3);
  }

  .protocols {
    display: block;
    overflow: hidden;
    margin-left: 20px;
    color: var(--ink-3);
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .message {
    display: -webkit-box;
    overflow: hidden;
    color: var(--ink-2);
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  .message.short {
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  .message.muted {
    color: var(--ink-3);
  }

  .note {
    display: block;
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .latency {
    display: grid;
    grid-template-columns: 1fr 58px;
    align-items: center;
    gap: 10px;
  }

  .latency .num {
    text-align: right;
  }

  .latency .muted {
    grid-column: 1 / -1;
    font-size: 12px;
    text-align: right;
  }

  .latency-head,
  .checks {
    text-align: right;
  }

  .bar {
    height: 8px;
  }

  .bar i {
    display: block;
    height: 100%;
    border-radius: 0 4px 4px 0;
    background: var(--data);
  }

  .chevron {
    color: var(--ink-3);
  }

  .narrow {
    display: none;
  }

  @container (max-width: 700px) {
    .wide {
      display: none;
    }
    .narrow {
      display: inline;
    }
    .row {
      grid-template-columns: 16px 132px 92px minmax(0, 1fr) 62px 14px;
      gap: 12px;
      padding-right: 14px;
    }
    .latency {
      grid-template-columns: 1fr;
    }
    .bar,
    .checks {
      display: none;
    }
    .latency-head {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
</style>
