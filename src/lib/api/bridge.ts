import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type {
  AppConfig,
  DiagnosticRun,
  HistoryDiff,
  HistorySummary,
  LayerMeta,
  LiveSnapshot,
  SecurityFindings,
  TelemetryEvent,
  TestResult,
  TestStatus,
} from '../types';

export function isTauriEnv(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

const FALLBACK_CATALOG: LayerMeta[] = [
  { id: 1, code: 'L1', name: 'Physical Layer', short_name: 'Physical', description: 'Link carrier, interface state, TX/RX throughput & Wi-Fi RSSI signal telemetry', protocols: ['IEEE 802.3', '802.11', 'Link/Carrier'], dependencies: [], color: '#ff4d94' },
  { id: 2, code: 'L2', name: 'Data Link Layer', short_name: 'Data Link', description: 'MAC addressing, MTU validation, IP bindings & ARP neighbor discovery', protocols: ['Ethernet', 'ARP', 'MTU'], dependencies: [1], color: '#ff8a3d' },
  { id: 3, code: 'L3', name: 'Network Layer', short_name: 'Network', description: 'ICMP RTT/jitter/loss profiling, DNS resolution & default gateway routing', protocols: ['IPv4/IPv6', 'ICMP', 'DNS'], dependencies: [1, 2], color: '#facc15' },
  { id: 4, code: 'L4', name: 'Transport Layer', short_name: 'Transport', description: 'Concurrent TCP handshake latency & real UDP DNS wire-packet probes', protocols: ['TCP', 'UDP'], dependencies: [1, 2, 3], color: '#34d399' },
  { id: 5, code: 'L5', name: 'Session Layer', short_name: 'Session', description: 'Session lifecycle, TCP keepalive socket options & rapid reconnect delta', protocols: ['KeepAlive', 'Sockets', 'Reuse'], dependencies: [1, 2, 3, 4], color: '#22d3ee' },
  { id: 6, code: 'L6', name: 'Presentation Layer', short_name: 'Presentation', description: 'Live TLS handshake, X.509 cert grading & JSON/Base64/Gzip integrity', protocols: ['TLS 1.3', 'X.509', 'Gzip'], dependencies: [1, 2, 3, 4, 5], color: '#60a5fa' },
  { id: 7, code: 'L7', name: 'Application Layer', short_name: 'Application', description: 'HTTP/HTTPS endpoint timing, redirects & security header posture audit', protocols: ['HTTP/S', 'HSTS', 'CSP'], dependencies: [3, 4, 5, 6], color: '#a78bfa' },
];

const previewListeners = new Set<(event: TelemetryEvent) => void>();
let previewCancelRequested = false;

function emitPreview(evt: TelemetryEvent) {
  for (const fn of previewListeners) {
    fn(evt);
  }
}

function buildDemoSecurity(): SecurityFindings {
  return {
    risk_score: 32,
    grade: 'B',
    scanned_at: new Date().toISOString(),
    network_details: [
      {
        name: 'Ethernet',
        display_name: 'Ethernet',
        status: 'UP',
        interface_type: 'Ethernet',
        mac_address: 'a4:bb:6d:10:4e:22',
        mtu: 1500,
        link_speed_mbps: 2500,
        ipv4_addresses: ['192.168.1.42'],
        ipv6_addresses: ['fe80::204:a3ff:fe10:4e22'],
        tx_bytes: 4_821_390_120,
        rx_bytes: 18_420_112_840,
        tx_errors: 0,
        rx_errors: 0,
        is_primary: true,
        is_vpn: false,
        is_wireless: false,
        signal_strength: null,
        ssid: null,
      },
      {
        name: 'Wi-Fi',
        display_name: 'Wi-Fi 6E',
        status: 'UP',
        interface_type: 'Wireless',
        mac_address: 'dc:21:48:9f:3a:01',
        mtu: 1500,
        link_speed_mbps: 1201,
        ipv4_addresses: ['192.168.1.48'],
        ipv6_addresses: [],
        tx_bytes: 612_400_512,
        rx_bytes: 2_310_884_992,
        tx_errors: 0,
        rx_errors: 2,
        is_primary: false,
        is_vpn: false,
        is_wireless: true,
        signal_strength: 86,
        ssid: 'LAB-CORE-5G',
      },
      {
        name: 'Tailscale',
        display_name: 'Tailscale Tunnel',
        status: 'UP',
        interface_type: 'VPN',
        mac_address: '',
        mtu: 1280,
        link_speed_mbps: null,
        ipv4_addresses: ['100.84.19.7'],
        ipv6_addresses: [],
        tx_bytes: 128_512_000,
        rx_bytes: 484_219_200,
        tx_errors: 0,
        rx_errors: 0,
        is_primary: false,
        is_vpn: true,
        is_wireless: false,
        signal_strength: null,
        ssid: null,
      },
    ],
    open_ports: [
      { port: 22, protocol: 'TCP', service: 'SSH', is_vulnerable: false, risk_level: 'Low', latency_ms: 0.4, recommendation: 'Enforce key-based authentication and disable password login.' },
      { port: 443, protocol: 'TCP', service: 'HTTPS', is_vulnerable: false, risk_level: 'Low', latency_ms: 0.3, recommendation: 'Keep TLS certificates renewed and prefer TLS 1.3.' },
      { port: 445, protocol: 'TCP', service: 'SMB', is_vulnerable: true, risk_level: 'High', latency_ms: 0.5, recommendation: 'Disable SMBv1, enforce signing, and firewall 445 from WAN.' },
      { port: 3389, protocol: 'TCP', service: 'RDP', is_vulnerable: true, risk_level: 'Critical', latency_ms: 0.6, recommendation: 'Require VPN/Zero-Trust tunnel and Network Level Authentication (NLA).' },
      { port: 8080, protocol: 'TCP', service: 'HTTP-ALT', is_vulnerable: false, risk_level: 'Low', latency_ms: 0.4, recommendation: 'Ensure dev proxies/services are not exposed on public interfaces.' },
    ],
    vulnerabilities: [
      {
        severity: 'Critical',
        category: 'Exposed Service',
        title: 'Port 3389 (RDP) listening locally',
        detail: 'TCP port 3389 (RDP) accepted a loopback connection in 0.6ms.',
        recommendation: 'Require VPN/Zero-Trust tunnel and Network Level Authentication (NLA).',
      },
      {
        severity: 'High',
        category: 'Exposed Service',
        title: 'Port 445 (SMB) listening locally',
        detail: 'TCP port 445 (SMB) accepted a loopback connection in 0.5ms.',
        recommendation: 'Disable SMBv1, enforce signing, and firewall 445 from WAN.',
      },
    ],
    arp_neighbors: [
      { interface: '192.168.1.42', ip: '192.168.1.1', mac: '04:d4:c4:88:12:01', entry_type: 'dynamic' },
      { interface: '192.168.1.42', ip: '192.168.1.12', mac: 'b8:27:eb:44:9a:1c', entry_type: 'dynamic' },
      { interface: '192.168.1.42', ip: '192.168.1.25', mac: 'f0:9f:c2:11:3d:88', entry_type: 'dynamic' },
    ],
  };
}

function buildDemoConfig(): AppConfig {
  return {
    default_report_format: 'pdf',
    global_timeout_ms: 30000,
    concurrent_mode: true,
    max_concurrent: 4,
    stop_on_failure: false,
    save_history: true,
    history_retention: 40,
    global_retry: { enabled: true, count: 2, interval_ms: 350, backoff_factor: 1.6 },
    alert_thresholds: {
      latency_warning_ms: 100,
      latency_error_ms: 350,
      packet_loss_warning_pct: 2,
      packet_loss_error_pct: 10,
      signal_strength_warning: 50,
      signal_strength_error: 25,
      jitter_warning_ms: 20,
      jitter_error_ms: 60,
    },
    layer1: { enabled: true, timeout_ms: 8000, targets: [], priority: 1, options: { attempt_count: 2, min_signal_strength: 45 } },
    layer2: { enabled: true, timeout_ms: 6000, targets: [], priority: 2, options: { check_mac: true, check_mtu: true, check_arp: true } },
    layer3: { enabled: true, timeout_ms: 12000, targets: ['1.1.1.1', '8.8.8.8'], priority: 3, options: { hostname: 'cloudflare.com', ping_count: 4 } },
    layer4: { enabled: true, timeout_ms: 10000, targets: ['1.1.1.1:443', '8.8.8.8:53'], priority: 4, options: { udp_addr: '8.8.8.8:53' } },
    layer5: { enabled: true, timeout_ms: 10000, targets: ['1.1.1.1:443', 'github.com:443'], priority: 5, options: { check_keepalive: true, check_reconnect: true } },
    layer6: { enabled: true, timeout_ms: 12000, targets: ['cloudflare.com:443', 'github.com:443'], priority: 6, options: { check_compression: true, check_encoding: true } },
    layer7: { enabled: true, timeout_ms: 15000, targets: ['https://www.cloudflare.com', 'https://www.google.com', 'https://api.github.com'], priority: 7, options: { verify_ssl: true, follow_redirects: true, http_method: 'GET' } },
  };
}

function buildDemoResults(selectedLayers: number[]): TestResult[] {
  const now = new Date().toISOString();
  const catalog: Record<number, TestResult> = {
    1: {
      layer: 1,
      name: 'Physical Layer',
      status: 'Passed',
      message: '3 active physical/virtual link(s) detected — total TX 5.18 GB / RX 19.75 GB, 2 frame error(s).',
      start_time: now,
      end_time: now,
      metrics: { duration_ms: 142, transfer_rate_mb_s: 0, latency_ms: 0, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 0, jitter_ms: 0, reliability_pct: 100 },
      sub_results: [
        {
          layer: 1, name: 'Ethernet Link', status: 'Passed', message: 'Ethernet link UP (2.5 Gbps) — a4:bb:6d:10:4e:22 | TX 4.49 GB / RX 17.15 GB',
          start_time: now, end_time: now,
          metrics: { duration_ms: 42, transfer_rate_mb_s: 0, latency_ms: 0, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 0, jitter_ms: 0, reliability_pct: 100 },
          sub_results: [],
          diagnostics: { interface: 'Ethernet', type: 'Ethernet', status: 'Up', mac_address: 'a4:bb:6d:10:4e:22', tx_bytes: 4_821_390_120, rx_bytes: 18_420_112_840 },
        },
        {
          layer: 1, name: 'Wi-Fi Signal', status: 'Passed', message: "Wi-Fi signal 86% on 'LAB-CORE-5G' (min 45%)",
          start_time: now, end_time: now,
          metrics: { duration_ms: 38, transfer_rate_mb_s: 0, latency_ms: 0, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 0, jitter_ms: 0, reliability_pct: 86 },
          sub_results: [],
          diagnostics: { interface: 'Wi-Fi', ssid: 'LAB-CORE-5G', signal_strength: 86, min_threshold: 45, radio_type: '802.11ax', channel: '36' },
        },
        {
          layer: 1, name: 'Tailscale Link', status: 'Passed', message: 'VPN link UP (active) — TX 122.5 MB / RX 461.8 MB',
          start_time: now, end_time: now,
          metrics: { duration_ms: 21, transfer_rate_mb_s: 0, latency_ms: 0, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 0, jitter_ms: 0, reliability_pct: 100 },
          sub_results: [],
          diagnostics: { interface: 'Tailscale', type: 'VPN', status: 'Up', tx_bytes: 128_512_000, rx_bytes: 484_219_200, is_vpn: true },
        },
      ],
    },
    2: {
      layer: 2,
      name: 'Data Link Layer',
      status: 'Passed',
      message: 'Validated 3 bound interface(s) and discovered 3 ARP neighbor(s).',
      start_time: now,
      end_time: now,
      metrics: { duration_ms: 68, transfer_rate_mb_s: 0, latency_ms: 0, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 0, jitter_ms: 0, reliability_pct: 100 },
      sub_results: [
        { layer: 2, name: 'Ethernet Frame/MAC', status: 'Passed', message: 'Ethernet MAC a4:bb:6d:10:4e:22 — 1 IPv4 / 1 IPv6 address(es)', start_time: now, end_time: now, metrics: { duration_ms: 14, transfer_rate_mb_s: 0, latency_ms: 0, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 0, jitter_ms: 0, reliability_pct: 100 }, sub_results: [] },
        { layer: 2, name: 'ARP Neighbor Table', status: 'Passed', message: '3 resolved L2 neighbor entry(ies) cached', start_time: now, end_time: now, metrics: { duration_ms: 28, transfer_rate_mb_s: 0, latency_ms: 0, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 0, jitter_ms: 0, reliability_pct: 100 }, sub_results: [] },
      ],
    },
    3: {
      layer: 3,
      name: 'Network Layer',
      status: 'Passed',
      message: 'ICMP avg 13.4ms, jitter 1.5ms, max loss 0% — gateway 192.168.1.1',
      start_time: now,
      end_time: now,
      metrics: { duration_ms: 312, transfer_rate_mb_s: 0, latency_ms: 13.4, min_latency_ms: 10.6, max_latency_ms: 17.4, packet_loss_pct: 0, response_time_ms: 13.4, jitter_ms: 1.5, reliability_pct: 100 },
      sub_results: [
        {
          layer: 3, name: 'ICMP Ping 1.1.1.1', status: 'Passed', message: 'avg 11.6ms (min 10.6 / max 12.8), jitter 1.2ms, loss 0% (4/4)',
          start_time: now, end_time: now,
          metrics: { duration_ms: 140, transfer_rate_mb_s: 0, latency_ms: 11.6, min_latency_ms: 10.6, max_latency_ms: 12.8, packet_loss_pct: 0, response_time_ms: 11.6, jitter_ms: 1.2, reliability_pct: 100 },
          sub_results: [],
          diagnostics: { target: '1.1.1.1', samples_ms: [11.2, 12.8, 10.6, 11.9], min_ms: 10.6, avg_ms: 11.6, max_ms: 12.8, jitter_ms: 1.2, packet_loss_pct: 0 },
        },
        {
          layer: 3, name: 'ICMP Ping 8.8.8.8', status: 'Passed', message: 'avg 15.2ms (min 13.8 / max 17.4), jitter 1.8ms, loss 0% (4/4)',
          start_time: now, end_time: now,
          metrics: { duration_ms: 152, transfer_rate_mb_s: 0, latency_ms: 15.2, min_latency_ms: 13.8, max_latency_ms: 17.4, packet_loss_pct: 0, response_time_ms: 15.2, jitter_ms: 1.8, reliability_pct: 100 },
          sub_results: [],
          diagnostics: { target: '8.8.8.8', samples_ms: [14.1, 17.4, 13.8, 15.5], min_ms: 13.8, avg_ms: 15.2, max_ms: 17.4, jitter_ms: 1.8, packet_loss_pct: 0 },
        },
        {
          layer: 3, name: 'DNS Lookup cloudflare.com', status: 'Passed', message: 'Resolved 2 address(es) in 8.4ms: 104.16.132.229, 104.16.133.229',
          start_time: now, end_time: now,
          metrics: { duration_ms: 8.4, transfer_rate_mb_s: 0, latency_ms: 8.4, min_latency_ms: 8.4, max_latency_ms: 8.4, packet_loss_pct: 0, response_time_ms: 8.4, jitter_ms: 0, reliability_pct: 100 },
          sub_results: [],
        },
      ],
    },
    4: {
      layer: 4,
      name: 'Transport Layer',
      status: 'Passed',
      message: '3/3 transport socket probe(s) succeeded — avg handshake 14.1ms',
      start_time: now,
      end_time: now,
      metrics: { duration_ms: 94, transfer_rate_mb_s: 0, latency_ms: 14.1, min_latency_ms: 11.4, max_latency_ms: 17.8, packet_loss_pct: 0, response_time_ms: 14.1, jitter_ms: 0, reliability_pct: 100 },
      sub_results: [
        { layer: 4, name: 'TCP 1.1.1.1:443', status: 'Passed', message: '3-way handshake complete in 11.4ms → 1.1.1.1:443', start_time: now, end_time: now, metrics: { duration_ms: 11.4, transfer_rate_mb_s: 0, latency_ms: 11.4, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 11.4, jitter_ms: 0, reliability_pct: 100 }, sub_results: [] },
        { layer: 4, name: 'TCP 8.8.8.8:53', status: 'Passed', message: '3-way handshake complete in 17.8ms → 8.8.8.8:53', start_time: now, end_time: now, metrics: { duration_ms: 17.8, transfer_rate_mb_s: 0, latency_ms: 17.8, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 17.8, jitter_ms: 0, reliability_pct: 100 }, sub_results: [] },
        { layer: 4, name: 'UDP DNS 8.8.8.8:53', status: 'Passed', message: 'Valid DNS UDP datagram reply (45 bytes) in 13.1ms', start_time: now, end_time: now, metrics: { duration_ms: 13.1, transfer_rate_mb_s: 0, latency_ms: 13.1, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 13.1, jitter_ms: 0, reliability_pct: 100 }, sub_results: [] },
      ],
    },
    5: {
      layer: 5,
      name: 'Session Layer',
      status: 'Passed',
      message: 'Verified lifecycle, keepalive & teardown across 2 session target(s) — avg 18.9ms',
      start_time: now,
      end_time: now,
      metrics: { duration_ms: 112, transfer_rate_mb_s: 0, latency_ms: 18.9, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 18.9, jitter_ms: 0, reliability_pct: 100 },
      sub_results: [
        { layer: 5, name: 'Session 1.1.1.1:443', status: 'Passed', message: 'Session established in 12.1ms (keepalive: active), reconnect 10.6ms', start_time: now, end_time: now, metrics: { duration_ms: 22.7, transfer_rate_mb_s: 0, latency_ms: 12.1, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 12.1, jitter_ms: 0, reliability_pct: 100 }, sub_results: [] },
        { layer: 5, name: 'Session github.com:443', status: 'Passed', message: 'Session established in 25.7ms (keepalive: active), reconnect 23.2ms', start_time: now, end_time: now, metrics: { duration_ms: 48.9, transfer_rate_mb_s: 0, latency_ms: 25.7, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 25.7, jitter_ms: 0, reliability_pct: 100 }, sub_results: [] },
      ],
    },
    6: {
      layer: 6,
      name: 'Presentation Layer',
      status: 'Passed',
      message: 'TLS/X.509 inspection on 2 endpoint(s) (avg handshake 34.2ms) + encoding/compression pipelines',
      start_time: now,
      end_time: now,
      metrics: { duration_ms: 186, transfer_rate_mb_s: 412.6, latency_ms: 34.2, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 34.2, jitter_ms: 0, reliability_pct: 100 },
      sub_results: [
        {
          layer: 6, name: 'TLS cloudflare.com', status: 'Passed', message: 'Grade A+ — TLS 1.3 / TLS13_AES_256_GCM_SHA384 in 28.4ms (62d to cert expiry)',
          start_time: now, end_time: now,
          metrics: { duration_ms: 41.2, transfer_rate_mb_s: 0, latency_ms: 28.4, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 28.4, jitter_ms: 0, reliability_pct: 100 },
          sub_results: [],
          diagnostics: { host: 'cloudflare.com', tls_version: 'TLS 1.3', cipher_suite: 'TLS13_AES_256_GCM_SHA384', grade: 'A+', days_remaining: 62 },
        },
        {
          layer: 6, name: 'TLS github.com', status: 'Passed', message: 'Grade A+ — TLS 1.3 / TLS13_AES_128_GCM_SHA256 in 40.0ms (78d to cert expiry)',
          start_time: now, end_time: now,
          metrics: { duration_ms: 63.1, transfer_rate_mb_s: 0, latency_ms: 40.0, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 40.0, jitter_ms: 0, reliability_pct: 100 },
          sub_results: [],
          diagnostics: { host: 'github.com', tls_version: 'TLS 1.3', cipher_suite: 'TLS13_AES_128_GCM_SHA256', grade: 'A+', days_remaining: 78 },
        },
        {
          layer: 6, name: 'Gzip Compression Pipeline', status: 'Passed', message: '64 KB round-trip verified — ratio 0.14x (412.6 MB/s)',
          start_time: now, end_time: now,
          metrics: { duration_ms: 0.3, transfer_rate_mb_s: 412.6, latency_ms: 0.3, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 0.3, jitter_ms: 0, reliability_pct: 100 },
          sub_results: [],
        },
      ],
    },
    7: {
      layer: 7,
      name: 'Application Layer',
      status: 'Warning',
      message: '3/3 HTTP/S endpoint(s) healthy — avg response 112.4ms',
      start_time: now,
      end_time: now,
      metrics: { duration_ms: 215, transfer_rate_mb_s: 0, latency_ms: 112.4, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 112.4, jitter_ms: 0, reliability_pct: 100 },
      sub_results: [
        {
          layer: 7, name: 'GET https://www.cloudflare.com', status: 'Passed', message: 'HTTP 200 (HTTP/2.0) in 84.2ms — 5/5 security headers',
          start_time: now, end_time: now,
          metrics: { duration_ms: 84.2, transfer_rate_mb_s: 0, latency_ms: 84.2, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 84.2, jitter_ms: 0, reliability_pct: 100 },
          sub_results: [],
          diagnostics: { url: 'https://www.cloudflare.com', status_code: 200, security_headers: { hsts: true, csp: true, x_frame: true, x_content_type: true, referrer_policy: true } },
        },
        {
          layer: 7, name: 'GET https://api.github.com', status: 'Passed', message: 'HTTP 200 (HTTP/2.0) in 148.6ms — 4/5 security headers',
          start_time: now, end_time: now,
          metrics: { duration_ms: 148.6, transfer_rate_mb_s: 0, latency_ms: 148.6, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 148.6, jitter_ms: 0, reliability_pct: 100 },
          sub_results: [],
          diagnostics: { url: 'https://api.github.com', status_code: 200, security_headers: { hsts: true, csp: true, x_frame: true, x_content_type: true, referrer_policy: false } },
        },
        {
          layer: 7, name: 'GET https://www.google.com', status: 'Warning', message: 'HTTP 200 (HTTP/2.0) in 104.4ms — 1/5 security headers',
          start_time: now, end_time: now,
          metrics: { duration_ms: 104.4, transfer_rate_mb_s: 0, latency_ms: 104.4, min_latency_ms: 0, max_latency_ms: 0, packet_loss_pct: 0, response_time_ms: 104.4, jitter_ms: 0, reliability_pct: 100 },
          sub_results: [],
          diagnostics: { url: 'https://www.google.com', status_code: 200, security_headers: { hsts: false, csp: false, x_frame: true, x_content_type: false, referrer_policy: false } },
        },
      ],
    },
  };
  return selectedLayers.map((id) => catalog[id]).filter(Boolean);
}

export async function fetchLayerCatalog(): Promise<LayerMeta[]> {
  if (!isTauriEnv()) return FALLBACK_CATALOG;
  return invoke<LayerMeta[]>('get_layer_catalog');
}

export async function fetchConfig(): Promise<AppConfig | null> {
  if (!isTauriEnv()) return buildDemoConfig();
  return invoke<AppConfig>('get_config');
}

export async function saveConfig(newConfig: AppConfig): Promise<AppConfig> {
  if (!isTauriEnv()) return newConfig;
  return invoke<AppConfig>('update_config', { newConfig });
}

export async function resetConfig(): Promise<AppConfig> {
  if (!isTauriEnv()) return buildDemoConfig();
  return invoke<AppConfig>('reset_config');
}

/** Same weighting as compute_health_score in the Rust engine. */
function demoHealthScore(results: TestResult[], security: SecurityFindings): number {
  const points = { Passed: 100, Warning: 78, Mixed: 55, Skipped: 80, Failed: 15 };
  const layerAverage = results.reduce((sum, r) => sum + points[r.status], 0) / Math.max(1, results.length);
  return Math.round(layerAverage * 0.8 + (100 - security.risk_score) * 0.2);
}

function demoOverallStatus(results: TestResult[]): TestStatus {
  if (results.some((r) => r.status === 'Failed')) return results.every((r) => r.status === 'Failed') ? 'Failed' : 'Mixed';
  return results.some((r) => r.status === 'Warning') ? 'Warning' : 'Passed';
}

function demoRunId(startedAt: Date): string {
  const digits = startedAt.toISOString().replace(/\D/g, '');
  return `run_${digits.slice(0, 8)}_${digits.slice(8, 14)}`;
}

/** Sample runs so History and Compare can be used in the browser preview. */
function buildDemoHistory(): DiagnosticRun[] {
  const hoursAgo = [3, 21, 27, 46, 70, 75, 94, 118, 143, 166, 190, 214];
  return hoursAgo.map((hours, i) => {
    const startedAt = new Date(Date.now() - hours * 3_600_000);
    const drift = 1 + Math.sin(i * 1.7) * 0.22 + (i === 4 ? 0.9 : 0);
    const results = buildDemoResults(i === 5 ? [3, 4, 7] : [1, 2, 3, 4, 5, 6, 7]);
    for (const layer of results) {
      for (const r of [layer, ...layer.sub_results]) {
        r.metrics.latency_ms = Math.round(r.metrics.latency_ms * drift * 10) / 10;
      }
      if (layer.layer === 5 && (i === 4 || i === 8)) {
        layer.status = 'Failed';
        layer.message = '1/2 session target(s) reachable, github.com:443 timed out';
        layer.metrics.reliability_pct = 50;
        const check = layer.sub_results[1];
        check.status = 'Failed';
        check.message = 'Session timed out after 3000ms';
        check.metrics.latency_ms = 0;
        check.metrics.reliability_pct = 0;
        check.diagnostics = { target: 'github.com:443', connection_state: 'timeout', error: 'Connection timed out' };
      }
      if (layer.layer === 7 && i % 3 === 1) {
        layer.status = 'Passed';
        layer.sub_results[2].status = 'Passed';
      }
    }
    const security = buildDemoSecurity();
    const duration = Math.round(1129 * drift);
    return {
      id: demoRunId(startedAt),
      started_at: startedAt.toISOString(),
      ended_at: new Date(startedAt.getTime() + duration).toISOString(),
      duration_ms: duration,
      selected_layers: results.map((r) => r.layer),
      overall_status: demoOverallStatus(results),
      health_score: demoHealthScore(results, security),
      results,
      security,
    };
  });
}

let demoRuns: DiagnosticRun[] | null = null;
function demoHistory(): DiagnosticRun[] {
  return (demoRuns ??= buildDemoHistory());
}

async function runPreview(selectedLayers: number[]): Promise<DiagnosticRun> {
  previewCancelRequested = false;
  const startedAt = new Date();
  const runId = demoRunId(startedAt);
  const results = buildDemoResults([...selectedLayers].sort((a, b) => a - b));
  const layers = results.map((r) => r.layer);
  emitPreview({ event: 'RunStarted', data: { run_id: runId, layers, total_layers: layers.length } });

  // Two layers overlap at any moment, like a concurrent run in the desktop app.
  const lane = async (own: TestResult[], delay: number, done: { count: number }) => {
    await new Promise((r) => setTimeout(r, delay));
    for (const result of own) {
      if (previewCancelRequested) return;
      emitPreview({ event: 'LayerStarted', data: { run_id: runId, layer: result.layer, name: result.name, attempt: 1 } });
      await new Promise((r) => setTimeout(r, 480));
      if (previewCancelRequested) return;
      done.count += 1;
      emitPreview({
        event: 'LayerCompleted',
        data: { run_id: runId, layer: result.layer, completed_count: done.count, total_layers: layers.length, result },
      });
      emitPreview({
        event: 'Log',
        data: { level: result.status === 'Failed' ? 'warn' : 'info', layer: result.layer, message: result.message, timestamp: new Date().toISOString() },
      });
    }
  };
  const done = { count: 0 };
  await Promise.all([
    lane(results.filter((_, i) => i % 2 === 0), 0, done),
    lane(results.filter((_, i) => i % 2 === 1), 240, done),
  ]);
  if (previewCancelRequested) {
    emitPreview({ event: 'RunCancelled', data: { run_id: runId } });
    throw new Error('Diagnostic run cancelled');
  }

  const security = buildDemoSecurity();
  emitPreview({ event: 'SecurityCompleted', data: { run_id: runId, findings: security } });
  const run: DiagnosticRun = {
    id: runId,
    started_at: startedAt.toISOString(),
    ended_at: new Date().toISOString(),
    duration_ms: Date.now() - startedAt.getTime(),
    selected_layers: layers,
    overall_status: demoOverallStatus(results),
    health_score: demoHealthScore(results, security),
    results,
    security,
  };
  demoRuns = [run, ...demoHistory()];
  emitPreview({ event: 'RunCompleted', data: { run } });
  return run;
}

export async function startDiagnosticRun(selectedLayers: number[]): Promise<DiagnosticRun> {
  if (!isTauriEnv()) return runPreview(selectedLayers);
  return invoke<DiagnosticRun>('start_diagnostic_run', { selectedLayers });
}

export async function cancelDiagnosticRun(): Promise<boolean> {
  if (!isTauriEnv()) {
    previewCancelRequested = true;
    return true;
  }
  return invoke<boolean>('cancel_diagnostic_run');
}

export async function fetchLiveSnapshot(): Promise<LiveSnapshot | null> {
  if (!isTauriEnv()) {
    return {
      security: buildDemoSecurity(),
      hostname: 'DEMO-WORKSTATION',
      os_name: 'windows x86_64',
      captured_at: new Date().toISOString(),
    };
  }
  return invoke<LiveSnapshot>('get_live_snapshot');
}

export async function fetchHistory(limit = 30): Promise<HistorySummary[]> {
  if (!isTauriEnv()) {
    return demoHistory()
      .slice(0, limit)
      .map((run) => ({
        id: run.id,
        started_at: run.started_at,
        duration_ms: run.duration_ms,
        overall_status: run.overall_status,
        health_score: run.health_score,
        selected_layers: run.selected_layers,
        passed_count: run.results.filter((r) => r.status === 'Passed').length,
        warning_count: run.results.filter((r) => r.status === 'Warning').length,
        failed_count: run.results.filter((r) => r.status === 'Failed' || r.status === 'Mixed').length,
        risk_score: run.security?.risk_score ?? 0,
      }));
  }
  return invoke<HistorySummary[]>('get_history', { limit });
}

function findDemoRun(id: string): DiagnosticRun {
  const run = demoHistory().find((r) => r.id === id);
  if (!run) throw new Error(`Run '${id}' not found in history`);
  return run;
}

export async function fetchHistoryRun(id: string): Promise<DiagnosticRun> {
  if (!isTauriEnv()) return findDemoRun(id);
  return invoke<DiagnosticRun>('get_history_run', { id });
}

export async function compareHistoryRuns(baseId: string, compareId: string): Promise<HistoryDiff> {
  if (!isTauriEnv()) {
    const base = findDemoRun(baseId);
    const compare = findDemoRun(compareId);
    return {
      base_id: baseId,
      compare_id: compareId,
      health_score_delta: compare.health_score - base.health_score,
      duration_delta_ms: compare.duration_ms - base.duration_ms,
      items: base.results.flatMap((b) => {
        const c = compare.results.find((r) => r.layer === b.layer);
        if (!c) return [];
        return {
          layer: b.layer,
          name: b.name,
          base_status: b.status,
          compare_status: c.status,
          status_changed: b.status !== c.status,
          base_latency_ms: b.metrics.latency_ms,
          compare_latency_ms: c.metrics.latency_ms,
          latency_delta_ms: Math.round((c.metrics.latency_ms - b.metrics.latency_ms) * 100) / 100,
          packet_loss_delta_pct: c.metrics.packet_loss_pct - b.metrics.packet_loss_pct,
        };
      }),
    };
  }
  return invoke<HistoryDiff>('compare_history', { baseId, compareId });
}

export async function exportReportFile(run: DiagnosticRun, format: string): Promise<string> {
  if (!isTauriEnv()) throw new Error('Reports can only be saved from the desktop app.');
  return invoke<string>('export_report', { run, format });
}

export async function openPathInExplorer(path: string): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>('open_path_in_explorer', { path });
}

export async function subscribeTelemetry(
  handler: (event: TelemetryEvent) => void
): Promise<UnlistenFn> {
  if (!isTauriEnv()) {
    previewListeners.add(handler);
    return () => {
      previewListeners.delete(handler);
    };
  }
  return listen<TelemetryEvent>('layers://telemetry', (evt) => {
    handler(evt.payload);
  });
}
