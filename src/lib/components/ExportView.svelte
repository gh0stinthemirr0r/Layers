<script lang="ts">
  import { telemetry } from '../stores/telemetry.svelte';

  const formats = [
    { id: 'pdf', label: 'PDF Report', desc: 'Styled multi-page executive PDF 1.4' },
    { id: 'html', label: 'HTML Dashboard', desc: 'Self-contained dark report document' },
    { id: 'json', label: 'JSON Telemetry', desc: 'Full structured diagnostics payload' },
    { id: 'csv', label: 'CSV Spreadsheet', desc: 'Flat tabular rows for Excel / BI' },
    { id: 'md', label: 'Markdown Audit', desc: 'GitHub-ready summary & findings' },
  ];
</script>

<div class="export-view">
  {#if telemetry.currentRun}
    <div class="run-pill mono">
      Active Run: {telemetry.currentRun.id} · {telemetry.currentRun.health_score}/100
    </div>
  {:else}
    <div class="run-pill warn">
      Run a diagnostic scan first to export report artifacts.
    </div>
  {/if}

  <div class="fmt-list">
    {#each formats as f}
      <button
        type="button"
        class="fmt-card"
        disabled={!telemetry.currentRun}
        onclick={() => telemetry.exportCurrent(f.id)}
      >
        <span class="fmt-ext mono">{f.id.toUpperCase()}</span>
        <div class="fmt-info">
          <div class="fmt-label">{f.label}</div>
          <div class="fmt-desc">{f.desc}</div>
        </div>
      </button>
    {/each}
  </div>

  {#if telemetry.lastExportPath}
    <div class="saved-box">
      <div class="saved-lbl">LAST EXPORTED</div>
      <div class="saved-path mono">{telemetry.lastExportPath}</div>
      <button type="button" class="reveal-btn" onclick={() => telemetry.revealFile(telemetry.lastExportPath)}>
        Reveal in Explorer
      </button>
    </div>
  {/if}
</div>

<style>
  .export-view { display: flex; flex-direction: column; gap: 11px; }
  .run-pill {
    padding: 8px 10px;
    border-radius: 9px;
    font-size: 10.5px;
    color: #6ee7b7;
    background: rgba(52, 211, 153, 0.1);
    border: 1px solid rgba(52, 211, 153, 0.28);
  }
  .run-pill.warn {
    color: #fde68a;
    background: rgba(251, 191, 36, 0.1);
    border-color: rgba(251, 191, 36, 0.28);
  }
  .fmt-list { display: flex; flex-direction: column; gap: 8px; }
  .fmt-card {
    display: flex;
    align-items: center;
    gap: 11px;
    text-align: left;
    padding: 10px 12px;
    border-radius: 10px;
    background: rgba(8, 13, 25, 0.7);
    border: 1px solid rgba(148, 163, 184, 0.14);
    cursor: pointer;
    transition: border-color 0.18s ease, background 0.18s ease;
  }
  .fmt-card:hover:not(:disabled) {
    border-color: rgba(34, 211, 238, 0.55);
    background: rgba(34, 211, 238, 0.08);
  }
  .fmt-card:disabled { opacity: 0.42; cursor: not-allowed; }
  .fmt-ext {
    font-size: 10px;
    font-weight: 800;
    padding: 5px 8px;
    border-radius: 7px;
    background: rgba(34, 211, 238, 0.14);
    color: #67e8f9;
    min-width: 44px;
    text-align: center;
  }
  .fmt-label { font-size: 12px; font-weight: 600; color: #f1f5f9; }
  .fmt-desc { font-size: 10.5px; color: var(--text-muted); margin-top: 2px; }
  .saved-box {
    padding: 10px;
    border-radius: 10px;
    background: rgba(15, 23, 42, 0.75);
    border: 1px solid rgba(52, 211, 153, 0.35);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .saved-lbl { font-size: 9px; letter-spacing: 0.1em; color: #6ee7b7; font-weight: 700; }
  .saved-path { font-size: 10px; color: var(--text-secondary); word-break: break-all; }
  .reveal-btn {
    align-self: flex-start;
    border: 1px solid rgba(52, 211, 153, 0.42);
    background: rgba(52, 211, 153, 0.14);
    color: #d1fae5;
    font-size: 10.5px;
    font-weight: 600;
    padding: 4px 10px;
    border-radius: 7px;
    cursor: pointer;
  }
</style>
