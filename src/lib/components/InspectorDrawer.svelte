<script lang="ts">
  import { telemetry } from '../stores/telemetry.svelte';
  import type { DrawerTab } from '../types';
  import LayerDetailView from './LayerDetailView.svelte';
  import SecurityView from './SecurityView.svelte';
  import HistoryView from './HistoryView.svelte';
  import ConfigView from './ConfigView.svelte';
  import ExportView from './ExportView.svelte';

  const tabs: { id: DrawerTab; label: string }[] = [
    { id: 'detail', label: 'Layer' },
    { id: 'security', label: 'Security' },
    { id: 'history', label: 'History' },
    { id: 'config', label: 'Config' },
    { id: 'export', label: 'Export' },
  ];
</script>

{#if telemetry.drawerOpen}
  <aside class="inspector glass-panel">
    <div class="tabs" role="tablist">
      {#each tabs as t}
        <button
          type="button"
          class={['tab-btn', telemetry.activeTab === t.id && 'active']}
          onclick={() => (telemetry.activeTab = t.id)}
        >
          {t.label}
        </button>
      {/each}
    </div>

    {#if telemetry.errorText}
      <div class="err-banner">{telemetry.errorText}</div>
    {/if}

    <div class="drawer-body scroll-area">
      {#if telemetry.activeTab === 'detail'}
        <LayerDetailView />
      {:else if telemetry.activeTab === 'security'}
        <SecurityView />
      {:else if telemetry.activeTab === 'history'}
        <HistoryView />
      {:else if telemetry.activeTab === 'config'}
        <ConfigView />
      {:else}
        <ExportView />
      {/if}
    </div>
  </aside>
{/if}

<style>
  .inspector {
    position: fixed;
    top: 84px;
    right: 14px;
    bottom: 66px;
    width: 356px;
    border-radius: 16px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    z-index: 25;
  }

  .tabs {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    padding: 8px 8px 0;
    gap: 4px;
    border-bottom: 1px solid rgba(148, 163, 184, 0.12);
  }

  .tab-btn {
    border: none;
    background: transparent;
    padding: 8px 2px 9px;
    font-size: 11px;
    font-weight: 600;
    color: var(--text-muted);
    cursor: pointer;
    border-bottom: 2px solid transparent;
    transition: all 0.18s ease;
  }
  .tab-btn:hover { color: var(--text-primary); }
  .tab-btn.active {
    color: var(--accent-cyan);
    border-bottom-color: var(--accent-cyan);
  }

  .err-banner {
    margin: 8px 12px 0;
    padding: 7px 10px;
    border-radius: 8px;
    font-size: 11px;
    color: #fecdd3;
    background: rgba(244, 63, 94, 0.18);
    border: 1px solid rgba(251, 113, 133, 0.38);
  }

  .drawer-body {
    flex: 1;
    padding: 12px;
  }
</style>
