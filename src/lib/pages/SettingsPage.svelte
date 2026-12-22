<script lang="ts">
  import { telemetry } from '../stores/telemetry.svelte';
  import { theme } from '../stores/theme.svelte';
  import type { AppConfig, LayerConfig, ThemeChoice } from '../types';

  type LayerKey = 'layer1' | 'layer2' | 'layer3' | 'layer4' | 'layer5' | 'layer6' | 'layer7';

  const themes: { id: ThemeChoice; label: string }[] = [
    { id: 'system', label: 'Match system' },
    { id: 'light', label: 'Light' },
    { id: 'dark', label: 'Dark' },
  ];

  // Only settings the diagnostic engine reads are listed. Others exist in
  // config.json (global timeout, jitter limits, HTTP method) but have no effect.
  const layerFields: {
    key: LayerKey;
    id: number;
    targets?: { label: string; hint: string };
    options: { key: string; label: string; kind: 'number' | 'text' | 'toggle'; min?: number; max?: number; unit?: string }[];
  }[] = [
    {
      key: 'layer7',
      id: 7,
      targets: { label: 'Web addresses', hint: 'One per line, including https://' },
      options: [
        { key: 'verify_ssl', label: 'Reject invalid certificates', kind: 'toggle' },
        { key: 'follow_redirects', label: 'Follow redirects', kind: 'toggle' },
      ],
    },
    {
      key: 'layer6',
      id: 6,
      targets: { label: 'TLS hosts', hint: 'One host:port per line' },
      options: [
        { key: 'check_encoding', label: 'Test JSON and Base64 encoding', kind: 'toggle' },
        { key: 'check_compression', label: 'Test gzip compression', kind: 'toggle' },
      ],
    },
    {
      key: 'layer5',
      id: 5,
      targets: { label: 'Session hosts', hint: 'One host:port per line' },
      options: [
        { key: 'check_keepalive', label: 'Test keepalive', kind: 'toggle' },
        { key: 'check_reconnect', label: 'Test reconnecting', kind: 'toggle' },
      ],
    },
    {
      key: 'layer4',
      id: 4,
      targets: { label: 'TCP hosts', hint: 'One host:port per line' },
      options: [{ key: 'udp_addr', label: 'DNS server for the UDP test', kind: 'text' }],
    },
    {
      key: 'layer3',
      id: 3,
      targets: { label: 'Ping hosts', hint: 'One address per line' },
      options: [
        { key: 'ping_count', label: 'Pings per host', kind: 'number', min: 1, max: 20 },
        { key: 'hostname', label: 'Name to look up in DNS', kind: 'text' },
      ],
    },
    {
      key: 'layer2',
      id: 2,
      options: [
        { key: 'check_mac', label: 'Check MAC addresses', kind: 'toggle' },
        { key: 'check_arp', label: 'Read the ARP table', kind: 'toggle' },
      ],
    },
    {
      key: 'layer1',
      id: 1,
      options: [],
    },
  ];

  const clone = (config: AppConfig) => structuredClone($state.snapshot(config)) as AppConfig;

  let draft = $state<AppConfig | null>(telemetry.config ? clone(telemetry.config) : null);
  let saving = $state(false);
  let confirmingReset = $state(false);

  $effect(() => {
    if (telemetry.config && !draft) draft = clone(telemetry.config);
  });

  let dirty = $derived(
    draft !== null && telemetry.config !== null && JSON.stringify(cleaned(draft)) !== JSON.stringify($state.snapshot(telemetry.config))
  );

  let problems = $derived.by(() => {
    if (!draft) return [];
    const list: string[] = [];
    const t = draft.alert_thresholds;
    const numbers = [
      draft.max_concurrent,
      draft.history_retention,
      draft.global_retry.count,
      draft.global_retry.interval_ms,
      draft.global_retry.backoff_factor,
      t.latency_warning_ms,
      t.latency_error_ms,
      t.packet_loss_warning_pct,
      t.packet_loss_error_pct,
      draft.layer1.options.min_signal_strength,
      t.signal_strength_error,
      ...layerFields.map((f) => draft![f.key].timeout_ms),
      ...layerFields.flatMap((f) => f.options.filter((o) => o.kind === 'number').map((o) => draft![f.key].options[o.key])),
    ];
    if (numbers.some((n) => typeof n !== 'number' || !Number.isFinite(n) || n < 0)) list.push('Every number field needs a value of 0 or more.');
    if (draft.max_concurrent < 1 || draft.max_concurrent > 8) list.push('Layers at the same time must be between 1 and 8.');
    if (t.latency_warning_ms >= t.latency_error_ms) list.push('The latency warning must be lower than the latency failure.');
    if (t.packet_loss_warning_pct >= t.packet_loss_error_pct) list.push('The packet loss warning must be lower than the packet loss failure.');
    if (layerFields.some((f) => draft![f.key].timeout_ms < 1000)) list.push('Each layer needs a time limit of at least 1000 ms.');
    return list;
  });

  function trimmed(layer: LayerConfig): LayerConfig {
    return { ...layer, targets: layer.targets.map((t) => t.trim()).filter(Boolean) };
  }

  /** Blank lines are allowed while typing and dropped when saving. */
  function cleaned(config: AppConfig): AppConfig {
    const next = clone(config);
    for (const field of layerFields) next[field.key] = trimmed(next[field.key]);
    return next;
  }

  async function save() {
    if (!draft) return;
    saving = true;
    if (await telemetry.updateConfig(cleaned(draft))) draft = clone(telemetry.config!);
    saving = false;
  }

  async function reset() {
    confirmingReset = false;
    if (await telemetry.resetConfigToDefaults()) draft = clone(telemetry.config!);
  }
