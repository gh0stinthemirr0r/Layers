<script lang="ts">
  import { statusLabel, statusTone } from '../format';
  import type { TestStatus } from '../types';
  import Icon, { type IconName } from './Icon.svelte';

  let { status, running = false }: { status?: TestStatus; running?: boolean } = $props();

  let tone = $derived(statusTone(status));
  let label = $derived(running ? 'Running' : status ? statusLabel(status) : 'Not run');
</script>

<span class="status {running ? 'running' : tone}">
  {#if running}
    <span class="spinner"></span>
  {:else}
    <Icon name={tone as IconName} size={14} />
  {/if}
  {label}
</span>

<style>
  .status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-weight: 600;
    white-space: nowrap;
  }
  .ok {
    color: var(--ok);
  }
  .warn {
    color: var(--warn);
  }
  .bad {
    color: var(--bad);
  }
  .idle {
    color: var(--ink-3);
    font-weight: 400;
  }
  .running {
    color: var(--accent);
  }
  .spinner {
    width: 12px;
    height: 12px;
    margin: 1px;
    border: 1.5px solid var(--line-strong);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: turn 0.8s linear infinite;
  }
  @keyframes turn {
    to {
      transform: rotate(360deg);
    }
  }
</style>
