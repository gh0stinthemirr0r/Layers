<script lang="ts">
  import { severityTone } from '../format';
  import { telemetry } from '../stores/telemetry.svelte';
  import { theme } from '../stores/theme.svelte';
  import type { Page } from '../types';
  import Icon, { type IconName } from './Icon.svelte';

  const pages: { id: Page; label: string }[] = [
    { id: 'diagnostics', label: 'Diagnostics' },
    { id: 'network', label: 'Network' },
    { id: 'security', label: 'Security' },
    { id: 'history', label: 'History' },
    { id: 'settings', label: 'Settings' },
  ];

  let seriousFindings = $derived(
    telemetry.activeSecurity?.vulnerabilities.filter((v) => severityTone(v.severity) === 'bad').length ?? 0
  );
  let nextTheme = $derived(theme.resolved === 'dark' ? ('light' as const) : ('dark' as const));
</script>

<aside>
  <div class="brand">
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 12.6 22 17.4 12 22.2 2 17.4z" fill="var(--ink-3)" />
      <path d="M12 7.2 22 12 12 16.8 2 12z" fill="var(--ink-2)" stroke="var(--bg)" stroke-width="1.4" />
      <path d="M12 1.8 22 6.6 12 11.4 2 6.6z" fill="var(--ink)" stroke="var(--bg)" stroke-width="1.4" />
    </svg>
    <span>Layers</span>
  </div>

  <nav aria-label="Main">
    {#each pages as page (page.id)}
      <button
        type="button"
        aria-current={telemetry.page === page.id ? 'page' : undefined}
        aria-label={page.label}
        title={page.label}
        onclick={() => telemetry.go(page.id)}
      >
        <Icon name={page.id as IconName} />
        <span class="label">{page.label}</span>
        {#if page.id === 'security' && seriousFindings > 0}
          <span class="count" title="Critical and high findings">{seriousFindings}</span>
        {/if}
      </button>
    {/each}
  </nav>

  <footer>
    <div class="host">
      <strong>{telemetry.hostname || 'Reading host…'}</strong>
      <span>{telemetry.isPreview ? 'Sample data' : telemetry.osName}</span>
    </div>
    <button
      type="button"
      class="btn quiet"
      aria-label={`Switch to ${nextTheme} theme`}
      title={`Switch to ${nextTheme} theme`}
      onclick={() => theme.set(nextTheme)}
    >
      <Icon name={nextTheme === 'dark' ? 'moon' : 'sun'} />
    </button>
  </footer>
</aside>

<style>
  aside {
    display: flex;
    flex-direction: column;
    min-width: 0;
    background: var(--bg);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 56px;
    padding: 0 16px;
    font: 600 18px/1 var(--font-display);
  }

  nav {
    display: grid;
    gap: 2px;
    padding: 8px;
  }

  nav button {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 34px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--r-control);
    background: none;
    color: var(--ink-2);
    text-align: left;
  }

  nav button:hover {
    background: var(--hover);
    color: var(--ink);
  }

  nav button[aria-current] {
    background: var(--surface);
    color: var(--ink);
    font-weight: 600;
  }

  .label {
    flex: 1;
  }

  .count {
    min-width: 20px;
    padding: 0 6px;
    border-radius: 10px;
    background: var(--bad-wash);
    color: var(--bad);
    font-size: 12px;
    font-weight: 600;
    line-height: 20px;
    text-align: center;
  }

  footer {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: auto;
    padding: 12px 8px 12px 16px;
  }

  .host {
    flex: 1;
    min-width: 0;
    line-height: 1.35;
  }

  .host strong,
  .host span {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .host strong {
    font-weight: 600;
  }

  .host span {
    color: var(--ink-3);
    font-size: 12px;
  }

  @media (max-width: 860px) {
    .brand span,
    .label,
    .count,
    .host {
      display: none;
    }
    .brand {
      padding: 0 14px;
    }
    footer {
      padding: 12px 8px;
    }
  }
</style>
