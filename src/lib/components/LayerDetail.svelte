<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { checkFacts, checkHeaders, checkSamples, formatMs, isProblem } from '../format';
  import { telemetry } from '../stores/telemetry.svelte';
  import type { LayerMeta, TestResult } from '../types';
  import Icon from './Icon.svelte';
  import SamplePlot from './SamplePlot.svelte';
  import Status from './Status.svelte';

  let { layer }: { layer: LayerMeta } = $props();

  let result = $derived<TestResult | undefined>(telemetry.liveResults[layer.id]);
  let running = $derived(telemetry.runningLayerIds.includes(layer.id));
  let checks = $derived(result?.sub_results ?? []);
  let slowest = $derived(Math.max(1, ...checks.map((c) => c.metrics.latency_ms)));

  // Short lists show their evidence straight away. In long ones only problems do.
  let toggled = $state<Record<string, boolean>>({});
  const keyOf = (index: number) => `${layer.id}:${index}`;
  function isOpen(check: TestResult, index: number): boolean {
    return toggled[keyOf(index)] ?? (checks.length <= 4 || isProblem(check.status));
  }

  let facts = $derived.by(() => {
    if (!result) return [];
    const m = result.metrics;
    const list = [{ label: 'Took', value: formatMs(m.duration_ms) }];
    if (m.latency_ms > 0) list.push({ label: 'Average latency', value: formatMs(m.latency_ms) });
    if (m.transfer_rate_mb_s > 0) list.push({ label: 'Throughput', value: `${m.transfer_rate_mb_s.toFixed(0)} MB/s` });
    if (layer.id === 3) {
      list.push({ label: 'Jitter', value: formatMs(m.jitter_ms) });
      list.push({ label: 'Packet loss', value: `${m.packet_loss_pct.toFixed(1)}%` });
    }
    list.push({ label: 'Reliability', value: `${m.reliability_pct.toFixed(0)}%` });
    return list;
  });

  let backButton: HTMLButtonElement;
  onMount(async () => {
    // The row that opened this view is gone, so keyboard focus moves here.
    await tick();
    if (document.activeElement === document.body) backButton?.focus({ preventScroll: true });
  });

  function step(by: number) {
    telemetry.focusLayer(layer.id + by);
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape' && !e.defaultPrevented) telemetry.closeLayer();
  }}
/>

