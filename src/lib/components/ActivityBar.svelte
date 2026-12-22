<script lang="ts">
  import { formatDateTime } from '../format';
  import { telemetry } from '../stores/telemetry.svelte';
  import Icon from './Icon.svelte';

  let status = $derived.by(() => {
    if (telemetry.isRunning) return 'Diagnostics running';
    if (telemetry.wasCancelled) return 'Last run cancelled';
    if (telemetry.currentRun) {
      return `${telemetry.viewingSaved ? 'Showing saved run' : 'Last run'}: ${formatDateTime(telemetry.currentRun.started_at)}`;
    }
    return 'Ready';
  });
</script>

{#if telemetry.logOpen}
  <section class="log scroll" aria-label="Activity log" id="activity-log">
    {#each telemetry.logs as entry (entry.id)}
      <div class="entry {entry.level}">
        <time class="num">{new Date(entry.timestamp).toLocaleTimeString([], { hour12: false })}</time>
        <span class="layer">{entry.layer ? `L${entry.layer}` : ''}</span>
        <span>{entry.message}</span>
      </div>
    {:else}
      <p class="muted">Nothing logged yet.</p>
    {/each}
  </section>
{/if}

<footer>
  <span>{status}</span>
  <button
    type="button"
    aria-expanded={telemetry.logOpen}
    aria-controls="activity-log"
    onclick={() => (telemetry.logOpen = !telemetry.logOpen)}
  >
    <Icon name="log" size={14} />
    Activity log
    <Icon name={telemetry.logOpen ? 'chevronDown' : 'chevronUp'} size={12} />
  </button>
</footer>

<style>
  footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
    height: 30px;
    padding: 0 12px 0 24px;
    border-top: 1px solid var(--line);
    background: var(--surface-2);
    color: var(--ink-2);
    font-size: 12px;
  }

  button {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 22px;
    padding: 0 8px;
    border: 0;
    border-radius: var(--r-control);
    background: none;
  }

  button:hover {
    background: var(--hover);
    color: var(--ink);
  }

  .log {
    flex-shrink: 0;
    height: 168px;
    padding: 10px 24px;
    border-top: 1px solid var(--line);
    background: var(--surface-2);
    font: 12px/1.7 var(--font-mono);
  }

  .entry {
    display: grid;
    grid-template-columns: 64px 24px 1fr;
    gap: 8px;
  }

  time,
  .layer {
    color: var(--ink-3);
  }

  .warn {
    color: var(--warn);
  }

  .error {
    color: var(--bad);
  }
</style>
