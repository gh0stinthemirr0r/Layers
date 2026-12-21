use crate::layers::{
    classify_interface_type, hidden_command, is_vpn_name, is_wireless_name, round2, BoxFuture,
    LayerContext, LayerRunner,
};
use crate::models::{TestMetrics, TestResult, TestStatus};
use chrono::Utc;
use serde::Deserialize;
use std::collections::HashMap;
use std::time::Instant;
use sysinfo::Networks;

pub struct Layer1Runner;

#[derive(Debug, Clone, Default, Deserialize)]
struct WinAdapterInfo {
    #[serde(rename = "Name", default)]
    name: String,
    #[serde(rename = "InterfaceDescription", default)]
    description: String,
    #[serde(rename = "Status", default)]
    status: String,
    #[serde(rename = "LinkSpeed", default)]
    link_speed: String,
    #[serde(rename = "MacAddress", default)]
    mac_address: String,
    #[serde(rename = "MtuSize", default)]
    mtu_size: Option<u32>,
    #[serde(rename = "MediaType", default)]
    media_type: String,
}

#[derive(Debug, Clone, Default)]
pub struct WifiSignalInfo {
    pub interface_name: String,
    pub ssid: Option<String>,
    pub signal_pct: Option<u8>,
    pub radio_type: Option<String>,
    pub channel: Option<String>,
    pub rx_rate_mbps: Option<String>,
    pub tx_rate_mbps: Option<String>,
    pub state: Option<String>,
}

impl LayerRunner for Layer1Runner {
    fn id(&self) -> u8 {
        1
    }

