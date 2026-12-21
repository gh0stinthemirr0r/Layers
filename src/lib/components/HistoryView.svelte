<script lang="ts">
  import { telemetry } from '../stores/telemetry.svelte';

  let baseId = $state('');
  let compareId = $state('');

  function runDiff() {
    if (baseId && compareId && baseId !== compareId) {
      telemetry.diffHistory(baseId, compareId);
    }
  }
</script>

<div class="history-view">
  {#if telemetry.history.length === 0}
    <p class="empty">No saved runs yet. Complete a diagnostic sweep to populate history and enable run-to-run diffing.</p>
  {:else}
    {#if telemetry.history.length >= 2}
      <div class="diff-controls">
        <select bind:value={baseId}>
          <option value="">Baseline run...</option>
          {#each telemetry.history as h}
            <option value={h.id}>{h.id} ({h.health_score})</option>
          {/each}
        </select>
        <select bind:value={compareId}>
          <option value="">Compare run...</option>
          {#each telemetry.history as h}
            <option value={h.id}>{h.id} ({h.health_score})</option>
          {/each}
        </select>
        <button type="button" onclick={runDiff} disabled={!baseId || !compareId || baseId === compareId}>
          Diff
        </button>
      </div>
    {/if}

    {#if telemetry.historyDiff}
      <div class="diff-card">
        <div class="diff-head mono">
          <span>HEALTH DELTA</span>
          <span class={[telemetry.historyDiff.health_score_delta >= 0 ? 'pos' : 'neg']}>
            {telemetry.historyDiff.health_score_delta >= 0 ? '+' : ''}{telemetry.historyDiff.health_score_delta} pts
          </span>
        </div>
        {#each telemetry.historyDiff.items as item}
          <div class="diff-row">
            <span class="mono">L{item.layer}</span>
            <span class="d-name">{item.base_status} → {item.compare_status}</span>
            <span class={['mono d-lat', item.latency_delta_ms > 5 && 'neg', item.latency_delta_ms < -5 && 'pos']}>
              {item.latency_delta_ms >= 0 ? '+' : ''}{item.latency_delta_ms.toFixed(1)} ms
            </span>
          </div>
        {/each}
      </div>
    {/if}

    <div class="hist-list">
      {#each telemetry.history as h}
        <button type="button" class="hist-item" onclick={() => telemetry.loadHistoryRun(h.id)}>
          <div class="h-top">
            <span class="mono h-id">{h.id}</span>
            <span class="status-pill {h.overall_status.toLowerCase()}">{h.overall_status}</span>
          </div>
          <div class="h-bot mono">
            <span>Health {h.health_score}/100</span>
            <span>{Math.round(h.duration_ms)} ms</span>
            <span>Risk {h.risk_score}</span>
          </div>
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .history-view { display: flex; flex-direction: column; gap: 10px; }
  .empty { font-size: 11.5px; color: var(--text-muted); line-height: 1.5; margin: 12px 0; }
  .diff-controls { display: grid; grid-template-columns: 1fr 1fr auto; gap: 6px; }
  .diff-controls select {
    background: rgba(6, 10, 20, 0.78);
    border: 1px solid rgba(148, 163, 184, 0.22);
    border-radius: 7px;
    padding: 5px 6px;
    font-size: 10px;
    color: var(--text-primary);
  }
  .diff-controls button {
    border: 1px solid rgba(34, 211, 238, 0.45);
    background: rgba(34, 211, 238, 0.16);
    border-radius: 7px;
    padding: 5px 10px;
    font-size: 10.5px;
    font-weight: 700;
    cursor: pointer;
  }
  .diff-controls button:disabled { opacity: 0.4; cursor: not-allowed; }

  .diff-card {
    padding: 10px;
    border-radius: 10px;
    background: rgba(15, 23, 42, 0.75);
    border: 1px solid rgba(34, 211, 238, 0.28);
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .diff-head { display: flex; justify-content: space-between; font-size: 10.5px; font-weight: 700; }
  .diff-row { display: flex; justify-content: space-between; font-size: 10.5px; color: var(--text-secondary); }
  .pos { color: #34d399; }
  .neg { color: #fb7185; }

  .hist-list { display: flex; flex-direction: column; gap: 7px; }
  .hist-item {
    text-align: left;
    padding: 9px 10px;
    border-radius: 10px;
    background: rgba(8, 13, 25, 0.65);
    border: 1px solid rgba(148, 163, 184, 0.14);
    cursor: pointer;
  }
  .hist-item:hover { border-color: rgba(34, 211, 238, 0.45); }
  .h-top { display: flex; justify-content: space-between; align-items: center; }
  .h-id { font-size: 11px; font-weight: 700; color: #e2e8f0; }
  .h-bot { display: flex; gap: 10px; margin-top: 5px; font-size: 10px; color: var(--text-muted); }
</style>
