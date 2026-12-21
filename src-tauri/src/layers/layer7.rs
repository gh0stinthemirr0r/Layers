use crate::layers::{round2, BoxFuture, LayerContext, LayerRunner};
use crate::models::{TestMetrics, TestResult, TestStatus};
use chrono::Utc;
use reqwest::redirect::Policy;
use std::collections::HashMap;
use std::time::{Duration, Instant};

pub struct Layer7Runner;

impl LayerRunner for Layer7Runner {
    fn id(&self) -> u8 {
        7
    }

    fn run<'a>(&'a self, ctx: &'a LayerContext) -> BoxFuture<'a, TestResult> {
        Box::pin(async move {
            let started = Utc::now();
            let timer = Instant::now();
            let timeout = Duration::from_millis(ctx.config.timeout_ms.min(12_000));
            let verify_ssl = ctx
                .config
                .options
                .get("verify_ssl")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            let follow_redirects = ctx
                .config
                .options
                .get("follow_redirects")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            let endpoints = if ctx.config.targets.is_empty() {
                vec![
                    "https://www.cloudflare.com".to_string(),
                    "https://www.google.com".to_string(),
                    "https://api.github.com".to_string(),
                ]
            } else {
                ctx.config.targets.clone()
            };

            let client = reqwest::Client::builder()
                .timeout(timeout)
                .user_agent("LAYERS-OSI-Studio/2.0")
                .danger_accept_invalid_certs(!verify_ssl)
                .redirect(if follow_redirects {
                    Policy::limited(8)
                } else {
                    Policy::none()
                })
                .build()
                .ok();

            let mut sub_results = Vec::new();
            let mut total_times = Vec::new();

            if let Some(client) = client {
                let futs = endpoints.iter().map(|url| {
                    let client = client.clone();
                    let url = url.clone();
                    async move { probe_http(&client, &url).await }
                });
                for res in futures::future::join_all(futs).await {
                    if res.metrics.response_time_ms > 0.0 {
                        total_times.push(res.metrics.response_time_ms);
                    }
                    sub_results.push(res);
                }
            } else {
                sub_results.push(TestResult {
                    layer: 7,
                    name: "HTTP Client Init".into(),
                    status: TestStatus::Failed,
                    message: "Failed to initialize HTTP client".into(),
                    start_time: started,
                    end_time: Utc::now(),
                    metrics: TestMetrics::default(),
                    sub_results: vec![],
                    diagnostics: None,
                });
            }

            let overall_status = TestResult::aggregate_status(&sub_results);
            let avg_ms = if total_times.is_empty() {
                0.0
            } else {
                round2(total_times.iter().sum::<f64>() / total_times.len() as f64)
            };
            let ok_count = sub_results
                .iter()
                .filter(|r| matches!(r.status, TestStatus::Passed | TestStatus::Warning))
                .count();

            TestResult {
                layer: 7,
                name: "Application Layer".into(),
                status: overall_status,
                message: format!(
                    "{}/{} HTTP/S endpoint(s) healthy — avg response {:.1}ms",
                    ok_count,
                    sub_results.len(),
                    avg_ms
                ),
                start_time: started,
                end_time: Utc::now(),
                metrics: TestMetrics {
                    duration_ms: round2(timer.elapsed().as_secs_f64() * 1000.0),
                    latency_ms: avg_ms,
                    response_time_ms: avg_ms,
                    reliability_pct: if sub_results.is_empty() {
                        0.0
                    } else {
                        round2((ok_count as f64 / sub_results.len() as f64) * 100.0)
                    },
                    ..Default::default()
                },
                sub_results,
                diagnostics: None,
            }
        })
    }
}

async fn probe_http(client: &reqwest::Client, url: &str) -> TestResult {
    let s = Utc::now();
    let timer = Instant::now();

    match client.get(url).send().await {
        Ok(resp) => {
            let ttfb_ms = round2(timer.elapsed().as_secs_f64() * 1000.0);
            let status_code = resp.status().as_u16();
            let final_url = resp.url().to_string();
            let http_version = format!("{:?}", resp.version());
            let content_type = resp
                .headers()
                .get("content-type")
                .and_then(|v| v.to_str().ok())
                .unwrap_or("unknown")
                .to_string();
            let server = resp
                .headers()
                .get("server")
                .and_then(|v| v.to_str().ok())
                .unwrap_or("")
                .to_string();

            // Audit key security headers
            let sec_headers = [
                ("hsts", "strict-transport-security"),
                ("csp", "content-security-policy"),
                ("x_frame", "x-frame-options"),
                ("x_content_type", "x-content-type-options"),
                ("referrer_policy", "referrer-policy"),
            ];
            let mut header_audit = HashMap::new();
            let mut sec_score = 0usize;
            for (short_key, hdr_name) in sec_headers {
                let present = resp.headers().contains_key(hdr_name);
                if present {
                    sec_score += 1;
                }
                header_audit.insert(short_key.to_string(), present);
            }

            let content_len = resp.content_length().unwrap_or(0);
            let total_ms = round2(timer.elapsed().as_secs_f64() * 1000.0);

            let status = if status_code >= 400 {
                TestStatus::Failed
            } else if status_code >= 300 || sec_score <= 1 {
                TestStatus::Warning
            } else {
                TestStatus::Passed
            };

            let mut custom = HashMap::new();
            custom.insert("status_code".into(), serde_json::json!(status_code));
            custom.insert("security_header_score".into(), serde_json::json!(sec_score));
            custom.insert("security_header_max".into(), serde_json::json!(5));

            TestResult {
                layer: 7,
                name: format!("GET {}", url),
                status,
                message: format!(
                    "HTTP {} ({}) in {:.1}ms — {}/5 security headers",
                    status_code, http_version, total_ms, sec_score
                ),
                start_time: s,
                end_time: Utc::now(),
                metrics: TestMetrics {
                    duration_ms: total_ms,
                    latency_ms: ttfb_ms,
                    response_time_ms: total_ms,
                    reliability_pct: if status_code < 400 { 100.0 } else { 0.0 },
                    custom,
                    ..Default::default()
                },
                sub_results: vec![],
                diagnostics: Some(serde_json::json!({
                    "url": url,
                    "final_url": final_url,
                    "status_code": status_code,
                    "http_version": http_version,
                    "ttfb_ms": ttfb_ms,
                    "total_ms": total_ms,
                    "content_type": content_type,
                    "content_length": content_len,
                    "server": server,
                    "security_headers": header_audit,
                    "security_header_score": sec_score,
                })),
            }
        }
        Err(e) => {
            let total_ms = round2(timer.elapsed().as_secs_f64() * 1000.0);
            TestResult {
                layer: 7,
                name: format!("GET {}", url),
                status: TestStatus::Failed,
                message: format!("Request failed: {}", e),
                start_time: s,
                end_time: Utc::now(),
                metrics: TestMetrics {
                    duration_ms: total_ms,
                    reliability_pct: 0.0,
                    ..Default::default()
                },
                sub_results: vec![],
                diagnostics: Some(serde_json::json!({
                    "url": url,
                    "error": e.to_string(),
                })),
            }
        }
    }
}
