<script lang="ts">
  import { telemetry } from '../stores/telemetry.svelte';
  import type { TestResult } from '../types';

  let activeLayer = $derived(
    telemetry.focusedLayerId
      ? telemetry.layers.find((l) => l.id === telemetry.focusedLayerId) ?? null
      : null
  );

  let activeResult = $derived<TestResult | null>(
    telemetry.focusedLayerId ? telemetry.liveResults[telemetry.focusedLayerId] ?? null : null
  );

  function fmtBytes(bytes: number): string {
    if (!bytes || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let v = bytes;
    let i = 0;
    while (v >= 1024 && i < units.length - 1) {
      v /= 1024;
      i++;
    }
    return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
  }

  function sparklinePoints(samples: number[], w = 180, h = 34): string {
    if (!samples || samples.length < 2) return '';
    const max = Math.max(...samples, 1);
    const min = Math.min(...samples, 0);
    const span = Math.max(max - min, 1);
    return samples
      .map((s, i) => {
        const x = (i / (samples.length - 1)) * w;
        const y = h - 4 - ((s - min) / span) * (h - 8);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }
  function getDiag(sub: TestResult): Record<string, any> | null {
    return (sub.diagnostics as Record<string, any> | null) ?? null;
  }

  function getLayerColorHex(layerId: number): string {
    return telemetry.layers.find((l) => l.id === layerId)?.color ?? '#38bdf8';
  }
</script>

<div class="detail-view">
  {#if activeLayer}
    <div class="layer-hero" style="--lc: {activeLayer.color}">
      <div class="hero-row">
        <span class="badge mono">{activeLayer.code}</span>
        <h3>{activeLayer.name}</h3>
        {#if activeResult}
          <span class="status-pill {activeResult.status.toLowerCase()}">{activeResult.status}</span>
        {/if}
      </div>
      <p class="desc">{activeLayer.description}</p>
      <div class="proto-row">
        {#each activeLayer.protocols as p}
          <span class="proto-chip mono">{p}</span>
        {/each}
        <button
          type="button"
          class="probe-btn"
          disabled={telemetry.isRunning}
          onclick={() => telemetry.runTests([activeLayer.id])}
        >
          Probe {activeLayer.code}
        </button>
      </div>
    </div>

    {#if activeResult}
      <div class="kpi-grid">
        <div class="kpi">
          <span class="k-lbl">DURATION</span>
          <span class="k-val mono">{activeResult.metrics.duration_ms.toFixed(0)} ms</span>
        </div>
        <div class="kpi">
          <span class="k-lbl">AVG LATENCY</span>
          <span class="k-val mono">
            {activeResult.metrics.latency_ms > 0 ? `${activeResult.metrics.latency_ms.toFixed(1)} ms` : '—'}
          </span>
        </div>
        <div class="kpi">
          <span class="k-lbl">RELIABILITY</span>
          <span class="k-val mono">{activeResult.metrics.reliability_pct.toFixed(0)}%</span>
        </div>
        <div class="kpi">
          <span class="k-lbl">PACKET LOSS</span>
          <span class="k-val mono">{activeResult.metrics.packet_loss_pct.toFixed(1)}%</span>
        </div>
      </div>

      <p class="summary-msg">{activeResult.message}</p>

      <div class="sub-list">
        {#each activeResult.sub_results as sub}
          <div class="sub-card {sub.status.toLowerCase()}">
            <div class="sub-head">
              <span class="sub-name">{sub.name}</span>
              <span class="status-pill {sub.status.toLowerCase()}">{sub.status}</span>
            </div>
            <p class="sub-msg">{sub.message}</p>

            {#if getDiag(sub)?.samples_ms && Array.isArray(getDiag(sub)?.samples_ms) && getDiag(sub)?.samples_ms.length > 1}
              <div class="spark-wrap">
                <svg viewBox="0 0 180 34" width="100%" height="34" preserveAspectRatio="none">
                  <polyline
                    fill="none"
                    stroke={activeLayer.color}
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    points={sparklinePoints(getDiag(sub)!.samples_ms)}
                  />
                </svg>
                <span class="spark-cap mono">
                  min {getDiag(sub)!.min_ms} / avg {getDiag(sub)!.avg_ms} / max {getDiag(sub)!.max_ms} ms
                </span>
              </div>
            {/if}

            {#if getDiag(sub)?.signal_strength != null}
              <div class="meter-row">
                <span class="mono">Signal {getDiag(sub)!.signal_strength}%</span>
                <div class="meter-track">
                  <div
                    class="meter-fill"
                    style="width: {getDiag(sub)!.signal_strength}%; background: {getDiag(sub)!.signal_strength >= 60 ? '#34d399' : '#fbbf24'}"
                  ></div>
                </div>
              </div>
            {/if}

            {#if getDiag(sub)?.tx_bytes != null && getDiag(sub)!.tx_bytes > 0}
              <div class="meta-chips mono">
                <span>TX {fmtBytes(getDiag(sub)!.tx_bytes)}</span>
                <span>RX {fmtBytes(getDiag(sub)!.rx_bytes)}</span>
                {#if getDiag(sub)!.mac_address}<span>{getDiag(sub)!.mac_address}</span>{/if}
              </div>
            {/if}

            {#if getDiag(sub)?.grade && getDiag(sub)?.tls_version}
              <div class="tls-grid">
                <span class="tls-grade mono">{getDiag(sub)!.grade}</span>
                <div class="tls-meta">
                  <div class="mono">{getDiag(sub)!.tls_version}</div>
                  <div class="muted">{getDiag(sub)!.cipher_suite}</div>
                  {#if getDiag(sub)!.days_remaining != null}
                    <div class="muted">Cert expires in {getDiag(sub)!.days_remaining} days</div>
                  {/if}
                </div>
              </div>
            {/if}

            {#if getDiag(sub)?.security_headers}
              <div class="hdr-chips">
                {#each Object.entries(getDiag(sub)!.security_headers as Record<string, boolean>) as [k, ok]}
                  <span class={['hdr-chip mono', ok && 'ok']}>
                    {ok ? '✓' : '×'} {k.toUpperCase()}
                  </span>
                {/each}
              </div>
            {/if}
          </div>
        {/each}
      </div>
    {:else}
      <div class="empty-state">
        <div class="empty-ring" style="border-color: {activeLayer.color}"></div>
        <p>No telemetry captured for {activeLayer.name} yet.</p>
        <button type="button" class="mini-cta" onclick={() => telemetry.runTests([activeLayer.id])}>
          Run {activeLayer.code} Diagnostics
        </button>
      </div>
    {/if}
  {:else if telemetry.allResultsList.length > 0}
    <div class="overview-head">
      <h3>Stack Summary</h3>
      <span class="mono muted">{telemetry.allResultsList.length} layers</span>
    </div>
    <div class="overview-list">
      {#each telemetry.allResultsList as res}
        <button
          type="button"
          class="ov-card"
          style="--lc: {getLayerColorHex(res.layer)}"
          onclick={() => telemetry.focusLayer(res.layer)}
        >
          <div class="ov-top">
            <span class="mono code">L{res.layer}</span>
            <span class="ov-name">{res.name}</span>
            <span class="status-pill {res.status.toLowerCase()}">{res.status}</span>
          </div>
          <p class="ov-msg">{res.message}</p>
        </button>
      {/each}
    </div>
  {:else}
    <div class="empty-state">
      <div class="empty-ring"></div>
      <h4>Interactive OSI Studio</h4>
      <p>Click any 3D layer slab or card on the left rail to inspect telemetry, or run a full 7-layer sweep.</p>
      <button type="button" class="mini-cta" onclick={() => telemetry.runTests()}>
        Launch Full Scan
      </button>
    </div>
  {/if}
</div>

<style>
  .detail-view {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .layer-hero {
    padding: 12px;
    border-radius: 12px;
    background: linear-gradient(135deg, color-mix(in srgb, var(--lc) 14%, transparent), rgba(8, 14, 28, 0.72));
    border: 1px solid color-mix(in srgb, var(--lc) 38%, transparent);
  }

  .hero-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .hero-row h3 {
    margin: 0;
    font-size: 14px;
    flex: 1;
  }
  .badge {
    font-size: 10px;
    font-weight: 800;
    padding: 2px 7px;
    border-radius: 6px;
    color: var(--lc);
    background: color-mix(in srgb, var(--lc) 18%, transparent);
  }

  .desc {
    margin: 7px 0 9px;
    font-size: 11.5px;
    color: var(--text-secondary);
    line-height: 1.45;
  }

  .proto-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
  }
  .proto-chip {
    font-size: 9.5px;
    padding: 2px 7px;
    border-radius: 99px;
    background: rgba(15, 23, 42, 0.75);
    border: 1px solid rgba(148, 163, 184, 0.2);
    color: var(--text-secondary);
  }
  .probe-btn {
    margin-left: auto;
    border: 1px solid color-mix(in srgb, var(--lc) 55%, transparent);
    background: color-mix(in srgb, var(--lc) 18%, transparent);
    color: #fff;
    padding: 3px 10px;
    border-radius: 7px;
    font-size: 10.5px;
    font-weight: 700;
    cursor: pointer;
  }
  .probe-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
  }
  .kpi {
    padding: 9px 11px;
    border-radius: 10px;
    background: rgba(6, 10, 20, 0.6);
    border: 1px solid rgba(148, 163, 184, 0.12);
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .k-lbl {
    font-size: 9px;
    letter-spacing: 0.1em;
    color: var(--text-muted);
  }
  .k-val {
    font-size: 15px;
    font-weight: 700;
    color: #f1f5f9;
  }

  .summary-msg {
    margin: 0;
    font-size: 11.5px;
    color: var(--text-secondary);
    line-height: 1.5;
    padding: 9px 11px;
    border-radius: 10px;
    background: rgba(15, 23, 42, 0.48);
    border: 1px solid rgba(148, 163, 184, 0.1);
  }

  .sub-list, .overview-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .sub-card {
    padding: 10px 11px;
    border-radius: 10px;
    background: rgba(8, 13, 25, 0.68);
    border: 1px solid rgba(148, 163, 184, 0.12);
    border-left: 3px solid #64748b;
  }
  .sub-card.passed { border-left-color: #34d399; }
  .sub-card.warning { border-left-color: #fbbf24; }
  .sub-card.failed { border-left-color: #fb7185; }

  .sub-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
  }
  .sub-name {
    font-size: 12px;
    font-weight: 600;
    color: #f1f5f9;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sub-msg {
    margin: 5px 0 0;
    font-size: 11px;
    color: var(--text-secondary);
    line-height: 1.4;
    word-break: break-word;
  }

  .spark-wrap {
    margin-top: 8px;
    padding: 6px 8px;
    border-radius: 8px;
    background: rgba(2, 6, 14, 0.55);
  }
  .spark-cap {
    display: block;
    font-size: 9.5px;
    color: var(--text-muted);
    margin-top: 2px;
  }

  .meter-row {
    margin-top: 8px;
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 10px;
    color: var(--text-secondary);
  }
  .meter-track {
    flex: 1;
    height: 6px;
    border-radius: 99px;
    background: rgba(148, 163, 184, 0.18);
    overflow: hidden;
  }
  .meter-fill {
    height: 100%;
    border-radius: 99px;
  }

  .meta-chips {
    margin-top: 7px;
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    font-size: 9.5px;
    color: var(--text-muted);
  }
  .meta-chips span {
    padding: 2px 6px;
    border-radius: 5px;
    background: rgba(15, 23, 42, 0.7);
  }

  .tls-grid {
    margin-top: 8px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 7px;
    border-radius: 8px;
    background: rgba(34, 211, 238, 0.08);
    border: 1px solid rgba(34, 211, 238, 0.22);
  }
  .tls-grade {
    font-size: 18px;
    font-weight: 800;
    color: #34d399;
    padding: 2px 8px;
    border-radius: 7px;
    background: rgba(52, 211, 153, 0.15);
  }
  .tls-meta {
    font-size: 10px;
    line-height: 1.4;
  }
  .muted { color: var(--text-muted); }

  .hdr-chips {
    margin-top: 7px;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .hdr-chip {
    font-size: 9px;
    padding: 2px 6px;
    border-radius: 5px;
    background: rgba(251, 113, 133, 0.14);
    color: #fda4af;
    border: 1px solid rgba(251, 113, 133, 0.28);
  }
  .hdr-chip.ok {
    background: rgba(52, 211, 153, 0.14);
    color: #6ee7b7;
    border-color: rgba(52, 211, 153, 0.3);
  }

  .overview-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .overview-head h3 {
    margin: 0;
    font-size: 13px;
  }
  .ov-card {
    text-align: left;
    border-radius: 10px;
    padding: 10px;
    background: rgba(10, 16, 30, 0.65);
    border: 1px solid rgba(148, 163, 184, 0.14);
    border-left: 3px solid var(--lc);
    cursor: pointer;
  }
  .ov-card:hover {
    border-color: var(--lc);
  }
  .ov-top {
    display: flex;
    align-items: center;
    gap: 7px;
  }
  .code { color: var(--lc); font-weight: 700; font-size: 11px; }
  .ov-name { font-size: 12px; font-weight: 600; flex: 1; }
  .ov-msg { margin: 5px 0 0; font-size: 11px; color: var(--text-secondary); }

  .empty-state {
    padding: 34px 16px;
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    color: var(--text-secondary);
    font-size: 12px;
  }
  .empty-state h4 { margin: 0; color: #f1f5f9; font-size: 14px; }
  .empty-state p { margin: 0; line-height: 1.5; max-width: 240px; }
  .empty-ring {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    border: 2px dashed rgba(34, 211, 238, 0.45);
    animation: spin-slow 12s linear infinite;
  }
  .mini-cta {
    margin-top: 4px;
    padding: 7px 14px;
    border-radius: 9px;
    border: 1px solid rgba(34, 211, 238, 0.48);
    background: rgba(34, 211, 238, 0.14);
    color: #cffafe;
    font-size: 11.5px;
    font-weight: 600;
    cursor: pointer;
  }
</style>
