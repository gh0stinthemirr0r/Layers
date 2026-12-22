<script lang="ts">
  import { telemetry } from '../stores/telemetry.svelte';
  import Icon from './Icon.svelte';

  let notice = $derived(telemetry.notice);

  // Confirmations clear themselves. Errors and saved files stay until dismissed.
  $effect(() => {
    if (!notice || notice.tone === 'error' || notice.path) return;
    const timer = setTimeout(() => (telemetry.notice = null), 4000);
    return () => clearTimeout(timer);
  });
</script>

{#if notice}
  <div class="notice {notice.tone}" role={notice.tone === 'error' ? 'alert' : 'status'}>
    <Icon name={notice.tone === 'error' ? 'bad' : 'ok'} />
    <strong>{notice.title}</strong>
    {#if notice.detail}<span class="detail">{notice.detail}</span>{/if}
    {#if notice.path}
      <span class="detail mono" title={notice.path}>{notice.path}</span>
      <button type="button" class="link" onclick={() => telemetry.revealFile(notice.path!)}>Show in folder</button>
    {/if}
    <button type="button" class="btn quiet" aria-label="Dismiss" onclick={() => (telemetry.notice = null)}>
      <Icon name="close" size={14} />
    </button>
  </div>
{/if}

<style>
  .notice {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-shrink: 0;
    min-height: 40px;
    padding: 4px 12px 4px 24px;
    border-bottom: 1px solid var(--line);
    background: var(--surface-2);
  }

  .notice.info > :global(svg) {
    color: var(--ok);
  }

  .notice.error {
    background: var(--bad-wash);
  }

  .notice.error > :global(svg),
  .notice.error strong {
    color: var(--bad);
  }

  strong {
    font-weight: 600;
    white-space: nowrap;
  }

  .detail {
    overflow: hidden;
    color: var(--ink-2);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .link {
    white-space: nowrap;
  }

  .btn {
    height: 28px;
    margin-left: auto;
  }
</style>
