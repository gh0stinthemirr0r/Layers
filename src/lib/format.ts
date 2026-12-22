import type { DiagnosticRun, LayerMeta, TestResult, TestStatus } from './types';

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function formatMs(ms: number): string {
  if (ms >= 10_000) return `${(ms / 1000).toFixed(0)} s`;
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)} s`;
  if (ms >= 100) return `${ms.toFixed(0)} ms`;
  return `${ms.toFixed(1)} ms`;
}

export function formatSignedMs(ms: number): string {
  if (Math.abs(ms) < 0.05) return 'No change';
  return `${ms > 0 ? '+' : '−'}${Math.abs(ms).toFixed(1)} ms`;
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleString([], {
    day: 'numeric',
    month: 'short',
    year: sameYear ? undefined : 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

const STATUS_LABELS: Record<TestStatus, string> = {
  Passed: 'Passed',
  Warning: 'Warning',
  Failed: 'Failed',
  Mixed: 'Partly failed',
  Skipped: 'Skipped',
};

export function statusLabel(status: TestStatus): string {
  return STATUS_LABELS[status] ?? status;
}

export type Tone = 'ok' | 'warn' | 'bad' | 'idle';

export function statusTone(status: TestStatus | undefined): Tone {
  switch (status) {
    case 'Passed':
      return 'ok';
    case 'Warning':
      return 'warn';
    case 'Failed':
    case 'Mixed':
      return 'bad';
    default:
      return 'idle';
  }
}

export function severityTone(severity: string): Tone {
  switch (severity.toLowerCase()) {
    case 'critical':
    case 'high':
      return 'bad';
    case 'medium':
      return 'warn';
    default:
      return 'idle';
  }
}

export function isProblem(status: TestStatus): boolean {
  return status === 'Failed' || status === 'Mixed' || status === 'Warning';
}

/** One plain sentence that sums up a finished set of layer results. */
export function summarize(
  results: TestResult[],
  layers: LayerMeta[]
): { title: string; detail: string; tone: Tone } {
  const nameOf = (r: TestResult) => layers.find((l) => l.id === r.layer)?.short_name ?? r.name;
  const failed = results.filter((r) => r.status === 'Failed' || r.status === 'Mixed').map(nameOf);
  const warned = results.filter((r) => r.status === 'Warning').map(nameOf);
  const passed = results.filter((r) => r.status === 'Passed').length;
  const total = results.length;

  if (failed.length === 0 && warned.length === 0) {
    const title = total === 1 ? `${nameOf(results[0])} passed` : `All ${total} layers passed`;
    return { title, detail: 'No layer reported a problem.', tone: 'ok' };
  }

  const notes: string[] = [];
  if (failed.length > 0) notes.push(`${joinNames(failed)} failed.`);
  if (warned.length > 0) notes.push(`${joinNames(warned)} finished with ${warned.length === 1 ? 'a warning' : 'warnings'}.`);
  return {
    title: `${passed} of ${total} layers passed`,
    detail: notes.join(' '),
    tone: failed.length > 0 ? 'bad' : 'warn',
  };
}

export interface Fact {
  label: string;
  value: string;
  mono?: boolean;
}

type Diagnostics = Record<string, unknown>;

const FACTS: { key: string; label: string; mono?: boolean; format?: (v: any, d: Diagnostics) => string }[] = [
  { key: 'error', label: 'Error' },
  { key: 'description', label: 'Adapter' },
  { key: 'type', label: 'Type' },
  { key: 'link_speed', label: 'Link speed' },
  { key: 'mac_address', label: 'MAC address', mono: true },
  { key: 'mtu', label: 'MTU' },
  { key: 'ipv4', label: 'IPv4', mono: true },
  { key: 'ipv6', label: 'IPv6', mono: true },
  { key: 'tx_bytes', label: 'Sent', format: formatBytes },
  { key: 'rx_bytes', label: 'Received', format: formatBytes },
  {
    key: 'rx_errors',
    label: 'Frame errors',
    format: (v, d) => String(Number(v) + Number(d.tx_errors ?? 0)),
  },
  { key: 'ssid', label: 'Wi-Fi network' },
  { key: 'signal_strength', label: 'Signal', format: (v, d) => `${v}% (minimum ${d.min_threshold ?? 0}%)` },
  { key: 'radio_type', label: 'Radio' },
  { key: 'channel', label: 'Channel' },
  { key: 'rx_rate', label: 'Receive rate', format: (v) => `${v} Mbps` },
  { key: 'tx_rate', label: 'Transmit rate', format: (v) => `${v} Mbps` },
  { key: 'neighbors', label: 'Neighbors', format: (v) => String((v as unknown[]).length) },
  { key: 'received', label: 'Replies', format: (v, d) => `${v} of ${d.sent}` },
  { key: 'jitter_ms', label: 'Jitter', format: formatMs },
  { key: 'packet_loss_pct', label: 'Packet loss', format: (v) => `${v}%` },
  { key: 'resolved_ips', label: 'Resolved to', mono: true },
  { key: 'peer_addr', label: 'Remote address', mono: true },
  { key: 'local_addr', label: 'Local address', mono: true },
  { key: 'response_bytes', label: 'Reply size', format: (v) => `${v} bytes` },
  { key: 'keepalive_enabled', label: 'Keepalive', format: (v) => (v ? 'Active' : 'Not active') },
  { key: 'reconnect_ms', label: 'Reconnect', format: formatMs },
  { key: 'grade', label: 'TLS grade' },
  { key: 'tls_version', label: 'Protocol' },
  { key: 'cipher_suite', label: 'Cipher suite', mono: true },
  { key: 'days_remaining', label: 'Certificate expires', format: (v) => `In ${plural(Number(v), 'day')}` },
  { key: 'issuer', label: 'Issued by' },
  { key: 'raw_bytes', label: 'Input size', format: formatBytes },
  { key: 'base64_bytes', label: 'Encoded size', format: formatBytes },
  { key: 'compressed_bytes', label: 'Compressed size', format: formatBytes },
  { key: 'throughput_mb_s', label: 'Throughput', format: (v) => `${v} MB/s` },
  { key: 'verified', label: 'Round trip', format: (v) => (v ? 'Data matches' : 'Data does not match') },
  { key: 'status_code', label: 'HTTP status' },
  { key: 'http_version', label: 'HTTP version' },
  { key: 'ttfb_ms', label: 'First byte', format: formatMs },
  { key: 'final_url', label: 'Final address', mono: true },
  { key: 'content_type', label: 'Content type' },
  { key: 'server', label: 'Server' },
];

/** The evidence a check collected, as labelled values in reading order. */
export function checkFacts(check: TestResult): Fact[] {
  const d = (check.diagnostics ?? {}) as Diagnostics;
  const facts: Fact[] = [];
  for (const field of FACTS) {
    const raw = d[field.key];
    if (raw === null || raw === undefined || raw === '') continue;
    if (Array.isArray(raw) && raw.length === 0) continue;
    if (field.key === 'final_url' && raw === d.url) continue;
    const value = field.format
      ? field.format(raw, d)
      : Array.isArray(raw)
        ? raw.join(', ')
        : String(raw);
    facts.push({ label: field.label, value, mono: field.mono });
  }
  return facts;
}

export function checkSamples(check: TestResult): number[] {
  const samples = (check.diagnostics as Diagnostics | null | undefined)?.samples_ms;
  return Array.isArray(samples) ? samples.filter((v): v is number => typeof v === 'number') : [];
}

const HEADER_NAMES: Record<string, string> = {
  hsts: 'Strict-Transport-Security',
  csp: 'Content-Security-Policy',
  x_frame: 'X-Frame-Options',
  x_content_type: 'X-Content-Type-Options',
  referrer_policy: 'Referrer-Policy',
};

export function checkHeaders(check: TestResult): { name: string; present: boolean }[] {
  const headers = (check.diagnostics as Diagnostics | null | undefined)?.security_headers;
  if (!headers || typeof headers !== 'object') return [];
  return Object.entries(HEADER_NAMES)
    .filter(([key]) => key in headers)
    .map(([key, name]) => ({ name, present: Boolean((headers as Record<string, boolean>)[key]) }));
}

export interface RemoteTarget {
  host: string;
  checks: number;
  status: TestStatus;
  /** Lowest latency any check measured to this host. */
  latency: number | null;
}

const STATUS_RANK: Record<TestStatus, number> = { Failed: 4, Mixed: 3, Warning: 2, Passed: 1, Skipped: 0 };

function hostOf(check: TestResult): string | null {
  const d = (check.diagnostics ?? {}) as Diagnostics;
  const raw = d.url ?? d.host ?? d.target ?? d.hostname;
  // Checks without diagnostics still carry their target at the end of the name.
  const text = typeof raw === 'string' ? raw : /^(ICMP|TCP|UDP|TLS|GET|Session|DNS)\b/.test(check.name) ? (check.name.split(' ').pop() ?? '') : '';
  if (!text) return null;
  const bare = text.replace(/^[a-z]+:\/\//i, '').split('/')[0];
  return bare.replace(/:\d+$/, '') || null;
}

/** Remote hosts contacted during a run, one entry per host. */
export function remoteTargets(run: DiagnosticRun | null): RemoteTarget[] {
  const byHost = new Map<string, RemoteTarget>();
  for (const layer of run?.results ?? []) {
    if (layer.layer < 3) continue;
    for (const check of layer.sub_results) {
      const host = hostOf(check);
      if (!host) continue;
      const ms = check.metrics.latency_ms > 0 ? check.metrics.latency_ms : null;
      const known = byHost.get(host);
      if (!known) {
        byHost.set(host, { host, checks: 1, status: check.status, latency: ms });
        continue;
      }
      known.checks += 1;
      if (STATUS_RANK[check.status] > STATUS_RANK[known.status]) known.status = check.status;
      if (ms !== null) known.latency = known.latency === null ? ms : Math.min(known.latency, ms);
    }
  }
  return [...byHost.values()];
}
