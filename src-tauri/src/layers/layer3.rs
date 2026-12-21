use crate::layers::{hidden_command, round2, BoxFuture, LayerContext, LayerRunner};
use crate::models::{TestMetrics, TestResult, TestStatus};
use chrono::Utc;
use regex::Regex;
use std::collections::HashMap;
use std::time::Instant;

pub struct Layer3Runner;

#[derive(Debug, Clone, Default)]
pub struct PingStats {
    pub sent: usize,
    pub received: usize,
    pub packet_loss_pct: f64,
    pub samples_ms: Vec<f64>,
    pub min_ms: f64,
    pub avg_ms: f64,
    pub max_ms: f64,
    pub jitter_ms: f64,
}

impl LayerRunner for Layer3Runner {
    fn id(&self) -> u8 {
        3
    }

    fn run<'a>(&'a self, ctx: &'a LayerContext) -> BoxFuture<'a, TestResult> {
        Box::pin(async move {
            let started = Utc::now();
            let timer = Instant::now();
            let targets = if ctx.config.targets.is_empty() {
                vec!["1.1.1.1".to_string(), "8.8.8.8".to_string()]
            } else {
                ctx.config.targets.clone()
            };
            let ping_count = ctx
                .config
                .options
                .get("ping_count")
                .and_then(|v| v.as_u64())
                .unwrap_or(4)
                .clamp(1, 10) as usize;
            let hostname = ctx
                .config
                .options
                .get("hostname")
                .and_then(|v| v.as_str())
                .unwrap_or("cloudflare.com")
                .to_string();

            let mut sub_results = Vec::new();
            let mut all_rtts = Vec::new();
            let mut all_jitters = Vec::new();
            let mut max_loss = 0.0_f64;

            // Parallel ping probes
            let ping_futures = targets.iter().map(|target| {
                let target = target.clone();
                let warn_lat = ctx.thresholds.latency_warning_ms;
                let err_lat = ctx.thresholds.latency_error_ms;
                let warn_loss = ctx.thresholds.packet_loss_warning_pct;
                let err_loss = ctx.thresholds.packet_loss_error_pct;
                async move {
                    let s = Utc::now();
                    let t = Instant::now();
                    let stats = tokio::task::spawn_blocking(move || run_ping(&target, ping_count))
                        .await
                        .unwrap_or_default();
                    let elapsed = round2(t.elapsed().as_secs_f64() * 1000.0);
                    (s, elapsed, stats, warn_lat, err_lat, warn_loss, err_loss)
                }
            });

            let ping_outputs = futures::future::join_all(ping_futures).await;
            for (target, (s, elapsed, stats, warn_lat, err_lat, warn_loss, err_loss)) in
                targets.iter().zip(ping_outputs.into_iter())
            {
                let status = if stats.received == 0 || stats.packet_loss_pct >= err_loss {
                    TestStatus::Failed
                } else if stats.avg_ms >= err_lat {
                    TestStatus::Failed
                } else if stats.packet_loss_pct >= warn_loss || stats.avg_ms >= warn_lat {
                    TestStatus::Warning
                } else {
                    TestStatus::Passed
                };

                if stats.received > 0 {
                    all_rtts.push(stats.avg_ms);
                    all_jitters.push(stats.jitter_ms);
                }
                max_loss = max_loss.max(stats.packet_loss_pct);

                let mut custom = HashMap::new();
                custom.insert("samples_ms".into(), serde_json::json!(stats.samples_ms));
                custom.insert("sent".into(), serde_json::json!(stats.sent));
                custom.insert("received".into(), serde_json::json!(stats.received));

                let msg = if stats.received > 0 {
                    format!(
                        "avg {:.1}ms (min {:.1} / max {:.1}), jitter {:.1}ms, loss {:.0}% ({}/{})",
                        stats.avg_ms,
                        stats.min_ms,
                        stats.max_ms,
                        stats.jitter_ms,
                        stats.packet_loss_pct,
                        stats.received,
                        stats.sent
                    )
                } else {
                    format!(
                        "No ICMP echo replies received from {} (100% loss)",
                        target
                    )
                };

                sub_results.push(TestResult {
                    layer: 3,
                    name: format!("ICMP Ping {}", target),
                    status,
                    message: msg,
                    start_time: s,
                    end_time: Utc::now(),
                    metrics: TestMetrics {
                        duration_ms: elapsed,
                        latency_ms: stats.avg_ms,
                        min_latency_ms: stats.min_ms,
                        max_latency_ms: stats.max_ms,
                        jitter_ms: stats.jitter_ms,
                        packet_loss_pct: stats.packet_loss_pct,
                        reliability_pct: round2(100.0 - stats.packet_loss_pct),
                        custom,
                        ..Default::default()
                    },
                    sub_results: vec![],
                    diagnostics: Some(serde_json::json!({
                        "target": target,
                        "sent": stats.sent,
                        "received": stats.received,
                        "samples_ms": stats.samples_ms,
                        "min_ms": stats.min_ms,
                        "avg_ms": stats.avg_ms,
                        "max_ms": stats.max_ms,
                        "jitter_ms": stats.jitter_ms,
                        "packet_loss_pct": stats.packet_loss_pct,
                    })),
                });
            }

            // Async DNS lookup timing
            let dns_start = Utc::now();
            let dns_timer = Instant::now();
            let dns_target = format!("{}:443", hostname);
            let dns_result = tokio::time::timeout(
                std::time::Duration::from_millis(ctx.config.timeout_ms.min(5000)),
                tokio::net::lookup_host(dns_target),
            )
            .await;
            let dns_ms = round2(dns_timer.elapsed().as_secs_f64() * 1000.0);

            match dns_result {
                Ok(Ok(addrs)) => {
                    let ips: Vec<String> = addrs.map(|a| a.ip().to_string()).collect();
                    sub_results.push(TestResult {
                        layer: 3,
                        name: format!("DNS Lookup {}", hostname),
                        status: if ips.is_empty() {
                            TestStatus::Failed
                        } else {
                            TestStatus::Passed
                        },
                        message: format!(
                            "Resolved {} address(es) in {:.1}ms: {}",
                            ips.len(),
                            dns_ms,
                            ips.iter().take(3).cloned().collect::<Vec<_>>().join(", ")
                        ),
                        start_time: dns_start,
                        end_time: Utc::now(),
                        metrics: TestMetrics {
                            duration_ms: dns_ms,
                            latency_ms: dns_ms,
                            response_time_ms: dns_ms,
                            reliability_pct: 100.0,
                            ..Default::default()
                        },
                        sub_results: vec![],
                        diagnostics: Some(serde_json::json!({
                            "hostname": hostname,
                            "resolved_ips": ips,
                            "lookup_ms": dns_ms,
                        })),
                    });
                }
                _ => {
                    sub_results.push(TestResult {
                        layer: 3,
                        name: format!("DNS Lookup {}", hostname),
                        status: TestStatus::Failed,
                        message: format!("Failed to resolve {}", hostname),
                        start_time: dns_start,
                        end_time: Utc::now(),
                        metrics: TestMetrics {
                            duration_ms: dns_ms,
                            reliability_pct: 0.0,
                            ..Default::default()
                        },
                        sub_results: vec![],
                        diagnostics: Some(serde_json::json!({
                            "hostname": hostname,
                            "error": "DNS resolution failed or timed out",
                        })),
                    });
                }
            }

            // Default gateway discovery
            let gateway = tokio::task::spawn_blocking(detect_default_gateway)
                .await
                .unwrap_or(None);

            let avg_rtt = if all_rtts.is_empty() {
                0.0
            } else {
                round2(all_rtts.iter().sum::<f64>() / all_rtts.len() as f64)
            };
            let avg_jitter = if all_jitters.is_empty() {
                0.0
            } else {
                round2(all_jitters.iter().sum::<f64>() / all_jitters.len() as f64)
            };
            let overall_status = TestResult::aggregate_status(&sub_results);

            let mut custom = HashMap::new();
            if let Some(ref gw) = gateway {
                custom.insert("default_gateway".into(), serde_json::json!(gw));
            }

            TestResult {
                layer: 3,
                name: "Network Layer".into(),
                status: overall_status,
                message: format!(
                    "ICMP avg {:.1}ms, jitter {:.1}ms, max loss {:.0}%{}",
                    avg_rtt,
                    avg_jitter,
                    max_loss,
                    gateway
                        .as_ref()
                        .map(|g| format!(" — gateway {}", g))
                        .unwrap_or_default()
                ),
                start_time: started,
                end_time: Utc::now(),
                metrics: TestMetrics {
                    duration_ms: round2(timer.elapsed().as_secs_f64() * 1000.0),
                    latency_ms: avg_rtt,
                    jitter_ms: avg_jitter,
                    packet_loss_pct: max_loss,
                    reliability_pct: round2(100.0 - max_loss),
                    custom,
                    ..Default::default()
                },
                sub_results,
                diagnostics: Some(serde_json::json!({
                    "default_gateway": gateway,
                    "targets": targets,
                    "avg_rtt_ms": avg_rtt,
                    "avg_jitter_ms": avg_jitter,
                })),
            }
        })
    }
}

