<script lang="ts">
  import { telemetry } from '../stores/telemetry.svelte';
  import type { AppConfig } from '../types';

  let draft = $state<AppConfig | null>(
    telemetry.config ? structuredClone($state.snapshot(telemetry.config)) : null
  );

  $effect(() => {
    if (telemetry.config && !draft) {
      draft = structuredClone($state.snapshot(telemetry.config));
    }
  });

  async function save() {
    if (!draft) return;
    await telemetry.updateConfig($state.snapshot(draft));
  }

  async function reset() {
    await telemetry.resetConfigToDefaults();
    if (telemetry.config) {
      draft = structuredClone($state.snapshot(telemetry.config));
    }
  }
</script>

<div class="config-view">
  {#if draft}
    <div class="field-group">
      <label class="toggle-row">
        <span>Concurrent Layer Execution</span>
        <input type="checkbox" bind:checked={draft.concurrent_mode} />
      </label>
      <label class="toggle-row">
        <span>Save Historical Runs</span>
        <input type="checkbox" bind:checked={draft.save_history} />
      </label>
      <label class="toggle-row">
        <span>Retry Failed Probes</span>
        <input type="checkbox" bind:checked={draft.global_retry.enabled} />
      </label>
    </div>

    <div class="grid-2">
      <label class="field">
        <span>Global Timeout (ms)</span>
        <input type="number" min="1000" step="1000" bind:value={draft.global_timeout_ms} />
      </label>
      <label class="field">
        <span>Max Concurrent</span>
        <input type="number" min="1" max="16" bind:value={draft.max_concurrent} />
      </label>
      <label class="field">
        <span>Latency Warn (ms)</span>
        <input type="number" min="10" bind:value={draft.alert_thresholds.latency_warning_ms} />
      </label>
      <label class="field">
        <span>Latency Error (ms)</span>
        <input type="number" min="20" bind:value={draft.alert_thresholds.latency_error_ms} />
      </label>
    </div>

    <label class="field">
      <span>L3 Ping Targets (comma-separated)</span>
      <input
        type="text"
        value={draft.layer3.targets.join(', ')}
        oninput={(e) => {
          if (!draft) return;
          draft.layer3.targets = (e.currentTarget.value ?? '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        }}
      />
    </label>

    <label class="field">
      <span>L4 TCP Targets</span>
      <input
        type="text"
        value={draft.layer4.targets.join(', ')}
        oninput={(e) => {
          if (!draft) return;
          draft.layer4.targets = (e.currentTarget.value ?? '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        }}
      />
    </label>

    <label class="field">
      <span>L6 TLS Hosts</span>
      <input
        type="text"
        value={draft.layer6.targets.join(', ')}
        oninput={(e) => {
          if (!draft) return;
          draft.layer6.targets = (e.currentTarget.value ?? '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        }}
      />
    </label>

    <label class="field">
      <span>L7 HTTP/S Endpoints</span>
      <textarea
        rows="3"
        value={draft.layer7.targets.join('\n')}
        oninput={(e) => {
          if (!draft) return;
          draft.layer7.targets = (e.currentTarget.value ?? '')
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean);
        }}
      ></textarea>
    </label>

    <div class="btn-row">
      <button type="button" class="btn-save" onclick={save}>Save Config</button>
      <button type="button" class="btn-reset" onclick={reset}>Reset Defaults</button>
    </div>
  {:else}
    <p class="empty">Configuration is only persisted when running in the Tauri desktop shell.</p>
  {/if}
</div>

<style>
  .config-view { display: flex; flex-direction: column; gap: 11px; }
  .field-group { display: flex; flex-direction: column; gap: 7px; }
  .toggle-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 7px 10px;
    border-radius: 9px;
    background: rgba(8, 13, 25, 0.65);
    border: 1px solid rgba(148, 163, 184, 0.12);
    font-size: 11.5px;
    color: var(--text-secondary);
  }
  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .field { display: flex; flex-direction: column; gap: 4px; font-size: 10.5px; color: var(--text-muted); }
  .field input, .field textarea {
    background: rgba(6, 10, 20, 0.78);
    border: 1px solid rgba(148, 163, 184, 0.22);
    border-radius: 8px;
    padding: 7px 9px;
    font-size: 11.5px;
    color: var(--text-primary);
    font-family: var(--font-mono);
    resize: vertical;
  }
  .field input:focus, .field textarea:focus {
    outline: none;
    border-color: rgba(34, 211, 238, 0.6);
  }
  .btn-row { display: flex; gap: 8px; margin-top: 4px; }
  .btn-save {
    flex: 1;
    padding: 8px;
    border-radius: 9px;
    border: none;
    background: linear-gradient(135deg, #22d3ee, #34d399);
    color: #04131c;
    font-size: 11.5px;
    font-weight: 700;
    cursor: pointer;
  }
  .btn-reset {
    padding: 8px 12px;
    border-radius: 9px;
    border: 1px solid rgba(148, 163, 184, 0.25);
    background: rgba(15, 23, 42, 0.55);
    color: var(--text-secondary);
    font-size: 11.5px;
    font-weight: 600;
    cursor: pointer;
  }
  .empty { font-size: 11.5px; color: var(--text-muted); margin: 0; }
</style>
