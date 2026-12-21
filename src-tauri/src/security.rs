use crate::layers::layer1::query_wifi_signals;
use crate::layers::layer2::query_arp_table;
use crate::layers::{classify_interface_type, is_vpn_name, is_wireless_name, round2};
use crate::models::{
    NetworkInterfaceDetail, PortInfo, SecurityFindings, VulnerabilityFinding,
};
use chrono::Utc;
use if_addrs::IfAddr;
use std::collections::{BTreeMap, HashMap};
use std::time::{Duration, Instant};
use sysinfo::Networks;
use tokio::net::TcpStream;

struct PortSpec {
    port: u16,
    service: &'static str,
    risk_level: &'static str,
    vulnerable: bool,
    recommendation: &'static str,
}

const SCAN_PORTS: &[PortSpec] = &[
    PortSpec { port: 21, service: "FTP", risk_level: "High", vulnerable: true, recommendation: "Disable cleartext FTP and migrate to SFTP/SSH (22) or FTPS." },
    PortSpec { port: 22, service: "SSH", risk_level: "Low", vulnerable: false, recommendation: "Enforce key-based authentication and disable password login." },
    PortSpec { port: 23, service: "Telnet", risk_level: "Critical", vulnerable: true, recommendation: "Immediately disable Telnet; replace with encrypted SSH." },
    PortSpec { port: 25, service: "SMTP", risk_level: "Medium", vulnerable: true, recommendation: "Require STARTTLS/TLS and restrict open relay access." },
    PortSpec { port: 53, service: "DNS", risk_level: "Low", vulnerable: false, recommendation: "Bind local resolvers to loopback only and prevent open recursion." },
    PortSpec { port: 80, service: "HTTP", risk_level: "Medium", vulnerable: false, recommendation: "Redirect cleartext HTTP traffic to HTTPS with HSTS." },
    PortSpec { port: 110, service: "POP3", risk_level: "High", vulnerable: true, recommendation: "Replace cleartext POP3 with POP3S (995) or IMAPS (993)." },
    PortSpec { port: 135, service: "MS-RPC", risk_level: "High", vulnerable: true, recommendation: "Block RPC endpoint mapper on untrusted external interfaces." },
    PortSpec { port: 139, service: "NetBIOS", risk_level: "High", vulnerable: true, recommendation: "Disable NetBIOS over TCP/IP on public/untrusted adapters." },
    PortSpec { port: 143, service: "IMAP", risk_level: "Medium", vulnerable: true, recommendation: "Enforce IMAPS (993) with TLS 1.2+ encryption." },
    PortSpec { port: 443, service: "HTTPS", risk_level: "Low", vulnerable: false, recommendation: "Keep TLS certificates renewed and prefer TLS 1.3." },
    PortSpec { port: 445, service: "SMB", risk_level: "High", vulnerable: true, recommendation: "Disable SMBv1, enforce signing, and firewall 445 from WAN." },
    PortSpec { port: 1433, service: "MSSQL", risk_level: "High", vulnerable: true, recommendation: "Restrict SQL Server access to localhost or private app subnets." },
    PortSpec { port: 3306, service: "MySQL", risk_level: "High", vulnerable: true, recommendation: "Bind MySQL to 127.0.0.1 and require TLS for remote clients." },
    PortSpec { port: 3389, service: "RDP", risk_level: "Critical", vulnerable: true, recommendation: "Require VPN/Zero-Trust tunnel and Network Level Authentication (NLA)." },
    PortSpec { port: 5432, service: "PostgreSQL", risk_level: "Medium", vulnerable: true, recommendation: "Restrict pg_hba.conf to trusted subnets and use scram-sha-256." },
    PortSpec { port: 6379, service: "Redis", risk_level: "Critical", vulnerable: true, recommendation: "Require ACL auth/password and bind Redis strictly to loopback." },
    PortSpec { port: 8080, service: "HTTP-ALT", risk_level: "Low", vulnerable: false, recommendation: "Ensure dev proxies/services are not exposed on public interfaces." },
];

pub async fn collect_security_findings() -> SecurityFindings {
    let (network_details, arp_neighbors) = tokio::task::spawn_blocking(|| {
        let nets = collect_network_details();
        let arp = query_arp_table();
        (nets, arp)
    })
    .await
    .unwrap_or_default();

    let open_ports = scan_local_ports().await;
    let (risk_score, grade, vulnerabilities) = evaluate_risk(&network_details, &open_ports);

    SecurityFindings {
        risk_score,
        grade,
        network_details,
        open_ports,
        vulnerabilities,
        arp_neighbors,
        scanned_at: Utc::now(),
    }
}