</script>

{#snippet number(label: string, get: () => number, set: (v: number) => void, unit = '', min = 0, max?: number, step = 1)}
  <label class="field">
    <span>{label}</span>
    <span class="with-unit">
      <input type="number" {min} {max} {step} value={get()} oninput={(e) => set(e.currentTarget.valueAsNumber)} />
      {unit}
    </span>
  </label>
{/snippet}

{#snippet toggle(label: string, get: () => boolean, set: (v: boolean) => void, hint = '', disabled = false)}
  <label class={['toggle', disabled && 'off']}>
    <input type="checkbox" checked={get()} {disabled} onchange={(e) => set(e.currentTarget.checked)} />
    <span>
      {label}
      {#if hint}<small>{hint}</small>{/if}
    </span>
  </label>
{/snippet}

<div class="page">
  <div class="body scroll">
    <section>
      <h2>Appearance</h2>
      <fieldset class="themes">
        <legend class="sr-only">Theme</legend>
        {#each themes as option (option.id)}
          <label class={{ chosen: theme.choice === option.id }}>
            <input type="radio" name="theme" checked={theme.choice === option.id} onchange={() => theme.set(option.id)} />
            {option.label}
          </label>
        {/each}
      </fieldset>
    </section>

    {#if draft}
      {const t = $derived(draft.alert_thresholds)}
      {const retry = $derived(draft.global_retry)}
      <section>
        <h2>Running checks</h2>
        <div class="grid">
          {@render toggle('Check several layers at once', () => draft!.concurrent_mode, (v) => (draft!.concurrent_mode = v), 'Faster. Turn off to check them one by one.')}
          {@render number('Layers at the same time', () => draft!.max_concurrent, (v) => (draft!.max_concurrent = v), '', 1, 8)}
          {@render toggle(
            'Stop at the first failed layer',
            () => draft!.stop_on_failure,
            (v) => (draft!.stop_on_failure = v),
            'Only applies when layers are checked one by one.',
            draft.concurrent_mode
          )}
        </div>
        <div class="grid">
          {@render toggle('Try failed layers again', () => retry.enabled, (v) => (retry.enabled = v))}
          {@render number('Extra attempts', () => retry.count, (v) => (retry.count = v), '', 0, 4)}
          {@render number('Wait before retrying', () => retry.interval_ms, (v) => (retry.interval_ms = v), 'ms', 0, undefined, 50)}
          {@render number('Lengthen each wait by', () => retry.backoff_factor, (v) => (retry.backoff_factor = v), '×', 1, undefined, 0.1)}
        </div>
      </section>

      <section>
        <h2>Warning and failure limits</h2>
        <div class="grid">
          {@render number('Latency warning above', () => t.latency_warning_ms, (v) => (t.latency_warning_ms = v), 'ms')}
          {@render number('Latency failure above', () => t.latency_error_ms, (v) => (t.latency_error_ms = v), 'ms')}
          {@render number('Packet loss warning above', () => t.packet_loss_warning_pct, (v) => (t.packet_loss_warning_pct = v), '%', 0, 100, 0.5)}
          {@render number('Packet loss failure above', () => t.packet_loss_error_pct, (v) => (t.packet_loss_error_pct = v), '%', 0, 100, 0.5)}
          {@render number('Wi-Fi signal warning below', () => (draft!.layer1.options.min_signal_strength ?? t.signal_strength_warning) as number, (v) => (draft!.layer1.options.min_signal_strength = v), '%', 0, 100)}
          {@render number('Wi-Fi signal failure below', () => t.signal_strength_error, (v) => (t.signal_strength_error = v), '%', 0, 100)}
        </div>
      </section>

      <section>
        <h2>What each layer checks</h2>
        {#each layerFields as field (field.key)}
          {const config = $derived(draft[field.key])}
          <div class="layer">
            <h3><span>{field.id}</span> {telemetry.layers.find((l) => l.id === field.id)?.short_name}</h3>
            <div class="layer-fields">
              {#if field.targets}
                <label class="field wide">
                  <span>{field.targets.label} <small>{field.targets.hint}</small></span>
                  <textarea
                    class="mono"
                    rows={Math.max(2, config.targets.length)}
                    spellcheck="false"
                    value={config.targets.join('\n')}
                    oninput={(e) => (config.targets = e.currentTarget.value.split('\n'))}
                  ></textarea>
                </label>
              {/if}
              <div class="options">
                {#each field.options as option (option.key)}
                  {#if option.kind === 'toggle'}
                    {@render toggle(option.label, () => config.options[option.key] !== false, (v) => (config.options[option.key] = v))}
                  {:else if option.kind === 'number'}
                    {@render number(option.label, () => config.options[option.key] as number, (v) => (config.options[option.key] = v), option.unit, option.min, option.max)}
                  {:else}
                    <label class="field">
                      <span>{option.label}</span>
                      <input
                        type="text"
                        class="mono"
                        spellcheck="false"
                        value={config.options[option.key] ?? ''}
                        oninput={(e) => (config.options[option.key] = e.currentTarget.value.trim())}
                      />
                    </label>
                  {/if}
                {/each}
                {@render number('Time limit', () => config.timeout_ms, (v) => (config.timeout_ms = v), 'ms', 1000, undefined, 500)}
              </div>
            </div>
          </div>
        {/each}
      </section>

      <section>
        <h2>Saved runs</h2>
        <div class="grid">
          {@render toggle('Save every finished run', () => draft!.save_history, (v) => (draft!.save_history = v))}
          {@render number('Runs to keep (0 keeps all)', () => draft!.history_retention, (v) => (draft!.history_retention = v), '', 0)}
        </div>
      </section>

      <section class="reset">
        {#if confirmingReset}
          <p>Replace every setting above with its default? Saved runs are kept.</p>
          <button type="button" class="btn" onclick={reset}>Reset settings</button>
          <button type="button" class="btn quiet" onclick={() => (confirmingReset = false)}>Keep my settings</button>
        {:else}
          <button type="button" class="btn" onclick={() => (confirmingReset = true)}>Reset to defaults…</button>
        {/if}
      </section>
    {:else}
      <section><p class="muted">Settings could not be loaded.</p></section>
    {/if}
  </div>

  {#if dirty}
    <div class="save-bar">
      <p role="status" class={{ problem: problems.length > 0 }}>{problems[0] ?? 'You have unsaved changes.'}</p>
      <button type="button" class="btn" onclick={() => (draft = clone(telemetry.config!))}>Discard changes</button>
      <button type="button" class="btn primary" disabled={saving || problems.length > 0} onclick={save}>Save settings</button>
    </div>
  {/if}
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .body {
    flex: 1;
    min-height: 0;
  }

  section {
    display: grid;
    grid-template-columns: minmax(0, 960px);
    gap: 18px;
    padding: 24px;
    border-bottom: 1px solid var(--line);
  }

  section:last-child {
    border-bottom: 0;
  }

  h2 {
    font-size: 17px;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
    align-items: start;
    gap: 16px 24px;
  }

  .field {
    display: grid;
    align-content: start;
    gap: 5px;
    color: var(--ink-2);
  }

  small {
    color: var(--ink-3);
    font-size: 12px;
  }

  input[type='number'],
  input[type='text'],
  textarea {
    width: 100%;
    height: 32px;
    padding: 0 10px;
    border: 1px solid var(--line-strong);
    border-radius: var(--r-control);
    background: var(--surface);
    color: var(--ink);
  }

  input[type='number'] {
    font-variant-numeric: tabular-nums;
  }

  textarea {
    height: auto;
    padding: 6px 10px;
    line-height: 1.6;
    resize: vertical;
  }

  .with-unit {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--ink-3);
  }

  .with-unit input {
    max-width: 120px;
  }

  .toggle {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding-top: 2px;
  }

  .toggle small {
    display: block;
  }

  .toggle.off {
    color: var(--ink-3);
  }

  input[type='checkbox'],
  input[type='radio'] {
    flex-shrink: 0;
    width: 16px;
    height: 16px;
    margin: 1px 0 0;
    accent-color: var(--ink-2);
  }

  .themes {
    display: flex;
    gap: 8px;
    margin: 0;
    padding: 0;
    border: 0;
  }

  .themes label {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 36px;
    padding: 0 14px 0 12px;
    border: 1px solid var(--line-strong);
    border-radius: var(--r-control);
  }

  .themes label.chosen {
    border-color: var(--data);
    background: var(--accent-wash);
  }

  .themes input {
    margin: 0;
  }

  .layer {
    display: grid;
    grid-template-columns: 150px minmax(0, 1fr);
    gap: 24px;
    padding-top: 18px;
    border-top: 1px solid var(--line);
  }

  h3 {
    font-size: 15px;
  }

  h3 span {
    margin-right: 4px;
    color: var(--ink-3);
  }

  .layer-fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 16px 32px;
  }

  .options {
    display: grid;
    align-content: start;
    gap: 14px;
  }

  .reset {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .save-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
    padding: 10px 20px 10px 24px;
    border-top: 1px solid var(--line-strong);
    background: var(--surface);
  }

  .save-bar p {
    margin-right: auto;
    font-weight: 600;
  }

  .problem {
    color: var(--bad);
  }
</style>
