<script lang="ts">
  import { tick } from 'svelte';
  import { joinNames, plural } from '../format';
  import { telemetry } from '../stores/telemetry.svelte';
  import type { Page, ReportFormat } from '../types';
  import Icon from './Icon.svelte';

  const titles: Record<Page, string> = {
    diagnostics: 'Diagnostics',
    network: 'Network',
    security: 'Security',
    history: 'History',
    settings: 'Settings',
  };

  const formats: { id: ReportFormat; label: string; use: string }[] = [
    { id: 'pdf', label: 'PDF', use: 'Print or attach to a ticket' },
    { id: 'html', label: 'HTML', use: 'Open in a browser' },
    { id: 'csv', label: 'CSV', use: 'Open in a spreadsheet' },
    { id: 'json', label: 'JSON', use: 'Full data for scripts' },
    { id: 'md', label: 'Markdown', use: 'Paste into an issue or wiki' },
  ];

  let menuOpen = $state(false);
  let menuRoot = $state<HTMLDivElement>();

  let selected = $derived(telemetry.selectedLayerIds.length);
  let runLabel = $derived(selected === 7 || selected === 0 ? 'Run diagnostics' : `Run ${plural(selected, 'layer')}`);
  let runningNames = $derived(
    telemetry.layers.filter((l) => telemetry.runningLayerIds.includes(l.id)).map((l) => l.short_name)
  );
  let progressText = $derived(
    runningNames.length > 0
      ? `Checking ${joinNames(runningNames)}`
      : telemetry.completedCount === telemetry.totalToRun
        ? 'Checking open ports'
        : 'Starting'
  );

  function choose(format: ReportFormat) {
    menuOpen = false;
    void telemetry.exportCurrent(format);
  }

  async function toggleMenu() {
    menuOpen = !menuOpen;
    if (!menuOpen) return;
    await tick();
    menuRoot?.querySelector<HTMLButtonElement>('[role=menuitem]')?.focus();
  }

  function onMenuKey(e: KeyboardEvent) {
    if (!menuOpen) return;
    const items = [...(menuRoot?.querySelectorAll<HTMLButtonElement>('[role=menuitem]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      menuOpen = false;
      menuRoot?.querySelector('button')?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(at + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(at - 1 + items.length) % items.length]?.focus();
    }
  }
</script>

<svelte:window
  onpointerdown={(e) => {
    if (menuOpen && !menuRoot?.contains(e.target as Node)) menuOpen = false;
  }}
/>

<header>
  <h1>{titles[telemetry.page]}</h1>

  <div class="actions">
    {#if telemetry.isRunning}
      <span class="progress-text" role="status">
        {progressText}
        <span class="muted num">{telemetry.completedCount} of {telemetry.totalToRun}</span>
      </span>
      <button type="button" class="btn" onclick={() => telemetry.cancelRun()}>
        <Icon name="stop" size={14} /> Cancel
      </button>
    {:else}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="menu" bind:this={menuRoot} onkeydown={onMenuKey}>
        <button
          type="button"
          class="btn"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          disabled={!telemetry.currentRun}
          title={telemetry.currentRun ? undefined : 'Run diagnostics first'}
          onclick={toggleMenu}
        >
          <Icon name="export" /> Export report <Icon name="chevronDown" size={12} />
        </button>
        {#if menuOpen}
          <ul role="menu">
            {#each formats as format (format.id)}
              <li role="none">
                <button type="button" role="menuitem" onclick={() => choose(format.id)}>
                  <strong>{format.label}</strong>
                  <span>{format.use}</span>
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
      <button type="button" class="btn primary" disabled={selected === 0} onclick={() => telemetry.runTests()}>
        <Icon name="play" size={14} />
        {runLabel}
      </button>
    {/if}
  </div>

  {#if telemetry.isRunning}
    <div class="bar" style:transform="scaleX({Math.max(0.03, telemetry.completedCount / Math.max(1, telemetry.totalToRun))})"></div>
  {/if}
</header>

<style>
  header {
    position: relative;
    z-index: 20;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    flex-shrink: 0;
    height: 56px;
    padding: 0 20px 0 24px;
    border-bottom: 1px solid var(--line);
  }

  h1 {
    font-size: 18px;
  }

  .actions {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .progress-text {
    overflow: hidden;
    margin-right: 8px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .progress-text .muted {
    margin-left: 8px;
  }

  .bar {
    position: absolute;
    inset: auto 0 -1px;
    height: 2px;
    background: var(--data);
    transform-origin: left;
    transition: transform 0.3s ease-out;
  }

  .menu {
    position: relative;
  }

  ul {
    position: absolute;
    top: calc(100% + 4px);
    right: 0;
    width: 260px;
    padding: 4px;
    border: 1px solid var(--line);
    border-radius: var(--r-panel);
    background: var(--surface);
    box-shadow: var(--shadow-pop);
  }

  li button {
    display: grid;
    grid-template-columns: 76px 1fr;
    align-items: baseline;
    width: 100%;
    padding: 8px 10px;
    border: 0;
    border-radius: var(--r-control);
    background: none;
    text-align: left;
  }

  li button:hover,
  li button:focus-visible {
    background: var(--hover);
  }

  li strong {
    font-weight: 600;
  }

  li span {
    color: var(--ink-3);
    font-size: 12px;
  }
</style>
