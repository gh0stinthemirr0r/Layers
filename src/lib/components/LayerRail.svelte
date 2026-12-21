<script lang="ts">
  import { telemetry } from '../stores/telemetry.svelte';

  // Display L7 at top down to L1 at bottom (canonical OSI stack order)
  let stackLayers = $derived([...telemetry.layers].sort((a, b) => b.id - a.id));
  function isSelected(id: number): boolean {
    return telemetry.selectedLayerIds.includes(id);
  }
  function isFocused(id: number): boolean {
    return telemetry.focusedLayerId === id;
  }
  function isRunning(id: number): boolean {
    return telemetry.runningLayerIds.includes(id);
  }
</script>

<aside class="layer-rail glass-panel">
  <div class="rail-header">
    <span class="rail-title">OSI STACK</span>
    <div class="rail-actions">
      <button type="button" onclick={() => telemetry.selectAll()}>All</button>
      <button type="button" onclick={() => telemetry.clearSelection()}>None</button>
    </div>
  </div>

  <div class="rail-list scroll-area">
    {#each stackLayers as layer (layer.id)}
      <div
        class={[
          'layer-card',
          isSelected(layer.id) && 'selected',
          isFocused(layer.id) && 'focused',
          isRunning(layer.id) && 'running',
        ]}
        style="--layer-color: {layer.color}"
        role="button"
        tabindex="0"
        onmouseenter={() => (telemetry.hoveredLayerFromUI = layer.id)}
        onmouseleave={() => (telemetry.hoveredLayerFromUI = null)}
        onclick={() => telemetry.focusLayer(isFocused(layer.id) ? null : layer.id)}
        onkeydown={(e) => e.key === 'Enter' && telemetry.focusLayer(isFocused(layer.id) ? null : layer.id)}
      >
        <div class="card-top">
          <button
            type="button"
            class={['check-toggle', isSelected(layer.id) && 'checked']}
            aria-label={`Toggle Layer ${layer.id}`}
            onclick={(e) => {
              e.stopPropagation();
              telemetry.toggleLayer(layer.id);
            }}
          >
            {#if isSelected(layer.id)}
              <span>✓</span>
            {/if}
          </button>

          <span class="code mono">{layer.code}</span>
          <span class="name">{layer.short_name}</span>

          {#if isRunning(layer.id)}
            <span class="run-dot"></span>
          {:else if telemetry.liveResults[layer.id]}
            <span class="status-pill {telemetry.liveResults[layer.id].status.toLowerCase()}">{telemetry.liveResults[layer.id].status}</span>
          {/if}
        </div>

        <div class="card-bottom">
          <span class="proto mono">{layer.protocols.slice(0, 2).join(' · ')}</span>
          {#if telemetry.liveResults[layer.id] && (telemetry.liveResults[layer.id].metrics.latency_ms > 0 || telemetry.liveResults[layer.id].metrics.duration_ms > 0)}
            <span class="metric mono">
              {telemetry.liveResults[layer.id].metrics.latency_ms > 0
                ? `${telemetry.liveResults[layer.id].metrics.latency_ms.toFixed(1)} ms`
                : `${telemetry.liveResults[layer.id].metrics.duration_ms.toFixed(0)} ms`}
            </span>
          {/if}
        </div>
      </div>
    {/each}
  </div>
</aside>

<style>
  .layer-rail {
    position: fixed;
    top: 84px;
    left: 14px;
    bottom: 66px;
    width: 248px;
    border-radius: 16px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    z-index: 25;
  }

  .rail-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 14px 10px;
    border-bottom: 1px solid rgba(148, 163, 184, 0.12);
  }

  .rail-title {
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.14em;
    color: var(--text-secondary);
  }

  .rail-actions {
    display: flex;
    gap: 6px;
  }
  .rail-actions button {
    border: 1px solid rgba(148, 163, 184, 0.16);
    background: rgba(15, 23, 42, 0.5);
    padding: 2px 8px;
    border-radius: 6px;
    font-size: 10px;
    font-weight: 600;
    color: var(--text-secondary);
    cursor: pointer;
  }
  .rail-actions button:hover {
    color: #fff;
    border-color: rgba(56, 189, 248, 0.45);
  }

  .rail-list {
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex: 1;
  }

  .layer-card {
    border-radius: 11px;
    padding: 9px 10px;
    border: 1px solid rgba(148, 163, 184, 0.12);
    background: rgba(10, 16, 30, 0.58);
    cursor: pointer;
    transition: all 0.18s ease;
    position: relative;
    overflow: hidden;
  }
  .layer-card::before {
    content: '';
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 3px;
    background: var(--layer-color);
    opacity: 0.3;
    transition: opacity 0.2s ease;
  }
  .layer-card:hover {
    border-color: color-mix(in srgb, var(--layer-color) 55%, transparent);
    background: rgba(15, 24, 44, 0.78);
  }
  .layer-card:hover::before,
  .layer-card.selected::before,
  .layer-card.focused::before {
    opacity: 1;
  }
  .layer-card.focused {
    border-color: color-mix(in srgb, var(--layer-color) 85%, transparent);
    box-shadow: 0 0 22px color-mix(in srgb, var(--layer-color) 22%, transparent);
    background: color-mix(in srgb, var(--layer-color) 11%, rgba(9, 14, 26, 0.9));
  }
  .layer-card.running {
    border-color: var(--layer-color);
    box-shadow: 0 0 24px color-mix(in srgb, var(--layer-color) 32%, transparent);
  }

  .card-top {
    display: flex;
    align-items: center;
    gap: 7px;
  }

  .check-toggle {
    width: 16px;
    height: 16px;
    border-radius: 5px;
    border: 1px solid rgba(148, 163, 184, 0.36);
    background: transparent;
    display: grid;
    place-items: center;
    font-size: 10px;
    font-weight: 900;
    color: #050a14;
    padding: 0;
    cursor: pointer;
    flex-shrink: 0;
  }
  .check-toggle.checked {
    background: var(--layer-color);
    border-color: var(--layer-color);
  }

  .code {
    font-size: 11px;
    font-weight: 700;
    color: var(--layer-color);
  }

  .name {
    font-size: 12.5px;
    font-weight: 600;
    color: var(--text-primary);
    flex: 1;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .run-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--layer-color);
    box-shadow: 0 0 10px var(--layer-color);
    animation: pulse-dot 0.65s infinite;
  }

  .card-bottom {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-top: 6px;
    padding-left: 23px;
  }

  .proto {
    font-size: 10px;
    color: var(--text-muted);
  }

  .metric {
    font-size: 10px;
    font-weight: 600;
    color: var(--text-secondary);
  }
</style>
