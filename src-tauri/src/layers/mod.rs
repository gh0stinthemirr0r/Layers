pub mod layer1;
pub mod layer2;
pub mod layer3;
pub mod layer4;
pub mod layer5;
pub mod layer6;
pub mod layer7;

use crate::config::{AlertThresholds, LayerConfig};
use crate::models::{LayerMeta, TestResult};
use std::future::Future;
use std::pin::Pin;
use std::process::Command;

pub struct LayerContext {
    pub layer: u8,
    pub config: LayerConfig,
    pub thresholds: AlertThresholds,
}

pub type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

pub trait LayerRunner: Send + Sync {
    fn id(&self) -> u8;
    fn run<'a>(&'a self, ctx: &'a LayerContext) -> BoxFuture<'a, TestResult>;
}

pub fn runner_for(layer: u8) -> Option<Box<dyn LayerRunner>> {
    match layer {
        1 => Some(Box::new(layer1::Layer1Runner)),
        2 => Some(Box::new(layer2::Layer2Runner)),
        3 => Some(Box::new(layer3::Layer3Runner)),
        4 => Some(Box::new(layer4::Layer4Runner)),
        5 => Some(Box::new(layer5::Layer5Runner)),
        6 => Some(Box::new(layer6::Layer6Runner)),
        7 => Some(Box::new(layer7::Layer7Runner)),
        _ => None,
    }
}

pub fn catalog() -> Vec<LayerMeta> {
    vec![
        LayerMeta {
            id: 1,
            code: "L1".into(),
            name: "Physical Layer".into(),
            short_name: "Physical".into(),
            description: "Link carrier, interface state, TX/RX throughput & Wi-Fi RSSI signal telemetry".into(),
            protocols: vec!["IEEE 802.3".into(), "802.11".into(), "Link/Carrier".into()],
            dependencies: vec![],
            color: "#ff4d94".into(),
        },
        LayerMeta {
            id: 2,
            code: "L2".into(),
            name: "Data Link Layer".into(),
            short_name: "Data Link".into(),
            description: "MAC addressing, MTU validation, IP bindings & ARP neighbor discovery".into(),
            protocols: vec!["Ethernet".into(), "ARP".into(), "MTU".into()],
            dependencies: vec![1],
            color: "#ff8a3d".into(),
        },
        LayerMeta {
            id: 3,
            code: "L3".into(),
            name: "Network Layer".into(),
            short_name: "Network".into(),
            description: "ICMP RTT/jitter/loss profiling, DNS resolution & default gateway routing".into(),
            protocols: vec!["IPv4/IPv6".into(), "ICMP".into(), "DNS".into()],
            dependencies: vec![1, 2],
            color: "#facc15".into(),
        },
        LayerMeta {
            id: 4,
            code: "L4".into(),
            name: "Transport Layer".into(),
            short_name: "Transport".into(),
            description: "Concurrent TCP handshake latency & real UDP DNS wire-packet probes".into(),
            protocols: vec!["TCP".into(), "UDP".into()],
            dependencies: vec![1, 2, 3],
            color: "#34d399".into(),
        },
        LayerMeta {
            id: 5,
            code: "L5".into(),
            name: "Session Layer".into(),
            short_name: "Session".into(),
            description: "Session lifecycle, TCP keepalive socket options & rapid reconnect delta".into(),
            protocols: vec!["KeepAlive".into(), "Sockets".into(), "Reuse".into()],
            dependencies: vec![1, 2, 3, 4],
            color: "#22d3ee".into(),
        },
        LayerMeta {
            id: 6,
            code: "L6".into(),
            name: "Presentation Layer".into(),
            short_name: "Presentation".into(),
            description: "Live TLS handshake, X.509 cert grading & JSON/Base64/Gzip integrity".into(),
            protocols: vec!["TLS 1.3".into(), "X.509".into(), "Gzip".into()],
            dependencies: vec![1, 2, 3, 4, 5],
            color: "#60a5fa".into(),
        },
        LayerMeta {
            id: 7,
            code: "L7".into(),
            name: "Application Layer".into(),
            short_name: "Application".into(),
            description: "HTTP/HTTPS endpoint timing, redirects & security header posture audit".into(),
            protocols: vec!["HTTP/S".into(), "HSTS".into(), "CSP".into()],
            dependencies: vec![3, 4, 5, 6],
            color: "#a78bfa".into(),
        },
    ]
}

/// Spawns a subprocess without flashing a console window on Windows.
pub fn hidden_command(program: &str) -> Command {
    let mut cmd = Command::new(program);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

pub fn is_vpn_name(name: &str) -> bool {
    let lower = name.to_lowercase();
    const PATTERNS: &[&str] = &[
        "tun", "tap", "ppp", "vpn", "ipsec", "wg", "wireguard", "tailscale", "zerotier",
        "nordlynx", "proton", "mullvad", "openvpn", "pritunl", "cisco", "anyconnect", "pangp",
        "globalprotect", "forti", "pulse", "netextender", "wintun", "warp",
    ];
    PATTERNS.iter().any(|p| lower.contains(p))
}

pub fn is_wireless_name(name: &str) -> bool {
    let lower = name.to_lowercase();
    lower.contains("wi-fi")
        || lower.contains("wifi")
        || lower.contains("wlan")
        || lower.contains("wireless")
        || lower.contains("802.11")
}

pub fn classify_interface_type(name: &str, desc: &str) -> &'static str {
    let combined = format!("{} {}", name.to_lowercase(), desc.to_lowercase());
    if is_vpn_name(&combined) {
        "VPN"
    } else if is_wireless_name(&combined) {
        "Wireless"
    } else if combined.contains("bluetooth") {
        "Bluetooth"
    } else if combined.contains("vmware")
        || combined.contains("virtualbox")
        || combined.contains("hyper-v")
        || combined.contains("vethernet")
        || combined.contains("docker")
    {
        "Virtual"
    } else if combined.contains("eth") || combined.contains("ethernet") || combined.contains("lan")
    {
        "Ethernet"
    } else {
        "Network"
    }
}

pub fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}
