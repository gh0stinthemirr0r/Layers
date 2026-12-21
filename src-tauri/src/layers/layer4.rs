use crate::layers::{round2, BoxFuture, LayerContext, LayerRunner};
use crate::models::{TestMetrics, TestResult, TestStatus};
use chrono::Utc;
use std::collections::HashMap;
use std::time::{Duration, Instant};
use tokio::net::{TcpStream, UdpSocket};

pub struct Layer4Runner;

impl LayerRunner for Layer4Runner {
    fn id(&self) -> u8 {
        4
    }

    fn run<'a>(&'a self, ctx: &'a LayerContext) -> BoxFuture<'a, TestResult> {
        Box::pin(async move {
            let started = Utc::now();
            let timer = Instant::now();
            let timeout = Duration::from_millis(ctx.config.timeout_ms.min(6000));
            let tcp_targets = if ctx.config.targets.is_empty() {
                vec!["1.1.1.1:443".to_string(), "8.8.8.8:53".to_string()]
            } else {
                ctx.config.targets.clone()
            };
            let udp_target = ctx
                .config
                .options
                .get("udp_addr")
                .and_then(|v| v.as_str())
                .unwrap_or("8.8.8.8:53")
                .to_string();

            let mut sub_results = Vec::new();
            let mut latencies = Vec::new();

            // Concurrent TCP handshake probes
            let tcp_futs = tcp_targets.iter().map(|addr| {
                let addr = strip_scheme(addr);
                async move {
                    let s = Utc::now();
                    let t = Instant::now();
                    let res = tokio::time::timeout(timeout, TcpStream::connect(&addr)).await;
                    let ms = round2(t.elapsed().as_secs_f64() * 1000.0);
                    (addr, s, ms, res)
                }
            });

            for (addr, s, ms, res) in futures::future::join_all(tcp_futs).await {
                match res {
                    Ok(Ok(stream)) => {
                        latencies.push(ms);
                        let peer = stream
                            .peer_addr()
                            .map(|p| p.to_string())
                            .unwrap_or_else(|_| addr.clone());
                        let local = stream
                            .local_addr()
                            .map(|l| l.to_string())
                            .unwrap_or_default();
                        let status = if ms > ctx.thresholds.latency_warning_ms {
                            TestStatus::Warning
                        } else {
                            TestStatus::Passed
                        };
                        sub_results.push(TestResult {
                            layer: 4,
                            name: format!("TCP {}", addr),
                            status,
                            message: format!("3-way handshake complete in {:.1}ms → {}", ms, peer),
                            start_time: s,
                            end_time: Utc::now(),
                            metrics: TestMetrics {
                                duration_ms: ms,
                                latency_ms: ms,
                                reliability_pct: 100.0,
                                ..Default::default()
                            },
                            sub_results: vec![],
                            diagnostics: Some(serde_json::json!({
                                "protocol": "TCP",
                                "target": addr,
                                "peer_addr": peer,
                                "local_addr": local,
                                "handshake_ms": ms,
                            })),
                        });
                    }
                    Ok(Err(e)) => {
                        sub_results.push(TestResult {
                            layer: 4,
                            name: format!("TCP {}", addr),
                            status: TestStatus::Failed,
                            message: format!("TCP connect refused/failed: {}", e),
                            start_time: s,
                            end_time: Utc::now(),
                            metrics: TestMetrics {
                                duration_ms: ms,
                                reliability_pct: 0.0,
                                ..Default::default()
                            },
                            sub_results: vec![],
                            diagnostics: Some(serde_json::json!({
                                "protocol": "TCP",
                                "target": addr,
                                "error": e.to_string(),
                            })),
                        });
                    }
                    Err(_) => {
                        sub_results.push(TestResult {
                            layer: 4,
                            name: format!("TCP {}", addr),
                            status: TestStatus::Failed,
                            message: format!("TCP connect timed out after {}ms", timeout.as_millis()),
                            start_time: s,
                            end_time: Utc::now(),
                            metrics: TestMetrics {
                                duration_ms: ms,
                                reliability_pct: 0.0,
                                ..Default::default()
                            },
                            sub_results: vec![],
                            diagnostics: Some(serde_json::json!({
                                "protocol": "TCP",
                                "target": addr,
                                "error": "timeout",
                            })),
                        });
                    }
                }
            }

            // Real UDP DNS wire-packet query probe
            let udp_clean = strip_scheme(&udp_target);
            let udp_start = Utc::now();
            let udp_timer = Instant::now();
            let udp_res = probe_udp_dns(&udp_clean, timeout).await;
            let udp_ms = round2(udp_timer.elapsed().as_secs_f64() * 1000.0);

            match udp_res {
                Ok(resp_len) => {
                    latencies.push(udp_ms);
                    let mut custom = HashMap::new();
                    custom.insert("response_bytes".into(), serde_json::json!(resp_len));
                    sub_results.push(TestResult {
                        layer: 4,
                        name: format!("UDP DNS {}", udp_clean),
                        status: TestStatus::Passed,
                        message: format!(
                            "Valid DNS UDP datagram reply ({} bytes) in {:.1}ms",
                            resp_len, udp_ms
                        ),
                        start_time: udp_start,
                        end_time: Utc::now(),
                        metrics: TestMetrics {
                            duration_ms: udp_ms,
                            latency_ms: udp_ms,
                            reliability_pct: 100.0,
                            custom,
                            ..Default::default()
                        },
                        sub_results: vec![],
                        diagnostics: Some(serde_json::json!({
                            "protocol": "UDP",
                            "target": udp_clean,
                            "response_bytes": resp_len,
                            "rtt_ms": udp_ms,
                        })),
                    });
                }
                Err(err) => {
                    sub_results.push(TestResult {
                        layer: 4,
                        name: format!("UDP DNS {}", udp_clean),
                        status: TestStatus::Failed,
                        message: format!("UDP DNS probe failed: {}", err),
                        start_time: udp_start,
                        end_time: Utc::now(),
                        metrics: TestMetrics {
                            duration_ms: udp_ms,
                            reliability_pct: 0.0,
                            ..Default::default()
                        },
                        sub_results: vec![],
                        diagnostics: Some(serde_json::json!({
                            "protocol": "UDP",
                            "target": udp_clean,
                            "error": err,
                        })),
                    });
                }
            }

            let avg_ms = if latencies.is_empty() {
                0.0
            } else {
                round2(latencies.iter().sum::<f64>() / latencies.len() as f64)
            };
            let overall_status = TestResult::aggregate_status(&sub_results);
            let passed = sub_results
                .iter()
                .filter(|r| matches!(r.status, TestStatus::Passed | TestStatus::Warning))
                .count();

            TestResult {
                layer: 4,
                name: "Transport Layer".into(),
                status: overall_status,
                message: format!(
                    "{}/{} transport socket probe(s) succeeded — avg handshake {:.1}ms",
                    passed,
                    sub_results.len(),
                    avg_ms
                ),
                start_time: started,
                end_time: Utc::now(),
                metrics: TestMetrics {
                    duration_ms: round2(timer.elapsed().as_secs_f64() * 1000.0),
                    latency_ms: avg_ms,
                    reliability_pct: if sub_results.is_empty() {
                        0.0
                    } else {
                        round2((passed as f64 / sub_results.len() as f64) * 100.0)
                    },
                    ..Default::default()
                },
                sub_results,
                diagnostics: None,
            }
        })
    }
}