fn run_ping(target: &str, count: usize) -> PingStats {
    let count_str = count.to_string();
    let mut cmd = hidden_command("ping");
    #[cfg(target_os = "windows")]
    cmd.args(["-n", &count_str, "-w", "1500", target]);
    #[cfg(not(target_os = "windows"))]
    cmd.args(["-c", &count_str, "-W", "2", target]);

    let output = match cmd.output() {
        Ok(o) => o,
        Err(_) => {
            return PingStats {
                sent: count,
                received: 0,
                packet_loss_pct: 100.0,
                ..Default::default()
            }
        }
    };

    let text = String::from_utf8_lossy(&output.stdout);
    parse_ping_output(&text, count)
}

pub fn parse_ping_output(text: &str, requested_count: usize) -> PingStats {
    let rtt_re = Regex::new(r"(?i)time\s*([<=])\s*([0-9]+(?:\.[0-9]+)?)\s*ms").unwrap();
    let loss_re = Regex::new(r"\((\d+(?:\.\d+)?)%\s*loss\)").unwrap();
    let linux_loss_re = Regex::new(r"(\d+(?:\.\d+)?)%\s*packet\s*loss").unwrap();

    let mut samples = Vec::new();
    for cap in rtt_re.captures_iter(text) {
        let op = &cap[1];
        if let Ok(mut v) = cap[2].parse::<f64>() {
            if op == "<" && v >= 1.0 {
                v = 0.5;
            }
            samples.push(round2(v));
        }
    }

    let sent = requested_count.max(samples.len());
    let received = samples.len();
    let packet_loss_pct = if let Some(cap) = loss_re
        .captures(text)
        .or_else(|| linux_loss_re.captures(text))
    {
        cap[1].parse::<f64>().unwrap_or(100.0)
    } else if sent > 0 {
        round2(((sent.saturating_sub(received)) as f64 / sent as f64) * 100.0)
    } else {
        100.0
    };

    let (min_ms, avg_ms, max_ms, jitter_ms) = if !samples.is_empty() {
        let min = samples.iter().cloned().fold(f64::INFINITY, f64::min);
        let max = samples.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
        let avg = samples.iter().sum::<f64>() / samples.len() as f64;
        let jitter = if samples.len() > 1 {
            let sum_diff: f64 = samples.windows(2).map(|w| (w[1] - w[0]).abs()).sum();
            sum_diff / (samples.len() - 1) as f64
        } else {
            0.0
        };
        (round2(min), round2(avg), round2(max), round2(jitter))
    } else {
        (0.0, 0.0, 0.0, 0.0)
    };

    PingStats {
        sent,
        received,
        packet_loss_pct,
        samples_ms: samples,
        min_ms,
        avg_ms,
        max_ms,
        jitter_ms,
    }
}