    fn run<'a>(&'a self, ctx: &'a LayerContext) -> BoxFuture<'a, TestResult> {
        Box::pin(async move {
            let started = Utc::now();
            let timer = Instant::now();
            let min_signal = ctx
                .config
                .options
                .get("min_signal_strength")
                .and_then(|v| v.as_u64())
                .unwrap_or(ctx.thresholds.signal_strength_warning as u64)
                .clamp(1, 100) as u8;

            let (adapters, wifi_list, sys_stats) = tokio::task::spawn_blocking(move || {
                let adapters = query_windows_adapters();
                let wifi = query_wifi_signals();
                let networks = Networks::new_with_refreshed_list();
                let mut stats: HashMap<String, (u64, u64, u64, u64, String)> = HashMap::new();
                for (iface_name, data) in &networks {
                    stats.insert(
                        iface_name.to_lowercase(),
                        (
                            data.total_transmitted(),
                            data.total_received(),
                            data.total_errors_on_transmitted(),
                            data.total_errors_on_received(),
                            data.mac_address().to_string(),
                        ),
                    );
                }
                (adapters, wifi, stats)
            })
            .await
            .unwrap_or_default();

            let mut sub_results = Vec::new();
            let mut active_count = 0usize;
            let mut total_errors = 0u64;
            let mut total_tx = 0u64;
            let mut total_rx = 0u64;

            if !adapters.is_empty() {
                for adapter in adapters {
                    if adapter.name.to_lowercase().contains("loopback") {
                        continue;
                    }
                    let sub_start = Utc::now();
                    let sub_timer = Instant::now();
                    let is_up = adapter.status.eq_ignore_ascii_case("up");
                    let is_vpn = is_vpn_name(&adapter.name) || is_vpn_name(&adapter.description);
                    let is_wifi = adapter.media_type.contains("802.11")
                        || is_wireless_name(&adapter.name)
                        || is_wireless_name(&adapter.description);
                    let iface_type = classify_interface_type(&adapter.name, &adapter.description);

                    let (tx, rx, tx_err, rx_err, sys_mac) = sys_stats
                        .get(&adapter.name.to_lowercase())
                        .cloned()
                        .unwrap_or((0, 0, 0, 0, String::new()));

                    if is_up {
                        active_count += 1;
                    }
                    total_tx += tx;
                    total_rx += rx;
                    total_errors += tx_err + rx_err;

                    let status = if is_up {
                        if tx_err + rx_err > 100 {
                            TestStatus::Warning
                        } else {
                            TestStatus::Passed
                        }
                    } else if is_vpn || iface_type == "Bluetooth" || iface_type == "Virtual" {
                        TestStatus::Warning
                    } else {
                        TestStatus::Skipped
                    };

                    let mac = if !adapter.mac_address.is_empty() {
                        adapter.mac_address.clone()
                    } else {
                        sys_mac
                    };

                    let msg = if is_up {
                        format!(
                            "{} link UP ({}) — {} | TX {} / RX {}",
                            iface_type,
                            if adapter.link_speed.is_empty() {
                                "active".to_string()
                            } else {
                                adapter.link_speed.clone()
                            },
                            if mac.is_empty() { "No MAC" } else { &mac },
                            fmt_bytes(tx),
                            fmt_bytes(rx)
                        )
                    } else {
                        format!("{} interface status: {}", iface_type, adapter.status)
                    };

                    let mut custom = HashMap::new();
                    custom.insert("tx_bytes".into(), serde_json::json!(tx));
                    custom.insert("rx_bytes".into(), serde_json::json!(rx));
                    custom.insert("errors".into(), serde_json::json!(tx_err + rx_err));
                    custom.insert("link_speed".into(), serde_json::json!(adapter.link_speed));

                    sub_results.push(TestResult {
                        layer: 1,
                        name: format!("{} Link", adapter.name),
                        status,
                        message: msg,
                        start_time: sub_start,
                        end_time: Utc::now(),
                        metrics: TestMetrics {
                            duration_ms: round2(sub_timer.elapsed().as_secs_f64() * 1000.0),
                            reliability_pct: if is_up { 100.0 } else { 0.0 },
                            custom,
                            ..Default::default()
                        },
                        sub_results: vec![],
                        diagnostics: Some(serde_json::json!({
                            "interface": adapter.name,
                            "description": adapter.description,
                            "type": iface_type,
                            "status": adapter.status,
                            "mac_address": mac,
                            "mtu": adapter.mtu_size,
                            "link_speed": adapter.link_speed,
                            "tx_bytes": tx,
                            "rx_bytes": rx,
                            "tx_errors": tx_err,
                            "rx_errors": rx_err,
                            "is_vpn": is_vpn,
                            "is_wireless": is_wifi,
                        })),
                    });
                }
            } else {
                // Cross-platform fallback via sysinfo::Networks
                for (name, (tx, rx, tx_err, rx_err, mac)) in &sys_stats {
                    if name.contains("loopback") || name == "lo" {
                        continue;
                    }
                    active_count += 1;
                    total_tx += tx;
                    total_rx += rx;
                    total_errors += tx_err + rx_err;
                    sub_results.push(TestResult {
                        layer: 1,
                        name: format!("{} Link", name),
                        status: TestStatus::Passed,
                        message: format!(
                            "Active interface — TX {} / RX {}",
                            fmt_bytes(*tx),
                            fmt_bytes(*rx)
                        ),
                        start_time: started,
                        end_time: Utc::now(),
                        metrics: TestMetrics {
                            reliability_pct: 100.0,
                            ..Default::default()
                        },
                        sub_results: vec![],
                        diagnostics: Some(serde_json::json!({
                            "interface": name,
                            "mac_address": mac,
                            "tx_bytes": tx,
                            "rx_bytes": rx,
                            "tx_errors": tx_err,
                            "rx_errors": rx_err,
                        })),
                    });
                }
            }

            // Wireless signal strength sub-results
            for wifi in wifi_list {
                if let Some(sig) = wifi.signal_pct {
                    let status = if sig >= min_signal {
                        TestStatus::Passed
                    } else if sig >= ctx.thresholds.signal_strength_error {
                        TestStatus::Warning
                    } else {
                        TestStatus::Failed
                    };
                    let mut custom = HashMap::new();
                    custom.insert("signal_strength".into(), serde_json::json!(sig));
                    if let Some(ref ssid) = wifi.ssid {
                        custom.insert("ssid".into(), serde_json::json!(ssid));
                    }
                    if let Some(ref ch) = wifi.channel {
                        custom.insert("channel".into(), serde_json::json!(ch));
                    }
                    if let Some(ref radio) = wifi.radio_type {
                        custom.insert("radio_type".into(), serde_json::json!(radio));
                    }

                    sub_results.push(TestResult {
                        layer: 1,
                        name: format!("{} Signal", wifi.interface_name),
                        status,
                        message: format!(
                            "Wi-Fi signal {}%{} (min {}%)",
                            sig,
                            wifi.ssid
                                .as_ref()
                                .map(|s| format!(" on '{}'", s))
                                .unwrap_or_default(),
                            min_signal
                        ),
                        start_time: started,
                        end_time: Utc::now(),
                        metrics: TestMetrics {
                            reliability_pct: sig as f64,
                            custom,
                            ..Default::default()
                        },
                        sub_results: vec![],
                        diagnostics: Some(serde_json::json!({
                            "interface": wifi.interface_name,
                            "ssid": wifi.ssid,
                            "signal_strength": sig,
                            "min_threshold": min_signal,
                            "radio_type": wifi.radio_type,
                            "channel": wifi.channel,
                            "rx_rate": wifi.rx_rate_mbps,
                            "tx_rate": wifi.tx_rate_mbps,
                            "state": wifi.state,
                        })),
                    });
                }
            }

            let overall_status = if active_count == 0 {
                TestStatus::Failed
            } else {
                let agg = TestResult::aggregate_status(&sub_results);
                if agg == TestStatus::Skipped {
                    TestStatus::Passed
                } else {
                    agg
                }
            };

            let mut parent_custom = HashMap::new();
            parent_custom.insert("active_interfaces".into(), serde_json::json!(active_count));
            parent_custom.insert("total_tx_bytes".into(), serde_json::json!(total_tx));
            parent_custom.insert("total_rx_bytes".into(), serde_json::json!(total_rx));
            parent_custom.insert("total_errors".into(), serde_json::json!(total_errors));

            let message = format!(
                "{} active physical/virtual link(s) detected — total TX {} / RX {}, {} frame error(s).",
                active_count,
                fmt_bytes(total_tx),
                fmt_bytes(total_rx),
                total_errors
            );

            TestResult {
                layer: 1,
                name: "Physical Layer".into(),
                status: overall_status,
                message,
                start_time: started,
                end_time: Utc::now(),
                metrics: TestMetrics {
                    duration_ms: round2(timer.elapsed().as_secs_f64() * 1000.0),
                    reliability_pct: if active_count > 0 { 100.0 } else { 0.0 },
                    custom: parent_custom,
                    ..Default::default()
                },
                sub_results,
                diagnostics: Some(serde_json::json!({
                    "active_interfaces": active_count,
                    "total_tx_bytes": total_tx,
                    "total_rx_bytes": total_rx,
                    "total_errors": total_errors,
                })),
            }
        })
    }
}

