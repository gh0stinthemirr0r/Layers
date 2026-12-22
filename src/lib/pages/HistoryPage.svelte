<script lang="ts">
  import HealthTrend from '../components/HealthTrend.svelte';
  import Status from '../components/Status.svelte';
  import { formatDateTime, formatMs, formatSignedMs, statusLabel } from '../format';
  import { telemetry } from '../stores/telemetry.svelte';
  import type { TestStatus } from '../types';

  let picked = $state<string[]>([]);

  let runs = $derived(telemetry.history);
  let pair = $derived.by(() => {
    if (picked.length !== 2) return null;
    // The older run is always the baseline, whatever order they were selected in.
    const [a, b] = picked.map((id) => runs.find((r) => r.id === id));
    if (!a || !b) return null;
    return a.started_at <= b.started_at ? { before: a, after: b } : { before: b, after: a };
  });
  let diff = $derived(
    pair && telemetry.historyDiff?.base_id === pair.before.id && telemetry.historyDiff.compare_id === pair.after.id
      ? telemetry.historyDiff
      : null
  );

  $effect(() => {
    if (pair) void telemetry.compareRuns(pair.before.id, pair.after.id);
  });

  function toggle(id: string) {
    if (picked.includes(id)) picked = picked.filter((p) => p !== id);
    else picked = [...picked, id].slice(-2);
  }

  function signed(value: number): string {
    return value === 0 ? 'No change' : `${value > 0 ? '+' : '−'}${Math.abs(value)}`;
  }

  /** Latency changes under 5 ms are noise, so they are not coloured. */
  function latencyClass(delta: number): string {
    return delta > 5 ? 'worse' : delta < -5 ? 'better' : '';
  }
</script>

<div class="page scroll">
  {#if runs.length === 0}
    <div class="empty">
      <h2>No saved runs</h2>
      <p>Each finished run is saved here, so you can see how this connection changes and compare any two runs.</p>
    </div>
  {:else}
    {#if runs.length > 1}
      <section class="trend">
        <h2>Health score, last {runs.length} runs</h2>
        <HealthTrend {runs} />
      </section>
    {/if}

    {#if pair}
      <section class="compare">
        <div class="compare-head">
          <h2>{formatDateTime(pair.before.started_at)} compared with {formatDateTime(pair.after.started_at)}</h2>
          <button type="button" class="btn" onclick={() => (picked = [])}>Clear comparison</button>
        </div>
        {#if diff}
          <p class="about">
            Health {pair.before.health_score} to {pair.after.health_score}
            <strong class={diff.health_score_delta < 0 ? 'worse' : diff.health_score_delta > 0 ? 'better' : ''}>({signed(diff.health_score_delta)})</strong>
          </p>
          {#if diff.items.length === 0}
            <p class="muted">These runs did not check any of the same layers.</p>
          {:else}
            <table class="data">
              <thead>
                <tr>
                  <th>Layer</th>
                  <th>Before</th>
                  <th>After</th>
                  <th class="r">Latency before</th>
                  <th class="r">Latency after</th>
                  <th class="r">Change</th>
                </tr>
              </thead>
              <tbody>
                {#each [...diff.items].reverse() as item (item.layer)}
                  <tr>
                    <td><strong>{item.layer} {telemetry.layers.find((l) => l.id === item.layer)?.short_name ?? item.name}</strong></td>
                    <td>{statusLabel(item.base_status as TestStatus)}</td>
                    <td>
                      {#if item.status_changed}<Status status={item.compare_status as TestStatus} />{:else}{statusLabel(item.compare_status as TestStatus)}{/if}
                    </td>
                    <td class="r">{item.base_latency_ms > 0 ? formatMs(item.base_latency_ms) : '–'}</td>
                    <td class="r">{item.compare_latency_ms > 0 ? formatMs(item.compare_latency_ms) : '–'}</td>
                    <td class={['r', item.base_latency_ms > 0 && item.compare_latency_ms > 0 && latencyClass(item.latency_delta_ms)]}>
                      {item.base_latency_ms > 0 && item.compare_latency_ms > 0 ? formatSignedMs(item.latency_delta_ms) : '–'}
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          {/if}
        {:else}
          <p class="muted">Comparing…</p>
        {/if}
      </section>
    {/if}

    <section class="runs">
      <div class="compare-head">
        <h2>Saved runs</h2>
        <p class="muted">
          {picked.length === 1 ? 'Select one more run to compare.' : picked.length === 0 && runs.length > 1 ? 'Select two runs to compare them.' : ''}
        </p>
      </div>
      <table class="data">
        <thead>
          <tr>
            <th><span class="sr-only">Compare</span></th>
            <th>Run</th>
            <th>Result</th>
            <th class="r">Health</th>
            <th class="r">Passed</th>
            <th class="r">Warnings</th>
            <th class="r">Failed</th>
            <th class="r">Risk score</th>
            <th class="r">Took</th>
          </tr>
        </thead>
        <tbody>
          {#each runs as run (run.id)}
            <tr class={{ picked: picked.includes(run.id) }}>
              <td class="tick">
                <label>
                  <input
                    type="checkbox"
                    aria-label={`Compare the run from ${formatDateTime(run.started_at)}`}
                    checked={picked.includes(run.id)}
                    onchange={() => toggle(run.id)}
                  />
                </label>
              </td>
              <td>
                <button type="button" class="link" onclick={() => telemetry.openSavedRun(run.id)}>{formatDateTime(run.started_at)}</button>
                {#if run.selected_layers.length < 7}
                  <span class="muted">{run.selected_layers.length === 1 ? 'Layer' : 'Layers'} {run.selected_layers.join(', ')}</span>
                {/if}
              </td>
              <td><Status status={run.overall_status} /></td>
              <td class="r"><strong>{run.health_score}</strong></td>
              <td class="r">{run.passed_count}</td>
              <td class="r">{run.warning_count}</td>
              <td class="r">{run.failed_count}</td>
              <td class="r">{run.risk_score}</td>
              <td class="r">{formatMs(run.duration_ms)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </section>
  {/if}
</div>

<style>
  .page {
    height: 100%;
  }

  section {
    padding: 24px;
  }

  .trend,
  .compare {
    border-bottom: 1px solid var(--line);
  }

  h2 {
    font-size: 17px;
  }

  .compare-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 32px;
    margin-bottom: 10px;
  }

  .about {
    margin: -6px 0 14px;
    color: var(--ink-2);
  }

  strong {
    font-weight: 600;
  }

  .better {
    color: var(--ok);
    font-weight: 600;
  }

  .worse {
    color: var(--bad);
    font-weight: 600;
  }

  .data td.tick {
    width: 40px;
    padding: 0;
  }

  /* The whole cell is the click target, not just the box. */
  .tick label {
    display: grid;
    place-items: center;
    height: 39px;
  }

  input {
    display: block;
    width: 16px;
    height: 16px;
    margin: 0;
    accent-color: var(--ink-2);
  }

  tr.picked {
    background: var(--accent-wash);
  }

  tbody tr:hover:not(.picked) {
    background: var(--surface-2);
  }

  .runs .data td:last-child,
  .runs .data th:last-child {
    padding-right: 8px;
  }

  .link + .muted {
    margin-left: 10px;
  }

  .empty {
    max-width: 60ch;
    padding: 24px;
  }

  .empty h2 {
    font-size: 26px;
  }

  .empty p {
    margin-top: 6px;
    color: var(--ink-2);
    font-size: 14px;
  }
</style>
