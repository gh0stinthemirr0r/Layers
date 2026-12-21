import type {
  AppConfig,
  DiagnosticRun,
  DrawerTab,
  HistoryDiff,
  HistorySummary,
  HoveredEntity,
  LayerMeta,
  LogEntry,
  SecurityFindings,
  TelemetryEvent,
  TestResult,
  ViewMode,
} from '../types';
import * as api from '../api/bridge';

export class TelemetryStore {
  layers = $state<LayerMeta[]>([]);
  selectedLayerIds = $state<number[]>([1, 2, 3, 4, 5, 6, 7]);
  focusedLayerId = $state<number | null>(null);
  hoveredLayerFromUI = $state<number | null>(null);
  hoveredEntity = $state<HoveredEntity | null>(null);

  runningLayerIds = $state<number[]>([]);
  isRunning = $state<boolean>(false);
  completedCount = $state<number>(0);
  totalToRun = $state<number>(0);

  liveResults = $state<Record<number, TestResult>>({});
  currentRun = $state<DiagnosticRun | null>(null);
  securitySnapshot = $state<SecurityFindings | null>(null);
  hostname = $state<string>('LOCAL-HOST');
  osName = $state<string>('windows');

  config = $state<AppConfig | null>(null);
  history = $state<HistorySummary[]>([]);
  historyDiff = $state<HistoryDiff | null>(null);

  logs = $state<LogEntry[]>([]);
  latencySeries = $state<number[]>([]);
  lastExportPath = $state<string>('');
  statusBanner = $state<string>('System ready — select layers and launch diagnostics');
  errorText = $state<string>('');

  viewMode = $state<ViewMode>('stack');
  bloomEnabled = $state<boolean>(true);
  autoOrbit = $state<boolean>(true);
  drawerOpen = $state<boolean>(true);
  tickerExpanded = $state<boolean>(false);
  activeTab = $state<DrawerTab>('detail');

  private logSeq = 1;
  private onPulseCallback: ((layer: number, ok: boolean) => void) | null = null;
  private onSonarCallback: (() => void) | null = null;

  get progressPct(): number {
    if (!this.isRunning && this.completedCount === 0) return 0;
    if (this.totalToRun === 0) return 0;
    return Math.round((this.completedCount / this.totalToRun) * 100);
  }

  get healthScore(): number {
    if (this.currentRun) return this.currentRun.health_score;
    const vals = Object.values(this.liveResults);
    if (vals.length === 0) return this.securitySnapshot ? Math.max(0, 100 - this.securitySnapshot.risk_score) : 0;
    const sum = vals.reduce((acc, r) => {
      if (r.status === 'Passed') return acc + 100;
      if (r.status === 'Warning') return acc + 78;
      if (r.status === 'Mixed') return acc + 55;
      if (r.status === 'Skipped') return acc + 80;
      return acc + 15;
    }, 0);
    return Math.round(sum / vals.length);
  }

  get allResultsList(): TestResult[] {
    return Object.values(this.liveResults).sort((a, b) => a.layer - b.layer);
  }

  get activeSecurity(): SecurityFindings | null {
    return this.currentRun?.security ?? this.securitySnapshot;
  }

  setSceneHooks(onPulse: (layer: number, ok: boolean) => void, onSonar: () => void) {
    this.onPulseCallback = onPulse;
    this.onSonarCallback = onSonar;
  }

  async init(): Promise<() => void> {
    this.layers = await api.fetchLayerCatalog();
    const unlisten = await api.subscribeTelemetry((evt) => this.handleTelemetry(evt));

    // Load config, history, and live network snapshot concurrently
    const [cfg, hist, snap] = await Promise.all([
      api.fetchConfig().catch(() => null),
      api.fetchHistory(30).catch(() => []),
      api.fetchLiveSnapshot().catch(() => null),
    ]);

    if (cfg) this.config = cfg;
    this.history = hist;
    if (snap) {
      this.securitySnapshot = snap.security;
      this.hostname = snap.hostname;
      this.osName = snap.os_name;
      this.pushLog(
        'info',
        null,
        `Discovered ${snap.security.network_details.length} interface(s) & ${snap.security.open_ports.length} open local port(s) on ${snap.hostname}`
      );
    }

    return unlisten;
  }

  toggleLayer(id: number) {
    if (this.selectedLayerIds.includes(id)) {
      this.selectedLayerIds = this.selectedLayerIds.filter((x) => x !== id);
    } else {
      this.selectedLayerIds = [...this.selectedLayerIds, id].sort((a, b) => a - b);
    }
  }

  selectAll() {
    this.selectedLayerIds = [1, 2, 3, 4, 5, 6, 7];
  }

  clearSelection() {
    this.selectedLayerIds = [];
  }

  focusLayer(id: number | null) {
    this.focusedLayerId = id;
    if (id !== null) {
      this.drawerOpen = true;
      this.activeTab = 'detail';
    }
  }