fn query_windows_adapters() -> Vec<WinAdapterInfo> {
    #[cfg(not(target_os = "windows"))]
    {
        return Vec::new();
    }
    #[cfg(target_os = "windows")]
    {
        let script = "Get-NetAdapter | Select-Object Name,InterfaceDescription,Status,LinkSpeed,MacAddress,MtuSize,MediaType | ConvertTo-Json -Compress";
        let output = match hidden_command("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", script])
            .output()
        {
            Ok(o) if o.status.success() => o,
            _ => return Vec::new(),
        };
        let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if text.is_empty() {
            return Vec::new();
        }
        if text.starts_with('[') {
            serde_json::from_str::<Vec<WinAdapterInfo>>(&text).unwrap_or_default()
        } else if let Ok(single) = serde_json::from_str::<WinAdapterInfo>(&text) {
            vec![single]
        } else {
            Vec::new()
        }
    }
}

pub fn query_wifi_signals() -> Vec<WifiSignalInfo> {
    #[cfg(not(target_os = "windows"))]
    {
        return Vec::new();
    }
    #[cfg(target_os = "windows")]
    {
        let output = match hidden_command("netsh")
            .args(["wlan", "show", "interfaces"])
            .output()
        {
            Ok(o) if o.status.success() => o,
            _ => return Vec::new(),
        };
        parse_netsh_wlan(&String::from_utf8_lossy(&output.stdout))
    }
}

