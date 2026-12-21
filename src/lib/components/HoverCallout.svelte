<script lang="ts">
  import { telemetry } from '../stores/telemetry.svelte';

  let entity = $derived(telemetry.hoveredEntity);
  let left = $derived(entity ? Math.min(window.innerWidth - 260, entity.screenX + 16) : 0);
  let top = $derived(entity ? Math.max(82, entity.screenY - 12) : 0);
</script>

{#if entity}
  <div
    class="callout glass-panel"
    style="left: {left}px; top: {top}px; --hc: {entity.color}"
  >
    <div class="c-head">
      <span class="dot"></span>
      <span class="c-title">{entity.title}</span>
      {#if entity.metric}
        <span class="c-metric mono">{entity.metric}</span>
      {/if}
    </div>
    <div class="c-sub">{entity.subtitle}</div>
  </div>
{/if}

<style>
  .callout {
    position: fixed;
    z-index: 40;
    pointer-events: none;
    padding: 8px 12px;
    border-radius: 10px;
    min-width: 170px;
    max-width: 270px;
    border-color: color-mix(in srgb, var(--hc) 55%, transparent);
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55), 0 0 18px color-mix(in srgb, var(--hc) 25%, transparent);
  }
  .c-head {
    display: flex;
    align-items: center;
    gap: 7px;
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--hc);
    box-shadow: 0 0 8px var(--hc);
    flex-shrink: 0;
  }
  .c-title {
    font-size: 12px;
    font-weight: 700;
    color: #f8fafc;
    flex: 1;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .c-metric {
    font-size: 10px;
    color: var(--hc);
    font-weight: 700;
  }
  .c-sub {
    margin-top: 3px;
    font-size: 10.5px;
    color: var(--text-secondary);
    line-height: 1.35;
  }
</style>
