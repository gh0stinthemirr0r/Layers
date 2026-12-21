use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum TestStatus {
    Passed,
    Failed,
    Warning,
    Skipped,
    Mixed,
}

impl TestStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            TestStatus::Passed => "Passed",
            TestStatus::Failed => "Failed",
            TestStatus::Warning => "Warning",
            TestStatus::Skipped => "Skipped",
            TestStatus::Mixed => "Mixed",
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct TestMetrics {
    pub duration_ms: f64,
    pub transfer_rate_mb_s: f64,
    pub latency_ms: f64,
    pub min_latency_ms: f64,
    pub max_latency_ms: f64,
    pub packet_loss_pct: f64,
    pub response_time_ms: f64,
    pub jitter_ms: f64,
    pub reliability_pct: f64,
    #[serde(default, skip_serializing_if = "HashMap::is_empty")]
    pub custom: HashMap<String, serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TestResult {
    pub layer: u8,
    pub name: String,
    pub status: TestStatus,
    pub message: String,
    pub start_time: DateTime<Utc>,
    pub end_time: DateTime<Utc>,
    pub metrics: TestMetrics,
    #[serde(default)]
    pub sub_results: Vec<TestResult>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub diagnostics: Option<serde_json::Value>,
}

impl TestResult {
    pub fn aggregate_status(sub_results: &[TestResult]) -> TestStatus {
        let mut passed = 0usize;
        let mut failed = 0usize;
        let mut warning = 0usize;

        for r in sub_results {
            match r.status {
                TestStatus::Passed => passed += 1,
                TestStatus::Failed => failed += 1,
                TestStatus::Warning => warning += 1,
                TestStatus::Mixed => {
                    passed += 1;
                    failed += 1;
                }
                TestStatus::Skipped => {}
            }
        }

        if failed > 0 && passed > 0 {
            TestStatus::Mixed
        } else if failed > 0 {
            TestStatus::Failed
        } else if warning > 0 {
            TestStatus::Warning
        } else if passed > 0 {
            TestStatus::Passed
        } else {
            TestStatus::Skipped
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LayerMeta {
    pub id: u8,
    pub code: String,
    pub name: String,
    pub short_name: String,
    pub description: String,
    pub protocols: Vec<String>,
    pub dependencies: Vec<u8>,
    pub color: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NetworkInterfaceDetail {
    pub name: String,
    pub display_name: String,
    pub status: String,
    pub interface_type: String,
    pub mac_address: String,
    pub mtu: Option<u32>,
    pub link_speed_mbps: Option<u64>,
    pub ipv4_addresses: Vec<String>,
    pub ipv6_addresses: Vec<String>,
    pub tx_bytes: u64,
    pub rx_bytes: u64,
    pub tx_errors: u64,
    pub rx_errors: u64,
    pub is_primary: bool,
    pub is_vpn: bool,
    pub is_wireless: bool,
    pub signal_strength: Option<u8>,
    pub ssid: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ArpNeighbor {
    pub interface: String,
    pub ip: String,
    pub mac: String,
    pub entry_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PortInfo {
    pub port: u16,
    pub protocol: String,
    pub service: String,
    pub is_vulnerable: bool,
    pub risk_level: String,
    pub latency_ms: f64,
    pub recommendation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VulnerabilityFinding {
    pub severity: String,
    pub category: String,
    pub title: String,
    pub detail: String,
    pub recommendation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SecurityFindings {
    pub risk_score: u8,
    pub grade: String,
    pub network_details: Vec<NetworkInterfaceDetail>,
    pub open_ports: Vec<PortInfo>,
    pub vulnerabilities: Vec<VulnerabilityFinding>,
    pub arp_neighbors: Vec<ArpNeighbor>,
    pub scanned_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiagnosticRun {
    pub id: String,
    pub started_at: DateTime<Utc>,
    pub ended_at: DateTime<Utc>,
    pub duration_ms: f64,
    pub selected_layers: Vec<u8>,
    pub overall_status: TestStatus,
    pub health_score: u8,
    pub results: Vec<TestResult>,
    pub security: Option<SecurityFindings>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HistorySummary {
    pub id: String,
    pub started_at: DateTime<Utc>,
    pub duration_ms: f64,
    pub overall_status: TestStatus,
    pub health_score: u8,
    pub selected_layers: Vec<u8>,
    pub passed_count: usize,
    pub warning_count: usize,
    pub failed_count: usize,
    pub risk_score: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LayerDiffItem {
    pub layer: u8,
    pub name: String,
    pub base_status: String,
    pub compare_status: String,
    pub status_changed: bool,
    pub base_latency_ms: f64,
    pub compare_latency_ms: f64,
    pub latency_delta_ms: f64,
    pub packet_loss_delta_pct: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HistoryDiff {
    pub base_id: String,
    pub compare_id: String,
    pub health_score_delta: i16,
    pub duration_delta_ms: f64,
    pub items: Vec<LayerDiffItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveSnapshot {
    pub security: SecurityFindings,
    pub hostname: String,
    pub os_name: String,
    pub captured_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "event", content = "data")]
pub enum TelemetryEvent {
    RunStarted {
        run_id: String,
        layers: Vec<u8>,
        total_layers: usize,
    },
    LayerStarted {
        run_id: String,
        layer: u8,
        name: String,
        attempt: u32,
    },
    ProbePulse {
        run_id: String,
        layer: u8,
        target: String,
        latency_ms: f64,
        ok: bool,
    },
    LayerCompleted {
        run_id: String,
        layer: u8,
        completed_count: usize,
        total_layers: usize,
        result: TestResult,
    },
    SecurityCompleted {
        run_id: String,
        findings: SecurityFindings,
    },
    RunCompleted {
        run: DiagnosticRun,
    },
    RunCancelled {
        run_id: String,
    },
    Log {
        level: String,
        layer: Option<u8>,
        message: String,
        timestamp: DateTime<Utc>,
    },
}