pub fn parse_netsh_wlan(text: &str) -> Vec<WifiSignalInfo> {
    let mut results = Vec::new();
    let mut current: Option<WifiSignalInfo> = None;

    for raw_line in text.lines() {
        let line = raw_line.trim();
        if let Some((k, v)) = line.split_once(':') {
            let key = k.trim().to_lowercase();
            let val = v.trim();
            match key.as_str() {
                "name" => {
                    if let Some(prev) = current.take() {
                        results.push(prev);
                    }
                    current = Some(WifiSignalInfo {
                        interface_name: val.to_string(),
                        ..Default::default()
                    });
                }
                "state" => {
                    if let Some(ref mut cur) = current {
                        cur.state = Some(val.to_string());
                    }
                }
                "ssid" => {
                    if let Some(ref mut cur) = current {
                        if !val.is_empty() {
                            cur.ssid = Some(val.to_string());
                        }
                    }
                }
                "signal" => {
                    if let Some(ref mut cur) = current {
                        let digits: String = val.chars().filter(|c| c.is_ascii_digit()).collect();
                        if let Ok(pct) = digits.parse::<u8>() {
                            cur.signal_pct = Some(pct.min(100));
                        }
                    }
                }
                "radio type" => {
                    if let Some(ref mut cur) = current {
                        cur.radio_type = Some(val.to_string());
                    }
                }
                "channel" => {
                    if let Some(ref mut cur) = current {
                        cur.channel = Some(val.to_string());
                    }
                }
                "receive rate (mbps)" => {
                    if let Some(ref mut cur) = current {
                        cur.rx_rate_mbps = Some(val.to_string());
                    }
                }
                "transmit rate (mbps)" => {
                    if let Some(ref mut cur) = current {
                        cur.tx_rate_mbps = Some(val.to_string());
                    }
                }
                _ => {}
            }
        }
    }
    if let Some(prev) = current {
        results.push(prev);
    }
    results
}

pub fn fmt_bytes(bytes: u64) -> String {
    const UNITS: &[&str] = &["B", "KB", "MB", "GB", "TB"];
    let mut val = bytes as f64;
    let mut idx = 0;
    while val >= 1024.0 && idx < UNITS.len() - 1 {
        val /= 1024.0;
        idx += 1;
    }
    if idx == 0 {
        format!("{} B", bytes)
    } else {
        format!("{:.2} {}", val, UNITS[idx])
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_netsh_wlan_output() {
        let sample = r#"
There is 1 interface on the system:
    Name                   : Wi-Fi
    State                  : connected
    SSID                   : CyberGrid-5G
    Radio type             : 802.11ax
    Channel                : 36
    Receive rate (Mbps)    : 1201
    Transmit rate (Mbps)   : 1201
    Signal                 : 88%
"#;
        let parsed = parse_netsh_wlan(sample);
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].interface_name, "Wi-Fi");
        assert_eq!(parsed[0].ssid.as_deref(), Some("CyberGrid-5G"));
        assert_eq!(parsed[0].signal_pct, Some(88));
        assert_eq!(parsed[0].channel.as_deref(), Some("36"));
    }
}
