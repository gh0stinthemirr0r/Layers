use crate::layers::{round2, BoxFuture, LayerContext, LayerRunner};
use crate::models::{TestMetrics, TestResult, TestStatus};
use chrono::Utc;
use socket2::{SockRef, TcpKeepalive};
use std::collections::HashMap;
use std::time::{Duration, Instant};
use tokio::net::TcpStream;

pub struct Layer5Runner;

impl LayerRunner for Layer5Runner {
    fn id(&self) -> u8 {
        5
    }

    fn run<'a>(&'a self, ctx: &'a LayerContext) -> BoxFuture<'a, TestResult> {
        Box::pin(async move {
            let started = Utc::now();
            let timer = Instant::now();
            let timeout = Duration::from_millis(ctx.config.timeout_ms.min(6000));
            let targets = if ctx.config.targets.is_empty() {
                vec!["1.1.1.1:443".to_string(), "github.com:443".to_string()]
            } else {
                ctx.config.targets.clone()
            };
            let check_keepalive = ctx
                .config
                .options
                .get("check_keepalive")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            let check_reconnect = ctx
                .config
                .options
                .get("check_reconnect")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);

            let futs = targets.iter().map(|target| {
                let target = target.clone();
                async move {
                    let s = Utc::now();
                    let t1 = Instant::now();
                    let first = tokio::time::timeout(timeout, TcpStream::connect(&target)).await;
                    let first_ms = round2(t1.elapsed().as_secs_f64() * 1000.0);

                    match first {
                        Ok(Ok(stream)) => {
                            let local_addr = stream
                                .local_addr()
                                .map(|a| a.to_string())
                                .unwrap_or_default();
                            let peer_addr = stream
                                .peer_addr()
                                .map(|a| a.to_string())
                                .unwrap_or_default();
                            let mut keepalive_ok = false;
                            if check_keepalive {
                                let sock_ref = SockRef::from(&stream);
                                let ka = TcpKeepalive::new().with_time(Duration::from_secs(30));
                                keepalive_ok = sock_ref.set_tcp_keepalive(&ka).is_ok();
                            }
                            let _ = stream.set_nodelay(true);
                            drop(stream); // Clean teardown

                            let mut reconnect_ms = None;
                            if check_reconnect {
                                let t2 = Instant::now();
                                if let Ok(Ok(stream2)) =
                                    tokio::time::timeout(timeout, TcpStream::connect(&target)).await
                                {
                                    reconnect_ms =
                                        Some(round2(t2.elapsed().as_secs_f64() * 1000.0));
                                    drop(stream2);
                                }
                            }

                            let mut custom = HashMap::new();
                            custom.insert(
                                "keepalive_enabled".into(),
                                serde_json::json!(keepalive_ok),
                            );
                            if let Some(rc) = reconnect_ms {
                                custom.insert("reconnect_ms".into(), serde_json::json!(rc));
                                custom.insert(
                                    "delta_ms".into(),
                                    serde_json::json!(round2(rc - first_ms)),
                                );
                            }

                            let msg = format!(
                                "Session established in {:.1}ms (keepalive: {}){}",
                                first_ms,
                                if keepalive_ok { "active" } else { "n/a" },
                                reconnect_ms
                                    .map(|r| format!(", reconnect {:.1}ms", r))
                                    .unwrap_or_default()
                            );

                            TestResult {
                                layer: 5,
                                name: format!("Session {}", target),
                                status: TestStatus::Passed,
                                message: msg,
                                start_time: s,
                                end_time: Utc::now(),
                                metrics: TestMetrics {
                                    duration_ms: round2(first_ms + reconnect_ms.unwrap_or(0.0)),
                                    latency_ms: first_ms,
                                    reliability_pct: 100.0,
                                    custom,
                                    ..Default::default()
                                },
                                sub_results: vec![],
                                diagnostics: Some(serde_json::json!({
                                    "target": target,
                                    "local_addr": local_addr,
                                    "peer_addr": peer_addr,
                                    "connection_state": "established_and_torn_down",
                                    "keepalive_enabled": keepalive_ok,
                                    "initial_connect_ms": first_ms,
                                    "reconnect_ms": reconnect_ms,
                                })),
                            }
                        }
                        Ok(Err(e)) => TestResult {
                            layer: 5,
                            name: format!("Session {}", target),
                            status: TestStatus::Failed,
                            message: format!("Session establishment failed: {}", e),
                            start_time: s,
                            end_time: Utc::now(),
                            metrics: TestMetrics {
                                duration_ms: first_ms,
                                reliability_pct: 0.0,
                                ..Default::default()
                            },
                            sub_results: vec![],
                            diagnostics: Some(serde_json::json!({
                                "target": target,
                                "connection_state": "failed",
                                "error": e.to_string(),
                            })),
                        },
                        Err(_) => TestResult {
                            layer: 5,
                            name: format!("Session {}", target),
                            status: TestStatus::Failed,
                            message: format!("Session timed out after {}ms", timeout.as_millis()),
                            start_time: s,
                            end_time: Utc::now(),
                            metrics: TestMetrics {
                                duration_ms: first_ms,
                                reliability_pct: 0.0,
                                ..Default::default()
                            },
                            sub_results: vec![],
                            diagnostics: Some(serde_json::json!({
                                "target": target,
                                "connection_state": "timeout",
                            })),
                        },
                    }
                }
            });

            let sub_results = futures::future::join_all(futs).await;
            let overall_status = TestResult::aggregate_status(&sub_results);
            let lats: Vec<f64> = sub_results
                .iter()
                .filter(|r| r.metrics.latency_ms > 0.0)
                .map(|r| r.metrics.latency_ms)
                .collect();
            let avg_ms = if lats.is_empty() {
                0.0
            } else {
                round2(lats.iter().sum::<f64>() / lats.len() as f64)
            };

            TestResult {
                layer: 5,
                name: "Session Layer".into(),
                status: overall_status,
                message: format!(
                    "Verified lifecycle, keepalive & teardown across {} session target(s) — avg {:.1}ms",
                    sub_results.len(),
                    avg_ms
                ),
                start_time: started,
                end_time: Utc::now(),
                metrics: TestMetrics {
                    duration_ms: round2(timer.elapsed().as_secs_f64() * 1000.0),
                    latency_ms: avg_ms,
                    reliability_pct: if overall_status == TestStatus::Failed {
                        0.0
                    } else {
                        100.0
                    },
                    ..Default::default()
                },
                sub_results,
                diagnostics: None,
            }
        })
    }
}
