use crate::layers::{
    classify_interface_type, hidden_command, is_vpn_name, round2, BoxFuture, LayerContext,
    LayerRunner,
};
use crate::models::{ArpNeighbor, TestMetrics, TestResult, TestStatus};
use chrono::Utc;
use if_addrs::IfAddr;
use std::collections::{BTreeMap, HashMap};
use std::time::Instant;
use sysinfo::Networks;

pub struct Layer2Runner;

impl LayerRunner for Layer2Runner {
    fn id(&self) -> u8 {
        2
    }

    fn run<'a>(&'a self, ctx: &'a LayerContext) -> BoxFuture<'a, TestResult> {
        Box::pin(async move {
            let started = Utc::now();
            let timer = Instant::now();
            let check_mac = ctx
                .config
                .options
                .get("check_mac")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            let check_arp = ctx
                .config
                .options
                .get("check_arp")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);

            let (iface_map, mac_map, arp_entries) = tokio::task::spawn_blocking(move || {
                let mut grouped: BTreeMap<String, (Vec<String>, Vec<String>)> = BTreeMap::new();
                if let Ok(addrs) = if_addrs::get_if_addrs() {
                    for iface in addrs {
                        if iface.is_loopback() {
                            continue;
                        }
                        let entry = grouped.entry(iface.name).or_default();
                        match iface.addr {
                            IfAddr::V4(v4) => entry.0.push(v4.ip.to_string()),
                            IfAddr::V6(v6) => entry.1.push(v6.ip.to_string()),
                        }
                    }
                }
                let networks = Networks::new_with_refreshed_list();
                let mut macs: HashMap<String, String> = HashMap::new();
                for (name, data) in &networks {
                    macs.insert(name.to_lowercase(), data.mac_address().to_string());
                }
                let arp = if check_arp { query_arp_table() } else { vec![] };
                (grouped, macs, arp)
            })
            .await
            .unwrap_or_default();

            let mut sub_results = Vec::new();

            for (name, (ipv4, ipv6)) in &iface_map {
                let sub_start = Utc::now();
                let is_vpn = is_vpn_name(name);
                let iface_type = classify_interface_type(name, "");
                let mac = mac_map.get(&name.to_lowercase()).cloned().unwrap_or_default();
                let has_mac = !mac.is_empty() && mac != "00:00:00:00:00:00";

                let mut warnings = Vec::new();
                let mut issues = Vec::new();

                if check_mac && !has_mac {
                    if is_vpn {
                        warnings.push("No MAC address (normal for L3 VPN tunnel)");
                    } else {
                        warnings.push("Hardware MAC not reported by OS adapter");
                    }
                }
                if ipv4.is_empty() && ipv6.is_empty() {
                    if is_vpn {
                        warnings.push("No IP addresses bound");
                    } else {
                        issues.push("No IP addresses bound to interface");
                    }
                }

                let status = if !issues.is_empty() {
                    TestStatus::Failed
                } else if !warnings.is_empty() {
                    TestStatus::Warning
                } else {
                    TestStatus::Passed
                };

                let msg = if !issues.is_empty() {
                    issues.join("; ")
                } else if !warnings.is_empty() {
                    format!(
                        "{} — MAC {} | IPv4 [{}]",
                        warnings.join("; "),
                        if has_mac { &mac } else { "n/a" },
                        ipv4.join(", ")
                    )
                } else {
                    format!(
                        "{} MAC {} — {} IPv4 / {} IPv6 address(es)",
                        iface_type,
                        mac,
                        ipv4.len(),
                        ipv6.len()
                    )
                };

                sub_results.push(TestResult {
                    layer: 2,
                    name: format!("{} Frame/MAC", name),
                    status,
                    message: msg,
                    start_time: sub_start,
                    end_time: Utc::now(),
                    metrics: TestMetrics {
                        reliability_pct: if status == TestStatus::Failed { 0.0 } else { 100.0 },
                        ..Default::default()
                    },
                    sub_results: vec![],
                    diagnostics: Some(serde_json::json!({
                        "interface": name,
                        "type": iface_type,
                        "mac_address": mac,
                        "ipv4": ipv4,
                        "ipv6": ipv6,
                        "is_vpn": is_vpn,
                    })),
                });
            }

            if check_arp {
                let status = if arp_entries.is_empty() {
                    TestStatus::Warning
                } else {
                    TestStatus::Passed
                };
                let mut custom = HashMap::new();
                custom.insert("neighbor_count".into(), serde_json::json!(arp_entries.len()));

                sub_results.push(TestResult {
                    layer: 2,
                    name: "ARP Neighbor Table".into(),
                    status,
                    message: format!(
                        "{} resolved L2 neighbor entry(ies) cached",
                        arp_entries.len()
                    ),
                    start_time: started,
                    end_time: Utc::now(),
                    metrics: TestMetrics {
                        reliability_pct: if arp_entries.is_empty() { 50.0 } else { 100.0 },
                        custom,
                        ..Default::default()
                    },
                    sub_results: vec![],
                    diagnostics: Some(serde_json::json!({
                        "neighbors": arp_entries,
                    })),
                });
            }

            let overall_status = TestResult::aggregate_status(&sub_results);
            let mut parent_custom = HashMap::new();
            parent_custom.insert("interface_count".into(), serde_json::json!(iface_map.len()));
            parent_custom.insert("arp_neighbors".into(), serde_json::json!(arp_entries.len()));

            TestResult {
                layer: 2,
                name: "Data Link Layer".into(),
                status: overall_status,
                message: format!(
                    "Validated {} bound interface(s) and discovered {} ARP neighbor(s).",
                    iface_map.len(),
                    arp_entries.len()
                ),
                start_time: started,
                end_time: Utc::now(),
                metrics: TestMetrics {
                    duration_ms: round2(timer.elapsed().as_secs_f64() * 1000.0),
                    reliability_pct: if overall_status == TestStatus::Failed {
                        0.0
                    } else {
                        100.0
                    },
                    custom: parent_custom,
                    ..Default::default()
                },
                sub_results,
                diagnostics: Some(serde_json::json!({
                    "arp_neighbors": arp_entries,
                    "interface_count": iface_map.len(),
                })),
            }
        })
    }
}