fn strip_scheme(addr: &str) -> String {
    addr.trim_start_matches("tcp://")
        .trim_start_matches("udp://")
        .to_string()
}

/// Sends a real RFC 1035 DNS A query for `example.com` over UDP and verifies the response ID.
pub async fn probe_udp_dns(addr: &str, timeout: Duration) -> Result<usize, String> {
    let socket = UdpSocket::bind("0.0.0.0:0")
        .await
        .map_err(|e| format!("bind failed: {e}"))?;
    socket
        .connect(addr)
        .await
        .map_err(|e| format!("connect failed: {e}"))?;

    let tx_id: u16 = 0xA7C4;
    let query = build_dns_query(tx_id, "example.com");

    socket
        .send(&query)
        .await
        .map_err(|e| format!("send failed: {e}"))?;

    let mut buf = [0u8; 512];
    let n = tokio::time::timeout(timeout, socket.recv(&mut buf))
        .await
        .map_err(|_| "UDP response timed out".to_string())?
        .map_err(|e| format!("recv failed: {e}"))?;

    if n < 12 {
        return Err(format!("truncated DNS response ({n} bytes)"));
    }
    let resp_id = u16::from_be_bytes([buf[0], buf[1]]);
    if resp_id != tx_id {
        return Err("DNS transaction ID mismatch".into());
    }
    Ok(n)
}

pub fn build_dns_query(tx_id: u16, domain: &str) -> Vec<u8> {
    let mut pkt = Vec::with_capacity(64);
    pkt.extend_from_slice(&tx_id.to_be_bytes());
    pkt.extend_from_slice(&0x0100u16.to_be_bytes()); // RD=1 standard query
    pkt.extend_from_slice(&1u16.to_be_bytes()); // QDCOUNT=1
    pkt.extend_from_slice(&0u16.to_be_bytes()); // ANCOUNT=0
    pkt.extend_from_slice(&0u16.to_be_bytes()); // NSCOUNT=0
    pkt.extend_from_slice(&0u16.to_be_bytes()); // ARCOUNT=0
    for label in domain.split('.') {
        pkt.push(label.len() as u8);
        pkt.extend_from_slice(label.as_bytes());
    }
    pkt.push(0); // root terminator
    pkt.extend_from_slice(&1u16.to_be_bytes()); // QTYPE = A
    pkt.extend_from_slice(&1u16.to_be_bytes()); // QCLASS = IN
    pkt
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_dns_wire_packet() {
        let pkt = build_dns_query(0x1234, "example.com");
        assert_eq!(&pkt[0..2], &[0x12, 0x34]);
        assert_eq!(&pkt[4..6], &[0x00, 0x01]);
        assert!(pkt.ends_with(&[0x00, 0x00, 0x01, 0x00, 0x01]));
    }
}
