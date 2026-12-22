import type {
  AppConfig,
  DiagnosticRun,
  HistoryDiff,
  HistorySummary,
  LayerMeta,
  LogEntry,
  Notice,
  Page,
  ReportFormat,
  SecurityFindings,
  TelemetryEvent,
  TestResult,
} from '../types';
import * as api from '../api/bridge';

const ALL_LAYERS = [1, 2, 3, 4, 5, 6, 7];
const HISTORY_LIMIT = 100;

/** Tauri rejects with plain strings, the browser preview with Error objects. */
function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export class TelemetryStore {
  page = $state<Page>('diagnostics');
  logOpen = $state(false);
  notice = $state<Notice | null>(null);

  layers = $state<LayerMeta[]>([]);
  selectedLayerIds = $state<number[]>([...ALL_LAYERS]);
  focusedLayerId = $state<number | null>(null);
  hoveredLayerId = $state<number | null>(null);
  hoveredCheck = $state<number | null>(null);

  isRunning = $state(false);
  wasCancelled = $state(false);
  runningLayerIds = $state<number[]>([]);
  completedCount = $state(0);
  totalToRun = $state(0);

  liveResults = $state<Record<number, TestResult>>({});
  currentRun = $state<DiagnosticRun | null>(null);
  /** True while a run opened from History is on screen. */
  viewingSaved = $state(false);
  securitySnapshot = $state<SecurityFindings | null>(null);
  hostname = $state('');
  osName = $state('');

  config = $state<AppConfig | null>(null);
  history = $state<HistorySummary[]>([]);
  historyDiff = $state<HistoryDiff | null>(null);
  logs = $state<LogEntry[]>([]);

  /** The row that gets keyboard focus back when a layer is closed. */
  returnToLayerId: number | null = null;
  private logSeq = 1;

  readonly isPreview = !api.isTauriEnv();

  get results(): TestResult[] {
    return Object.values(this.liveResults).sort((a, b) => a.layer - b.layer);
  }

  get activeSecurity(): SecurityFindings | null {
    return this.currentRun?.security ?? this.securitySnapshot;
  }

  get focusedLayer(): LayerMeta | null {
    return this.layers.find((l) => l.id === this.focusedLayerId) ?? null;
  }

  async init(): Promise<() => void> {
    const unlisten = await api.subscribeTelemetry((evt) => this.handleTelemetry(evt));
    try {
      this.layers = await api.fetchLayerCatalog();
    } catch (err) {
      this.fail('Could not load the layer list', err);
    }

    const [config, history] = await Promise.all([
      api.fetchConfig().catch((err) => (this.fail('Could not load settings', err), null)),
      api.fetchHistory(HISTORY_LIMIT).catch((err) => (this.fail('Could not load saved runs', err), [])),
    ]);
    this.config = config;
    this.history = history;

    // The snapshot scans adapters and ports, so it can take a few seconds.
    // Everything else is usable while it runs.
    void api
      .fetchLiveSnapshot()
      .then((snap) => {
        if (!snap) return;
        this.securitySnapshot = snap.security;
        this.hostname = snap.hostname;
        this.osName = snap.os_name;
        this.log(
          'info',
          null,
          `Found ${snap.security.network_details.length} network interfaces and ${snap.security.open_ports.length} listening ports on ${snap.hostname}`
        );
      })
      .catch((err) => this.fail('Could not scan this computer', err));

    return unlisten;
  }

  go(page: Page) {
    // Choosing Diagnostics again leaves the open layer and shows all of them.
    if (page === 'diagnostics' && this.page === page) this.focusLayer(null);
    if (page !== this.page) this.notice = null;
    this.page = page;
    this.hoveredLayerId = null;
    this.hoveredCheck = null;
  }

  /** Goes back to the table and puts the keyboard on the row that was open. */
  closeLayer() {
    this.returnToLayerId = this.focusedLayerId;
    this.focusLayer(null);
  }

  focusLayer(id: number | null) {
    this.focusedLayerId = id;
    this.hoveredCheck = null;
  }

  toggleLayer(id: number) {
    this.selectedLayerIds = this.selectedLayerIds.includes(id)
      ? this.selectedLayerIds.filter((x) => x !== id)
      : [...this.selectedLayerIds, id].sort((a, b) => a - b);
  }

  toggleAllLayers() {
    this.selectedLayerIds = this.selectedLayerIds.length === ALL_LAYERS.length ? [] : [...ALL_LAYERS];
  }

  async runTests(layers: number[] = this.selectedLayerIds) {
    if (this.isRunning || layers.length === 0) return;

    this.notice = null;
    this.isRunning = true;
    this.wasCancelled = false;
    this.viewingSaved = false;
    this.completedCount = 0;
    this.totalToRun = layers.length;
    this.liveResults = {};
    this.currentRun = null;

    try {
      this.show(await api.startDiagnosticRun([...layers]));
      this.history = await api.fetchHistory(HISTORY_LIMIT).catch(() => this.history);
    } catch (err) {
      if (messageOf(err).toLowerCase().includes('cancelled')) this.wasCancelled = true;
      else this.fail('The run stopped early', err);
    } finally {
      this.isRunning = false;
      this.runningLayerIds = [];
    }
  }

  async cancelRun() {
    await api.cancelDiagnosticRun().catch((err) => this.fail('Could not cancel the run', err));
  }

  async updateConfig(next: AppConfig): Promise<boolean> {
    try {
      this.config = await api.saveConfig(next);
      this.notice = { tone: 'info', title: 'Settings saved' };
      return true;
    } catch (err) {
      this.fail('Settings were not saved', err);
      return false;
    }
  }

  async resetConfigToDefaults(): Promise<boolean> {
    try {
      this.config = await api.resetConfig();
      this.notice = { tone: 'info', title: 'Settings reset to defaults' };
      return true;
    } catch (err) {
      this.fail('Settings were not reset', err);
      return false;
    }
  }

  async openSavedRun(id: string) {
    try {
      this.show(await api.fetchHistoryRun(id));
      this.viewingSaved = this.history[0]?.id !== id;
      this.wasCancelled = false;
      this.focusLayer(null);
      this.go('diagnostics');
    } catch (err) {
      this.fail('Could not open the saved run', err);
    }
  }

  async compareRuns(baseId: string, compareId: string) {
    try {
      this.historyDiff = await api.compareHistoryRuns(baseId, compareId);
    } catch (err) {
      this.fail('Could not compare the runs', err);
    }
  }

  async exportCurrent(format: ReportFormat) {
    if (!this.currentRun) return;
    try {
      const path = await api.exportReportFile($state.snapshot(this.currentRun) as DiagnosticRun, format);
      this.notice = { tone: 'info', title: `${format.toUpperCase()} report saved`, path };
      this.log('info', null, `Saved ${format.toUpperCase()} report to ${path}`);
    } catch (err) {
      this.fail('The report was not saved', err);
    }
  }

  async revealFile(path: string) {
    await api.openPathInExplorer(path).catch((err) => this.fail('Could not open the folder', err));
  }

  private show(run: DiagnosticRun) {
    this.currentRun = run;
    this.liveResults = Object.fromEntries(run.results.map((r) => [r.layer, r]));
  }

  private fail(title: string, err: unknown) {
    const detail = messageOf(err);
    this.notice = { tone: 'error', title, detail };
    this.log('error', null, `${title}: ${detail}`);
  }

  private log(level: string, layer: number | null, message: string, timestamp = new Date().toISOString()) {
    this.logs = [{ id: this.logSeq++, level, layer, message, timestamp }, ...this.logs].slice(0, 200);
  }

  private handleTelemetry(evt: TelemetryEvent) {
    switch (evt.event) {
      case 'RunStarted':
        this.runningLayerIds = [];
        this.totalToRun = evt.data.total_layers;
        this.completedCount = 0;
        break;
      case 'LayerStarted':
        if (!this.runningLayerIds.includes(evt.data.layer)) {
          this.runningLayerIds = [...this.runningLayerIds, evt.data.layer];
        }
        break;
      case 'LayerCompleted':
        this.runningLayerIds = this.runningLayerIds.filter((id) => id !== evt.data.layer);
        this.completedCount = evt.data.completed_count;
        this.liveResults = { ...this.liveResults, [evt.data.layer]: evt.data.result };
        break;
      case 'SecurityCompleted':
        this.securitySnapshot = evt.data.findings;
        break;
      case 'Log':
        this.log(evt.data.level, evt.data.layer, evt.data.message, evt.data.timestamp);
        break;
      // ProbePulse only drove the old particle effect. RunCompleted and
      // RunCancelled are covered by the promise that runTests awaits.
    }
  }
}

export const telemetry = new TelemetryStore();