pub fn query_arp_table() -> Vec<ArpNeighbor> {
    let output = match hidden_command("arp").arg("-a").output() {
        Ok(o) if o.status.success() => o,
        _ => return Vec::new(),
    };
    parse_arp_output(&String::from_utf8_lossy(&output.stdout))
}

pub fn parse_arp_output(text: &str) -> Vec<ArpNeighbor> {
    let mut neighbors = Vec::new();
    let mut current_iface = String::from("default");

    for raw in text.lines() {
        let line = raw.trim();
        if line.is_empty() {
            continue;
        }
        if line.to_lowercase().starts_with("interface:") {
            if let Some(rest) = line.split(':').nth(1) {
                current_iface = rest.split_whitespace().next().unwrap_or("default").to_string();
            }
            continue;
        }
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() >= 3 {
            let ip = parts[0];
            let mac = parts[1];
            let entry_type = parts[2];
            // Basic IPv4 + MAC shape check
            if ip.split('.').count() == 4
                && (mac.contains('-') || mac.contains(':'))
                && mac != "---"
                && !ip.ends_with(".255")
                && !ip.starts_with("224.")
                && !ip.starts_with("239.")
            {
                neighbors.push(ArpNeighbor {
                    interface: current_iface.clone(),
                    ip: ip.to_string(),
                    mac: mac.replace('-', ":").to_lowercase(),
                    entry_type: entry_type.to_string(),
                });
            }
        }
    }
    neighbors
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_windows_arp_table() {
        let sample = r#"
Interface: 192.168.1.42 --- 0x10
  Internet Address      Physical Address      Type
  192.168.1.1           aa-bb-cc-dd-ee-ff     dynamic
  192.168.1.255         ff-ff-ff-ff-ff-ff     static
  224.0.0.22            01-00-5e-00-00-16     static
  192.168.1.10          11-22-33-44-55-66     dynamic
"#;
        let out = parse_arp_output(sample);
        assert_eq!(out.len(), 2);
        assert_eq!(out[0].ip, "192.168.1.1");
        assert_eq!(out[0].mac, "aa:bb:cc:dd:ee:ff");
        assert_eq!(out[1].interface, "192.168.1.42");
    }
}