  async runTests(layers?: number[]) {
    const targetLayers = layers ?? (this.selectedLayerIds.length > 0 ? [...this.selectedLayerIds] : [1, 2, 3, 4, 5, 6, 7]);
    if (this.isRunning) return;

    this.errorText = '';
    this.isRunning = true;
    this.completedCount = 0;
    this.totalToRun = targetLayers.length;
    this.liveResults = {};
    this.currentRun = null;
    this.latencySeries = [];
    this.statusBanner = `Probing ${targetLayers.length} OSI layer(s)...`;
    this.onSonarCallback?.();

    try {
      const run = await api.startDiagnosticRun(targetLayers);
      this.currentRun = run;
      const map: Record<number, TestResult> = {};
      for (const r of run.results) map[r.layer] = r;
      this.liveResults = map;
      if (run.security) this.securitySnapshot = run.security;
      this.history = await api.fetchHistory(30).catch(() => this.history);
    } catch (err) {
      const msg = String(err);
      if (!msg.toLowerCase().includes('cancelled')) {
        this.errorText = msg;
        this.pushLog('error', null, msg);
      }
      this.statusBanner = msg.toLowerCase().includes('cancelled') ? 'Run cancelled' : 'Diagnostic run encountered an error';
    } finally {
      this.isRunning = false;
      this.runningLayerIds = [];
    }
  }

  async cancelRun() {
    await api.cancelDiagnosticRun();
  }

  async updateConfig(next: AppConfig) {
    this.errorText = '';
    try {
      this.config = await api.saveConfig(next);
      this.pushLog('info', null, 'Configuration saved to disk');
    } catch (err) {
      this.errorText = String(err);
    }
  }

  async resetConfigToDefaults() {
    try {
      this.config = await api.resetConfig();
      this.pushLog('info', null, 'Configuration reset to defaults');
    } catch (err) {
      this.errorText = String(err);
    }
  }

  async loadHistoryRun(id: string) {
    try {
      const run = await api.fetchHistoryRun(id);
      this.currentRun = run;
      const map: Record<number, TestResult> = {};
      for (const r of run.results) map[r.layer] = r;
      this.liveResults = map;
      if (run.security) this.securitySnapshot = run.security;
      this.activeTab = 'detail';
      this.drawerOpen = true;
      this.pushLog('info', null, `Loaded historical run ${id}`);
    } catch (err) {
      this.errorText = String(err);
    }
  }

  async diffHistory(baseId: string, compareId: string) {
    try {
      this.historyDiff = await api.compareHistoryRuns(baseId, compareId);
    } catch (err) {
      this.errorText = String(err);
    }
  }

  async exportCurrent(format: string) {
    if (!this.currentRun) {
      this.errorText = 'Run diagnostics first before exporting a report.';
      return;
    }
    this.errorText = '';
    try {
      const path = await api.exportReportFile(this.currentRun, format);
      this.lastExportPath = path;
      this.pushLog('info', null, `Exported ${format.toUpperCase()} report → ${path}`);
    } catch (err) {
      this.errorText = String(err);
    }
  }

  async revealFile(path: string) {
    try {
      await api.openPathInExplorer(path);
    } catch (err) {
      this.errorText = String(err);
    }
  }

  private pushLog(level: string, layer: number | null, message: string, timestamp?: string) {
    const entry: LogEntry = {
      id: this.logSeq++,
      level,
      layer,
      message,
      timestamp: timestamp ?? new Date().toISOString(),
    };
    this.logs = [entry, ...this.logs].slice(0, 120);
  }

  private handleTelemetry(evt: TelemetryEvent) {
    switch (evt.event) {
      case 'RunStarted':
        this.runningLayerIds = [];
        this.totalToRun = evt.data.total_layers;
        this.completedCount = 0;
        this.onSonarCallback?.();
        break;
      case 'LayerStarted':
        if (!this.runningLayerIds.includes(evt.data.layer)) {
          this.runningLayerIds = [...this.runningLayerIds, evt.data.layer];
        }
        this.statusBanner = `Scanning Layer ${evt.data.layer}${evt.data.attempt > 1 ? ` (retry ${evt.data.attempt})` : ''}...`;
        break;
      case 'ProbePulse':
        this.onPulseCallback?.(evt.data.layer, evt.data.ok);
        if (evt.data.latency_ms > 0) {
          this.latencySeries = [...this.latencySeries.slice(-47), evt.data.latency_ms];
        }
        break;
      case 'LayerCompleted':
        this.runningLayerIds = this.runningLayerIds.filter((id) => id !== evt.data.layer);
        this.completedCount = evt.data.completed_count;
        this.liveResults = {
          ...this.liveResults,
          [evt.data.layer]: evt.data.result,
        };
        if (evt.data.result.metrics.latency_ms > 0) {
          this.latencySeries = [...this.latencySeries.slice(-47), evt.data.result.metrics.latency_ms];
        }
        this.onPulseCallback?.(
          evt.data.layer,
          evt.data.result.status !== 'Failed'
        );
        break;
      case 'SecurityCompleted':
        this.securitySnapshot = evt.data.findings;
        break;
      case 'RunCompleted':
        this.currentRun = evt.data.run;
        this.isRunning = false;
        this.runningLayerIds = [];
        this.statusBanner = `Complete · Health ${evt.data.run.health_score}/100 · ${Math.round(evt.data.run.duration_ms)}ms`;
        this.onSonarCallback?.();
        break;
      case 'RunCancelled':
        this.isRunning = false;
        this.runningLayerIds = [];
        this.statusBanner = 'Diagnostic run cancelled';
        break;
      case 'Log':
        this.pushLog(evt.data.level, evt.data.layer, evt.data.message, evt.data.timestamp);
        break;
    }
  }
}

export const telemetry = new TelemetryStore();