pub fn collect_network_details() -> Vec<NetworkInterfaceDetail> {
    let mut ip_map: BTreeMap<String, (Vec<String>, Vec<String>)> = BTreeMap::new();
    if let Ok(addrs) = if_addrs::get_if_addrs() {
        for iface in addrs {
            if iface.is_loopback() {
                continue;
            }
            let entry = ip_map.entry(iface.name).or_default();
            match iface.addr {
                IfAddr::V4(v4) => entry.0.push(v4.ip.to_string()),
                IfAddr::V6(v6) => entry.1.push(v6.ip.to_string()),
            }
        }
    }

    let networks = Networks::new_with_refreshed_list();
    let mut stats_map: HashMap<String, (String, u64, u64, u64, u64)> = HashMap::new();
    for (name, data) in &networks {
        stats_map.insert(
            name.to_lowercase(),
            (
                data.mac_address().to_string(),
                data.total_transmitted(),
                data.total_received(),
                data.total_errors_on_transmitted(),
                data.total_errors_on_received(),
            ),
        );
    }

    let wifi_list = query_wifi_signals();
    let wifi_map: HashMap<String, (Option<u8>, Option<String>)> = wifi_list
        .into_iter()
        .map(|w| (w.interface_name.to_lowercase(), (w.signal_pct, w.ssid)))
        .collect();

    let mut details = Vec::new();
    let mut primary_assigned = false;

    for (name, (ipv4, ipv6)) in ip_map {
        let lower = name.to_lowercase();
        let is_vpn = is_vpn_name(&name);
        let is_wifi = is_wireless_name(&name);
        let iface_type = classify_interface_type(&name, "").to_string();
        let has_routable_v4 = ipv4.iter().any(|ip| !ip.starts_with("169.254."));
        let status = if has_routable_v4 || !ipv6.is_empty() {
            "UP".to_string()
        } else {
            "DOWN".to_string()
        };
        let is_primary = !primary_assigned && status == "UP" && !is_vpn && iface_type != "Virtual";
        if is_primary {
            primary_assigned = true;
        }
        let (mac, tx, rx, tx_err, rx_err) = stats_map
            .get(&lower)
            .cloned()
            .unwrap_or_default();
        let (sig, ssid) = wifi_map.get(&lower).cloned().unwrap_or((None, None));

        details.push(NetworkInterfaceDetail {
            name: name.clone(),
            display_name: name,
            status,
            interface_type: iface_type,
            mac_address: mac,
            mtu: None,
            link_speed_mbps: None,
            ipv4_addresses: ipv4,
            ipv6_addresses: ipv6,
            tx_bytes: tx,
            rx_bytes: rx,
            tx_errors: tx_err,
            rx_errors: rx_err,
            is_primary,
            is_vpn,
            is_wireless: is_wifi,
            signal_strength: sig,
            ssid,
        });
    }

    details
}

async fn scan_local_ports() -> Vec<PortInfo> {
    let futs = SCAN_PORTS.iter().map(|spec| async move {
        let addr = format!("127.0.0.1:{}", spec.port);
        let t = Instant::now();
        let res = tokio::time::timeout(Duration::from_millis(350), TcpStream::connect(&addr)).await;
        if let Ok(Ok(stream)) = res {
            drop(stream);
            Some(PortInfo {
                port: spec.port,
                protocol: "TCP".into(),
                service: spec.service.into(),
                is_vulnerable: spec.vulnerable,
                risk_level: spec.risk_level.into(),
                latency_ms: round2(t.elapsed().as_secs_f64() * 1000.0),
                recommendation: spec.recommendation.into(),
            })
        } else {
            None
        }
    });

    futures::future::join_all(futs)
        .await
        .into_iter()
        .flatten()
        .collect()
}

pub fn evaluate_risk(
    nets: &[NetworkInterfaceDetail],
    open_ports: &[PortInfo],
) -> (u8, String, Vec<VulnerabilityFinding>) {
    let mut score: u32 = 0;
    let mut findings = Vec::new();

    let has_vpn = nets.iter().any(|n| n.is_vpn && n.status == "UP");
    if !has_vpn {
        score += 12;
        findings.push(VulnerabilityFinding {
            severity: "Low".into(),
            category: "Privacy & Tunneling".into(),
            title: "No active VPN tunnel detected".into(),
            detail: "Outbound traffic may traverse untrusted networks without an encrypted overlay tunnel.".into(),
            recommendation: "Use WireGuard, Tailscale, or an enterprise VPN when operating on untrusted networks.".into(),
        });
    }

    for p in open_ports {
        if p.is_vulnerable {
            let penalty = match p.risk_level.as_str() {
                "Critical" => 26,
                "High" => 16,
                "Medium" => 9,
                _ => 4,
            };
            score += penalty;
            findings.push(VulnerabilityFinding {
                severity: p.risk_level.clone(),
                category: "Exposed Service".into(),
                title: format!("Port {} ({}) listening locally", p.port, p.service),
                detail: format!(
                    "TCP port {} ({}) accepted a loopback connection in {:.1}ms.",
                    p.port, p.service, p.latency_ms
                ),
                recommendation: p.recommendation.clone(),
            });
        }
    }

    let capped = score.min(100) as u8;
    let grade = match capped {
        0..=15 => "A+",
        16..=30 => "A",
        31..=48 => "B",
        49..=68 => "C",
        69..=84 => "D",
        _ => "F",
    }
    .to_string();

    (capped, grade, findings)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn risk_scoring_detects_critical_ports() {
        let ports = vec![PortInfo {
            port: 3389,
            protocol: "TCP".into(),
            service: "RDP".into(),
            is_vulnerable: true,
            risk_level: "Critical".into(),
            latency_ms: 0.4,
            recommendation: "Use VPN".into(),
        }];
        let (score, grade, findings) = evaluate_risk(&[], &ports);
        assert!(score >= 38);
        assert_ne!(grade, "A+");
        assert_eq!(findings.len(), 2);
    }
}