fn detect_default_gateway() -> Option<String> {
    #[cfg(target_os = "windows")]
    {
        let output = hidden_command("route").args(["print", "-4"]).output().ok()?;
        let text = String::from_utf8_lossy(&output.stdout);
        for line in text.lines() {
            let parts: Vec<&str> = line.split_whitespace().collect();
            if parts.len() >= 3 && parts[0] == "0.0.0.0" && parts[1] == "0.0.0.0" {
                return Some(parts[2].to_string());
            }
        }
        None
    }
    #[cfg(not(target_os = "windows"))]
    {
        let output = hidden_command("ip").args(["route", "show", "default"]).output().ok()?;
        let text = String::from_utf8_lossy(&output.stdout);
        let parts: Vec<&str> = text.split_whitespace().collect();
        parts.iter().position(|p| *p == "via").and_then(|i| parts.get(i + 1).map(|s| s.to_string()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_windows_ping_with_sub_ms_and_jitter() {
        let sample = r#"
Pinging 1.1.1.1 with 32 bytes of data:
Reply from 1.1.1.1: bytes=32 time=12ms TTL=57
Reply from 1.1.1.1: bytes=32 time=14ms TTL=57
Reply from 1.1.1.1: bytes=32 time=10ms TTL=57
Reply from 1.1.1.1: bytes=32 time<1ms TTL=57

Ping statistics for 1.1.1.1:
    Packets: Sent = 4, Received = 4, Lost = 0 (0% loss),
"#;
        let stats = parse_ping_output(sample, 4);
        assert_eq!(stats.received, 4);
        assert_eq!(stats.packet_loss_pct, 0.0);
        assert_eq!(stats.min_ms, 0.5);
        assert_eq!(stats.max_ms, 14.0);
        assert!(stats.jitter_ms > 0.0);
    }
}