<div class="detail scroll">
  <div class="top">
    <button type="button" class="btn quiet back" bind:this={backButton} onclick={() => telemetry.closeLayer()}>
      <Icon name="back" /> All layers
    </button>
    <div class="steps">
      <button type="button" class="btn quiet" aria-label="Layer above" title="Layer above" disabled={layer.id === 7} onclick={() => step(1)}>
        <Icon name="chevronUp" />
      </button>
      <button type="button" class="btn quiet" aria-label="Layer below" title="Layer below" disabled={layer.id === 1} onclick={() => step(-1)}>
        <Icon name="chevronDown" />
      </button>
    </div>
  </div>

  <div class="heading">
    <div>
      <h2><span>{layer.id}</span> {layer.short_name}</h2>
      <p class="about">{layer.description}</p>
    </div>
    <button type="button" class="btn" disabled={telemetry.isRunning} onclick={() => telemetry.runTests([layer.id])}>
      <Icon name="play" size={12} /> Run this layer only
    </button>
  </div>

  {#if result}
    <div class="summary">
      <Status status={result.status} {running} />
      <p>{result.message}</p>
    </div>

    <dl class="facts">
      {#each facts as fact (fact.label)}
        <div>
          <dt>{fact.label}</dt>
          <dd>{fact.value}</dd>
        </div>
      {/each}
    </dl>

    <h3>Checks</h3>
    <ol>
      {#each checks as check, i (i)}
        {const open = $derived(isOpen(check, i))}
        {const samples = $derived(checkSamples(check))}
        {const headers = $derived(checkHeaders(check))}
        {const evidence = $derived(checkFacts(check))}
        {const hasEvidence = $derived(samples.length > 1 || headers.length > 0 || evidence.length > 0)}
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <li
          class={{ hovered: telemetry.hoveredLayerId === layer.id && telemetry.hoveredCheck === i }}
          onpointerenter={() => {
            telemetry.hoveredLayerId = layer.id;
            telemetry.hoveredCheck = i;
          }}
          onpointerleave={() => {
            telemetry.hoveredLayerId = null;
            telemetry.hoveredCheck = null;
          }}
        >
          <button
            type="button"
            class="check"
            aria-expanded={hasEvidence ? open : undefined}
            disabled={!hasEvidence}
            onclick={() => (toggled[keyOf(i)] = !open)}
          >
            <span class="index">{i + 1}</span>
            <span class="name">
              <strong>{check.name}</strong>
              <span class="message">{check.message}</span>
            </span>
            <Status status={check.status} />
            <span class="latency">
              {#if check.metrics.latency_ms > 0}
                <span class="bar"><i style:width="{Math.max(2, (check.metrics.latency_ms / slowest) * 100)}%"></i></span>
                <span class="num">{formatMs(check.metrics.latency_ms)}</span>
              {/if}
            </span>
            <span class={['chevron', open && 'open']}>{#if hasEvidence}<Icon name="chevron" size={14} />{/if}</span>
          </button>

          {#if open && hasEvidence}
            <div class="evidence">
              {#if samples.length > 1}<SamplePlot {samples} />{/if}
              {#if headers.length > 0}
                <ul class="headers">
                  {#each headers as header (header.name)}
                    <li class={{ missing: !header.present }}>
                      <Icon name={header.present ? 'ok' : 'close'} size={12} />
                      <span class="mono">{header.name}</span>
                      <span class="sr-only">{header.present ? 'present' : 'missing'}</span>
                    </li>
                  {/each}
                </ul>
              {/if}
              {#if evidence.length > 0}
                <dl>
                  {#each evidence as fact (fact.label)}
                    <div>
                      <dt>{fact.label}</dt>
                      <dd class={{ mono: fact.mono }}>{fact.value}</dd>
                    </div>
                  {/each}
                </dl>
              {/if}
            </div>
          {/if}
        </li>
      {/each}
    </ol>
  {:else}
    <div class="empty">
      {#if running || (telemetry.isRunning && telemetry.selectedLayerIds.includes(layer.id))}
        <Status running={true} />
      {:else}
        <p>This layer has not been checked yet.</p>
      {/if}
    </div>
  {/if}
</div>

<style>
  .detail {
    height: 100%;
    padding: 12px 24px 24px 16px;
    border-left: 1px solid var(--line);
    container-type: inline-size;
  }

  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .back {
    margin-left: -8px;
    color: var(--ink-2);
  }

  .steps {
    display: flex;
  }

  .heading {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 24px;
    margin-top: 12px;
  }

  h2 {
    font-size: 24px;
  }

  h2 span {
    color: var(--ink-3);
  }

  .about {
    margin-top: 2px;
    color: var(--ink-2);
  }

  .summary {
    display: flex;
    align-items: baseline;
    gap: 14px;
    margin-top: 16px;
    padding: 12px 14px;
    border-radius: var(--r-panel);
    background: var(--surface-2);
  }

  .summary :global(.status svg) {
    align-self: center;
  }

  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: 12px 32px;
    margin-top: 16px;
  }

  dt {
    color: var(--ink-3);
    font-size: 12px;
  }

  .facts dd {
    font: 600 17px/1.35 var(--font-display);
  }

  h3 {
    margin-top: 24px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--line-strong);
    font-size: 14px;
  }

  ol > li {
    border-bottom: 1px solid var(--line);
  }

  ol > li.hovered {
    background: var(--surface-2);
  }

  .check {
    display: grid;
    grid-template-columns: 18px minmax(0, 1fr) 110px 150px 14px;
    align-items: center;
    gap: 14px;
    width: 100%;
    padding: 11px 0;
    border: 0;
    background: none;
    text-align: left;
  }

  .check:disabled {
    cursor: default;
  }

  .index {
    align-self: start;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--ink);
    color: var(--surface);
    font: 600 12px/18px var(--font-display);
    text-align: center;
  }

  li.hovered .index {
    background: var(--data);
  }

  .name strong {
    display: block;
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .message {
    color: var(--ink-2);
    overflow-wrap: anywhere;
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
    transition: transform 0.15s ease-out;
  }

  .chevron.open {
    transform: rotate(90deg);
  }

  .evidence {
    display: flex;
    flex-wrap: wrap;
    gap: 14px 32px;
    padding: 2px 28px 16px 32px;
  }

  .evidence > :global(figure) {
    flex: 0 1 340px;
  }

  .evidence dl {
    display: grid;
    flex: 1 1 300px;
    align-content: start;
    grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
    gap: 10px 24px;
  }

  .evidence dd {
    overflow-wrap: anywhere;
  }

  .headers {
    display: flex;
    flex-basis: 100%;
    flex-wrap: wrap;
    gap: 6px 20px;
  }

  .headers li {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--ok);
  }

  .headers li .mono {
    color: var(--ink-2);
  }

  .headers li.missing,
  .headers li.missing .mono {
    color: var(--warn);
  }

  .empty {
    margin-top: 24px;
    padding-top: 24px;
    border-top: 1px solid var(--line);
    color: var(--ink-2);
  }

  @container (max-width: 620px) {
    .check {
      grid-template-columns: 18px minmax(0, 1fr) 100px 60px 14px;
      gap: 12px;
    }
    .check .latency {
      grid-template-columns: 1fr;
    }
    .check .bar {
      display: none;
    }
  }
</style>
