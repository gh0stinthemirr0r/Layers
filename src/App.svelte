<script lang="ts">
  import { onMount } from 'svelte';
  import ActivityBar from './lib/components/ActivityBar.svelte';
  import Header from './lib/components/Header.svelte';
  import NoticeBar from './lib/components/NoticeBar.svelte';
  import Sidebar from './lib/components/Sidebar.svelte';
  import DiagnosticsPage from './lib/pages/DiagnosticsPage.svelte';
  import HistoryPage from './lib/pages/HistoryPage.svelte';
  import NetworkPage from './lib/pages/NetworkPage.svelte';
  import SecurityPage from './lib/pages/SecurityPage.svelte';
  import SettingsPage from './lib/pages/SettingsPage.svelte';
  import { telemetry } from './lib/stores/telemetry.svelte';
  import { theme } from './lib/stores/theme.svelte';

  onMount(() => {
    let unlisten: (() => void) | undefined;
    void telemetry.init().then((stop) => (unlisten = stop));
    return () => unlisten?.();
  });

  $effect.pre(() => {
    document.documentElement.dataset.theme = theme.resolved;
  });
</script>

<div class="app">
  <Sidebar />
  <div class="main">
    <Header />
    <NoticeBar />
    <main>
      {#if telemetry.page === 'diagnostics'}
        <DiagnosticsPage />
      {:else if telemetry.page === 'network'}
        <NetworkPage />
      {:else if telemetry.page === 'security'}
        <SecurityPage />
      {:else if telemetry.page === 'history'}
        <HistoryPage />
      {:else}
        <SettingsPage />
      {/if}
    </main>
    <ActivityBar />
  </div>
</div>

<style>
  .app {
    display: grid;
    grid-template-columns: 200px minmax(0, 1fr);
    height: 100%;
  }

  .main {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    border-left: 1px solid var(--line);
    background: var(--surface);
  }

  main {
    flex: 1;
    min-height: 0;
  }

  @media (max-width: 860px) {
    .app {
      grid-template-columns: 52px minmax(0, 1fr);
    }
  }
</style>
