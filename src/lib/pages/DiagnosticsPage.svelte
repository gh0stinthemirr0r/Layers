<script lang="ts">
  import LayerDetail from '../components/LayerDetail.svelte';
  import LayerTable from '../components/LayerTable.svelte';
  import StackDiagram from '../components/StackDiagram.svelte';
  import { formatDateTime, formatMs, formatTime, plural, summarize } from '../format';
  import { telemetry } from '../stores/telemetry.svelte';

  let rows = $state.raw<number[]>([]);
  let diagramAvailable = $state(true);

  let run = $derived(telemetry.currentRun);
  let verdict = $derived.by(() => {
    if (telemetry.isRunning) {
      return {
        title: `Checking ${plural(telemetry.totalToRun, 'layer')}`,
        detail: `${telemetry.completedCount} finished so far.`,
      };
    }
    if (telemetry.wasCancelled) {
      return {
        title: 'Run cancelled',
        detail: `${telemetry.completedCount} of ${plural(telemetry.totalToRun, 'layer')} finished before it stopped.`,
      };
    }
    if (run) return summarize(run.results, telemetry.layers);
    return {
      title: 'No results yet',
      detail: 'Run diagnostics to check each layer of this computer’s network connection, from the cable up to web requests.',
    };
  });
</script>

<div class="page">
  <section class="verdict" aria-live="polite">
    <div class="words">
      <h2>{verdict.title}</h2>
      <p>
        {verdict.detail}
        {#if telemetry.viewingSaved && telemetry.history[0]}
          This is a saved run.
          <button type="button" class="link" onclick={() => telemetry.openSavedRun(telemetry.history[0].id)}>Show latest run</button>
        {/if}
      </p>
    </div>
    {#if run && !telemetry.isRunning}
      <dl>
        <div>
          <dt>Health</dt>
          <dd>{run.health_score}<small>/100</small></dd>
        </div>
        {#if run.security}
          <div>
            <dt>Security grade</dt>
            <dd>{run.security.grade}</dd>
          </div>
        {/if}
        <div>
          <dt>Took</dt>
          <dd>{formatMs(run.duration_ms)}</dd>
        </div>
        <div>
          <dt>Started</dt>
          <dd>{telemetry.viewingSaved ? formatDateTime(run.started_at) : formatTime(run.started_at)}</dd>
        </div>
      </dl>
    {/if}
  </section>

  <section class={['bench', !diagramAvailable && 'no-diagram']}>
    {#if diagramAvailable}
      <StackDiagram {rows} onunavailable={() => (diagramAvailable = false)} />
    {/if}
    {#if telemetry.focusedLayer}
      <LayerDetail layer={telemetry.focusedLayer} />
    {:else}
      <LayerTable onmeasure={(centres) => (rows = centres)} />
    {/if}
  </section>
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .verdict {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 32px;
    flex-shrink: 0;
    min-height: 92px;
    padding: 12px 24px;
    border-bottom: 1px solid var(--line);
  }

  h2 {
    font-size: 26px;
    font-weight: 600;
  }

  .words p {
    max-width: 72ch;
    margin-top: 4px;
    color: var(--ink-2);
    font-size: 14px;
  }

  dl {
    display: flex;
    gap: 32px;
  }

  dt {
    color: var(--ink-3);
    font-size: 12px;
    white-space: nowrap;
  }

  dd {
    margin-top: 2px;
    font: 600 18px/1.3 var(--font-display);
    white-space: nowrap;
  }

  small {
    color: var(--ink-3);
    font-size: 13px;
    font-weight: 400;
  }

  .bench {
    display: grid;
    flex: 1;
    grid-template-rows: minmax(0, 1fr);
    grid-template-columns: clamp(300px, 32%, 460px) minmax(0, 1fr);
    min-height: 0;
    overflow: hidden;
  }

  .bench.no-diagram {
    grid-template-columns: minmax(0, 1fr);
  }

  @media (max-width: 860px) {
    .bench {
      grid-template-columns: minmax(0, 1fr);
    }
    .bench > :global(.diagram) {
      display: none;
    }
    dl {
      gap: 16px;
    }
  }
</style>
