<script lang="ts">
  import { telemetry } from '../stores/telemetry.svelte';
  import type { ViewMode } from '../types';

  interface Props {
    onResetCamera: () => void;
  }

  let { onResetCamera }: Props = $props();

  const viewModes: { id: ViewMode; label: string }[] = [
    { id: 'stack', label: 'Stack' },
    { id: 'exploded', label: 'Exploded' },
    { id: 'topology', label: 'Topology' },
  ];

  let scoreColor = $derived(
    telemetry.healthScore >= 85
      ? '#34d399'
      : telemetry.healthScore >= 60
      ? '#fbbf24'
      : telemetry.healthScore > 0
      ? '#fb7185'
      : '#38bdf8'
  );

  let ringDash = $derived.by(() => {
    const circ = 2 * Math.PI * 16;
    const pct = Math.max(0, Math.min(100, telemetry.healthScore)) / 100;
    return `${circ * pct} ${circ}`;
  });
</script>

<header class="topbar glass-panel">
  <div class="brand">
    <div class="logo-mark" aria-hidden="true">
      <svg viewBox="0 0 28 28" width="24" height="24">
        <polygon points="14,3 25,8 14,13 3,8" fill="#a78bfa" fill-opacity="0.7" stroke="#c4b5fd" stroke-width="1.2" />
        <polygon points="14,9 25,14 14,19 3,14" fill="#22d3ee" fill-opacity="0.65" stroke="#67e8f9" stroke-width="1.2" />
        <polygon points="14,15 25,20 14,25 3,20" fill="#ff4d94" fill-opacity="0.65" stroke="#ff85b7" stroke-width="1.2" />
      </svg>
    </div>
    <div class="brand-text">
      <div class="brand-title">LAYERS <span class="ver mono">v2.0</span></div>
      <div class="brand-sub mono">
        <span class={['beacon', telemetry.isRunning && 'active']}></span>
        {telemetry.hostname} · OSI TELEMETRY
      </div>
    </div>
  </div>

  <div class="mode-switch" role="tablist" aria-label="3D view mode">
    {#each viewModes as m}
      <button
        type="button"
        class={['mode-btn', telemetry.viewMode === m.id && 'active']}
        onclick={() => (telemetry.viewMode = m.id)}
      >
        {m.label}
      </button>
    {/each}
  </div>

  <div class="actions">
    <div class="health-chip" title="Composite OSI & Security Health Score">
      <svg viewBox="0 0 40 40" width="32" height="32">
        <circle cx="20" cy="20" r="16" fill="none" stroke="rgba(148,163,184,0.18)" stroke-width="3.2" />
        <circle
          cx="20"
          cy="20"
          r="16"
          fill="none"
          stroke={scoreColor}
          stroke-width="3.2"
          stroke-linecap="round"
          stroke-dasharray={ringDash}
          transform="rotate(-90 20 20)"
        />
      </svg>
      <div class="health-meta">
        <span class="health-val mono" style="color: {scoreColor}">
          {telemetry.healthScore > 0 ? telemetry.healthScore : '--'}
        </span>
        <span class="health-lbl">HEALTH</span>
      </div>
    </div>

    <div class="toggles">
      <button
        type="button"
        class={['icon-btn', telemetry.autoOrbit && 'active']}
        title="Toggle Auto-Orbit"
        onclick={() => (telemetry.autoOrbit = !telemetry.autoOrbit)}
      >
        Orbit
      </button>
      <button
        type="button"
        class={['icon-btn', telemetry.bloomEnabled && 'active']}
        title="Toggle Bloom Post-Processing"
        onclick={() => (telemetry.bloomEnabled = !telemetry.bloomEnabled)}
      >
        Bloom
      </button>
      <button type="button" class="icon-btn" title="Reset Camera" onclick={onResetCamera}>
        Reset
      </button>
      <button
        type="button"
        class={['icon-btn', telemetry.drawerOpen && 'active']}
        title="Toggle Inspector Panel"
        onclick={() => (telemetry.drawerOpen = !telemetry.drawerOpen)}
      >
        HUD
      </button>
    </div>

    {#if telemetry.isRunning}
      <button type="button" class="cta-btn cancel" onclick={() => telemetry.cancelRun()}>
        <span class="spinner"></span>
        Cancel ({telemetry.progressPct}%)
      </button>
    {:else}
      <button type="button" class="cta-btn run" onclick={() => telemetry.runTests()}>
        Run {telemetry.selectedLayerIds.length === 7 ? 'Full Stack' : `${telemetry.selectedLayerIds.length} Layers`}
      </button>
    {/if}
  </div>
</header>

<style>
  .topbar {
    position: fixed;
    top: 14px;
    left: 14px;
    right: 14px;
    height: 58px;
    border-radius: 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 14px;
    gap: 12px;
    z-index: 30;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 210px;
  }

  .logo-mark {
    width: 36px;
    height: 36px;
    border-radius: 10px;
    display: grid;
    place-items: center;
    background: linear-gradient(135deg, rgba(34, 211, 238, 0.14), rgba(167, 139, 250, 0.16));
    border: 1px solid rgba(56, 189, 248, 0.32);
  }

  .brand-title {
    font-size: 15px;
    font-weight: 800;
    letter-spacing: 0.14em;
    color: #f1f5f9;
    line-height: 1.1;
  }

  .ver {
    font-size: 10px;
    font-weight: 600;
    color: var(--accent-cyan);
    letter-spacing: 0.04em;
  }

  .brand-sub {
    font-size: 9.5px;
    color: var(--text-muted);
    letter-spacing: 0.06em;
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 2px;
  }

  .beacon {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #34d399;
    box-shadow: 0 0 8px #34d399;
  }
  .beacon.active {
    background: #22d3ee;
    box-shadow: 0 0 10px #22d3ee;
    animation: pulse-dot 0.9s infinite;
  }

  .mode-switch {
    display: flex;
    gap: 4px;
    padding: 4px;
    border-radius: 12px;
    background: rgba(2, 6, 14, 0.55);
    border: 1px solid rgba(148, 163, 184, 0.12);
  }

  .mode-btn {
    border: none;
    background: transparent;
    padding: 6px 14px;
    border-radius: 8px;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.04em;
    color: var(--text-secondary);
    cursor: pointer;
    transition: all 0.2s ease;
  }
  .mode-btn:hover {
    color: var(--text-primary);
  }
  .mode-btn.active {
    background: rgba(34, 211, 238, 0.16);
    color: #cffafe;
    box-shadow: inset 0 0 0 1px rgba(34, 211, 238, 0.42);
  }

  .actions {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .health-chip {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 4px 10px 4px 5px;
    border-radius: 999px;
    background: rgba(2, 6, 14, 0.5);
    border: 1px solid rgba(148, 163, 184, 0.14);
  }

  .health-meta {
    display: flex;
    flex-direction: column;
    line-height: 1;
  }
  .health-val {
    font-size: 14px;
    font-weight: 700;
  }
  .health-lbl {
    font-size: 8.5px;
    letter-spacing: 0.1em;
    color: var(--text-muted);
    margin-top: 2px;
  }

  .toggles {
    display: flex;
    gap: 4px;
  }

  .icon-btn {
    height: 30px;
    padding: 0 9px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.16);
    background: rgba(15, 23, 42, 0.5);
    color: var(--text-secondary);
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s ease;
  }
  .icon-btn:hover {
    color: #fff;
    border-color: rgba(148, 163, 184, 0.4);
  }
  .icon-btn.active {
    color: #a5f3fc;
    border-color: rgba(34, 211, 238, 0.48);
    background: rgba(34, 211, 238, 0.12);
  }

  .cta-btn {
    height: 36px;
    padding: 0 18px;
    border-radius: 10px;
    border: none;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.04em;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    transition: transform 0.16s ease, box-shadow 0.2s ease;
    white-space: nowrap;
  }
  .cta-btn:active {
    transform: scale(0.97);
  }
  .cta-btn.run {
    color: #03131e;
    background: linear-gradient(135deg, #22d3ee, #34d399);
    box-shadow: 0 0 24px rgba(34, 211, 238, 0.35);
  }
  .cta-btn.run:hover {
    box-shadow: 0 0 32px rgba(52, 211, 153, 0.52);
  }
  .cta-btn.cancel {
    color: #ffe4e6;
    background: rgba(244, 63, 94, 0.28);
    border: 1px solid rgba(251, 113, 133, 0.55);
  }

  .spinner {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    border: 2px solid rgba(255, 255, 255, 0.3);
    border-top-color: #fff;
    animation: spin-slow 0.7s linear infinite;
  }
</style>
