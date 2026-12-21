export type TestStatus = 'Passed' | 'Failed' | 'Warning' | 'Skipped' | 'Mixed';

export interface TestMetrics {
  duration_ms: number;
  transfer_rate_mb_s: number;
  latency_ms: number;
  min_latency_ms: number;
  max_latency_ms: number;
  packet_loss_pct: number;
  response_time_ms: number;
  jitter_ms: number;
  reliability_pct: number;
  custom?: Record<string, unknown>;
}

export interface TestResult {
  layer: number;
  name: string;
  status: TestStatus;
  message: string;
  start_time: string;
  end_time: string;
  metrics: TestMetrics;
  sub_results: TestResult[];
  diagnostics?: Record<string, unknown> | null;
}

export interface LayerMeta {
  id: number;
  code: string;
  name: string;
  short_name: string;
  description: string;
  protocols: string[];
  dependencies: number[];
  color: string;
}

export interface NetworkInterfaceDetail {
  name: string;
  display_name: string;
  status: string;
  interface_type: string;
  mac_address: string;
  mtu: number | null;
  link_speed_mbps: number | null;
  ipv4_addresses: string[];
  ipv6_addresses: string[];
  tx_bytes: number;
  rx_bytes: number;
  tx_errors: number;
  rx_errors: number;
  is_primary: boolean;
  is_vpn: boolean;
  is_wireless: boolean;
  signal_strength: number | null;
  ssid: string | null;
}

export interface ArpNeighbor {
  interface: string;
  ip: string;
  mac: string;
  entry_type: string;
}

export interface PortInfo {
  port: number;
  protocol: string;
  service: string;
  is_vulnerable: boolean;
  risk_level: string;
  latency_ms: number;
  recommendation: string;
}

export interface VulnerabilityFinding {
  severity: string;
  category: string;
  title: string;
  detail: string;
  recommendation: string;
}

export interface SecurityFindings {
  risk_score: number;
  grade: string;
  network_details: NetworkInterfaceDetail[];
  open_ports: PortInfo[];
  vulnerabilities: VulnerabilityFinding[];
  arp_neighbors: ArpNeighbor[];
  scanned_at: string;
}

export interface DiagnosticRun {
  id: string;
  started_at: string;
  ended_at: string;
  duration_ms: number;
  selected_layers: number[];
  overall_status: TestStatus;
  health_score: number;
  results: TestResult[];
  security: SecurityFindings | null;
}

export interface HistorySummary {
  id: string;
  started_at: string;
  duration_ms: number;
  overall_status: TestStatus;
  health_score: number;
  selected_layers: number[];
  passed_count: number;
  warning_count: number;
  failed_count: number;
  risk_score: number;
}

export interface LayerDiffItem {
  layer: number;
  name: string;
  base_status: string;
  compare_status: string;
  status_changed: boolean;
  base_latency_ms: number;
  compare_latency_ms: number;
  latency_delta_ms: number;
  packet_loss_delta_pct: number;
}

export interface HistoryDiff {
  base_id: string;
  compare_id: string;
  health_score_delta: number;
  duration_delta_ms: number;
  items: LayerDiffItem[];
}

export interface LiveSnapshot {
  security: SecurityFindings;
  hostname: string;
  os_name: string;
  captured_at: string;
}

export interface RetryConfig {
  enabled: boolean;
  count: number;
  interval_ms: number;
  backoff_factor: number;
}

export interface LayerConfig {
  enabled: boolean;
  timeout_ms: number;
  targets: string[];
  priority: number;
  options: Record<string, unknown>;
  retry?: RetryConfig | null;
}

export interface AlertThresholds {
  latency_warning_ms: number;
  latency_error_ms: number;
  packet_loss_warning_pct: number;
  packet_loss_error_pct: number;
  signal_strength_warning: number;
  signal_strength_error: number;
  jitter_warning_ms: number;
  jitter_error_ms: number;
}

export interface AppConfig {
  default_report_format: string;
  global_timeout_ms: number;
  concurrent_mode: boolean;
  max_concurrent: number;
  stop_on_failure: boolean;
  save_history: boolean;
  history_retention: number;
  global_retry: RetryConfig;
  alert_thresholds: AlertThresholds;
  layer1: LayerConfig;
  layer2: LayerConfig;
  layer3: LayerConfig;
  layer4: LayerConfig;
  layer5: LayerConfig;
  layer6: LayerConfig;
  layer7: LayerConfig;
}

export type TelemetryEvent =
  | { event: 'RunStarted'; data: { run_id: string; layers: number[]; total_layers: number } }
  | { event: 'LayerStarted'; data: { run_id: string; layer: number; name: string; attempt: number } }
  | { event: 'ProbePulse'; data: { run_id: string; layer: number; target: string; latency_ms: number; ok: boolean } }
  | {
      event: 'LayerCompleted';
      data: {
        run_id: string;
        layer: number;
        completed_count: number;
        total_layers: number;
        result: TestResult;
      };
    }
  | { event: 'SecurityCompleted'; data: { run_id: string; findings: SecurityFindings } }
  | { event: 'RunCompleted'; data: { run: DiagnosticRun } }
  | { event: 'RunCancelled'; data: { run_id: string } }
  | { event: 'Log'; data: { level: string; layer: number | null; message: string; timestamp: string } };

export interface LogEntry {
  id: number;
  level: string;
  layer: number | null;
  message: string;
  timestamp: string;
}

export type ViewMode = 'stack' | 'exploded' | 'topology';
export type DrawerTab = 'detail' | 'security' | 'history' | 'config' | 'export';

export interface HoveredEntity {
  kind: 'layer' | 'satellite' | 'interface' | 'port' | 'endpoint';
  title: string;
  subtitle: string;
  status?: string;
  color: string;
  metric?: string;
  layerId?: number;
  screenX: number;
  screenY: number;
}
