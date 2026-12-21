<script lang="ts">
  import { telemetry } from '../stores/telemetry.svelte';

  let wavePath = $derived.by(() => {
    const pts = telemetry.latencySeries;
    if (pts.length < 2) return '';
    const w = 180;
    const h = 22;
    const max = Math.max(...pts, 10);
    return pts
      .map((v, i) => {
        const x = (i / (pts.length - 1)) * w;
        const y = h - 2 - (v / max) * (h - 4);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  });

  let latestLatency = $derived(
    telemetry.latencySeries.length > 0
      ? telemetry.latencySeries[telemetry.latencySeries.length - 1]
      : null
  );
</script>

<div class={['ticker glass-panel', telemetry.tickerExpanded && 'expanded']}>
  {#if telemetry.tickerExpanded}
    <div class="log-pane scroll-area mono">
      {#each telemetry.logs.slice(0, 28) as entry (entry.id)}
        <div class="log-row {entry.level}">
          <span class="ts">{entry.timestamp.slice(11, 19)}</span>
          {#if entry.layer}
            <span class="lyr">L{entry.layer}</span>
          {/if}
          <span class="msg">{entry.message}</span>
        </div>
      {/each}
    </div>
  {/if}

  <div class="ticker-bar">
    <div class="status-group">
      <span class={['pulse-dot', telemetry.isRunning && 'live']}></span>
      <span class="banner mono">{telemetry.statusBanner}</span>
    </div>

    <div class="wave-group">
      <svg viewBox="0 0 180 22" width="160" height="22" preserveAspectRatio="none">
        <line x1="0" y1="11" x2="180" y2="11" stroke="rgba(148,163,184,0.14)" stroke-dasharray="3 3" />
        {#if wavePath}
          <polyline
            fill="none"
            stroke="#22d3ee"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            points={wavePath}
          />
        {/if}
      </svg>
      <span class="lat-readout mono">
        {latestLatency !== null ? `${latestLatency.toFixed(1)} ms` : '0.0 ms'}
      </span>
      <button
        type="button"
        class="expand-btn"
        onclick={() => (telemetry.tickerExpanded = !telemetry.tickerExpanded)}
      >
        {telemetry.tickerExpanded ? 'Hide Log' : `Log (${telemetry.logs.length})`}
      </button>
    </div>
  </div>
</div>

<style>
  .ticker {
    position: fixed;
    left: 14px;
    right: 14px;
    bottom: 12px;
    border-radius: 13px;
    z-index: 28;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .ticker-bar {
    height: 42px;
    padding: 0 14px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
  }

  .status-group {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .pulse-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #34d399;
    flex-shrink: 0;
  }
  .pulse-dot.live {
    background: #22d3ee;
    animation: pulse-dot 0.7s infinite;
  }
  .banner {
    font-size: 11px;
    color: var(--text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .wave-group {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-shrink: 0;
  }
  .lat-readout {
    font-size: 11px;
    font-weight: 700;
    color: #67e8f9;
    min-width: 58px;
    text-align: right;
  }
  .expand-btn {
    border: 1px solid rgba(148, 163, 184, 0.22);
    background: rgba(15, 23, 42, 0.6);
    padding: 4px 10px;
    border-radius: 7px;
    font-size: 10.5px;
    font-weight: 600;
    color: var(--text-secondary);
    cursor: pointer;
  }
  .expand-btn:hover { color: #fff; border-color: rgba(34, 211, 238, 0.45); }

  .log-pane {
    height: 158px;
    padding: 8px 14px;
    border-bottom: 1px solid rgba(148, 163, 184, 0.12);
    background: rgba(3, 6, 14, 0.8);
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 10.5px;
  }
  .log-row { display: flex; gap: 8px; color: var(--text-secondary); }
  .log-row.warn { color: #fde68a; }
  .log-row.error { color: #fda4af; }
  .ts { color: var(--text-muted); flex-shrink: 0; }
  .lyr { color: #67e8f9; font-weight: 700; flex-shrink: 0; }
  .msg { word-break: break-word; }
</style>
