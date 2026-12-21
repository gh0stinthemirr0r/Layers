use crate::layers::{round2, BoxFuture, LayerContext, LayerRunner};
use crate::models::{TestMetrics, TestResult, TestStatus};
use base64::Engine;
use chrono::Utc;
use flate2::read::GzDecoder;
use flate2::write::GzEncoder;
use flate2::Compression;
use rustls::pki_types::ServerName;
use rustls::{ClientConfig, RootCertStore};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::net::TcpStream;
use tokio_rustls::TlsConnector;
use x509_parser::prelude::*;

pub struct Layer6Runner;

impl LayerRunner for Layer6Runner {
    fn id(&self) -> u8 {
        6
    }

    fn run<'a>(&'a self, ctx: &'a LayerContext) -> BoxFuture<'a, TestResult> {
        Box::pin(async move {
            let started = Utc::now();
            let timer = Instant::now();
            let timeout = Duration::from_millis(ctx.config.timeout_ms.min(8000));
            let tls_targets = if ctx.config.targets.is_empty() {
                vec!["cloudflare.com:443".to_string(), "github.com:443".to_string()]
            } else {
                ctx.config.targets.clone()
            };

            let mut sub_results = Vec::new();
            let mut tls_times = Vec::new();

            // Live TLS + X.509 certificate inspection
            let tls_futs = tls_targets.iter().map(|target| {
                let target = target.clone();
                async move { inspect_tls_target(&target, timeout).await }
            });
            for res in futures::future::join_all(tls_futs).await {
                if res.metrics.latency_ms > 0.0 {
                    tls_times.push(res.metrics.latency_ms);
                }
                sub_results.push(res);
            }

            // Encoding & Compression integrity benchmark
            let check_encoding = ctx
                .config
                .options
                .get("check_encoding")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            let check_compression = ctx
                .config
                .options
                .get("check_compression")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);

            if check_encoding {
                sub_results.push(run_encoding_pipeline_test());
            }
            if check_compression {
                sub_results.push(run_gzip_benchmark());
            }

            let overall_status = TestResult::aggregate_status(&sub_results);
            let avg_ms = if tls_times.is_empty() {
                0.0
            } else {
                round2(tls_times.iter().sum::<f64>() / tls_times.len() as f64)
            };

            TestResult {
                layer: 6,
                name: "Presentation Layer".into(),
                status: overall_status,
                message: format!(
                    "TLS/X.509 inspection on {} endpoint(s) (avg handshake {:.1}ms) + encoding/compression pipelines",
                    tls_targets.len(),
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

async fn inspect_tls_target(target: &str, timeout: Duration) -> TestResult {
    let s = Utc::now();
    let timer = Instant::now();
    let host = target.split(':').next().unwrap_or(target).to_string();
    let addr = if target.contains(':') {
        target.to_string()
    } else {
        format!("{}:443", target)
    };

    let mut root_store = RootCertStore::empty();
    root_store.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    let config = ClientConfig::builder()
        .with_root_certificates(root_store)
        .with_no_client_auth();
    let connector = TlsConnector::from(Arc::new(config));

    let server_name = match ServerName::try_from(host.clone()) {
        Ok(sn) => sn,
        Err(e) => {
            return TestResult {
                layer: 6,
                name: format!("TLS {}", host),
                status: TestStatus::Failed,
                message: format!("Invalid TLS server name '{}': {}", host, e),
                start_time: s,
                end_time: Utc::now(),
                metrics: TestMetrics::default(),
                sub_results: vec![],
                diagnostics: None,
            };
        }
    };

    let tcp = match tokio::time::timeout(timeout, TcpStream::connect(&addr)).await {
        Ok(Ok(stream)) => stream,
        Ok(Err(e)) => {
            return TestResult {
                layer: 6,
                name: format!("TLS {}", host),
                status: TestStatus::Failed,
                message: format!("TCP connect failed before TLS: {}", e),
                start_time: s,
                end_time: Utc::now(),
                metrics: TestMetrics::default(),
                sub_results: vec![],
                diagnostics: Some(serde_json::json!({ "host": host, "error": e.to_string() })),
            };
        }
        Err(_) => {
            return TestResult {
                layer: 6,
                name: format!("TLS {}", host),
                status: TestStatus::Failed,
                message: "TLS connection timed out".into(),
                start_time: s,
                end_time: Utc::now(),
                metrics: TestMetrics::default(),
                sub_results: vec![],
                diagnostics: Some(serde_json::json!({ "host": host, "error": "timeout" })),
            };
        }
    };

    let hs_timer = Instant::now();
    let tls_stream = match tokio::time::timeout(timeout, connector.connect(server_name, tcp)).await {
        Ok(Ok(stream)) => stream,
        Ok(Err(e)) => {
            return TestResult {
                layer: 6,
                name: format!("TLS {}", host),
                status: TestStatus::Failed,
                message: format!("TLS handshake failed: {}", e),
                start_time: s,
                end_time: Utc::now(),
                metrics: TestMetrics::default(),
                sub_results: vec![],
                diagnostics: Some(serde_json::json!({ "host": host, "error": e.to_string() })),
            };
        }
        Err(_) => {
            return TestResult {
                layer: 6,
                name: format!("TLS {}", host),
                status: TestStatus::Failed,
                message: "TLS handshake timed out".into(),
                start_time: s,
                end_time: Utc::now(),
                metrics: TestMetrics::default(),
                sub_results: vec![],
                diagnostics: None,
            };
        }
    };

    let hs_ms = round2(hs_timer.elapsed().as_secs_f64() * 1000.0);
    let (_, conn) = tls_stream.get_ref();
    let proto = conn
        .protocol_version()
        .map(|v| format!("{:?}", v))
        .unwrap_or_else(|| "Unknown".into());
    let cipher = conn
        .negotiated_cipher_suite()
        .map(|c| format!("{:?}", c.suite()))
        .unwrap_or_else(|| "Unknown".into());

    let mut subject = String::new();
    let mut issuer = String::new();
    let mut days_remaining: Option<i64> = None;
    let mut not_after_str = String::new();

    if let Some(certs) = conn.peer_certificates() {
        if let Some(leaf) = certs.first() {
            if let Ok((_, cert)) = X509Certificate::from_der(leaf.as_ref()) {
                subject = cert.subject().to_string();
                issuer = cert.issuer().to_string();
                let exp_ts = cert.validity().not_after.timestamp();
                let now_ts = Utc::now().timestamp();
                days_remaining = Some((exp_ts - now_ts) / 86_400);
                not_after_str = cert.validity().not_after.to_rfc2822().unwrap_or_default();
            }
        }
    }

    let grade = grade_tls(&proto, days_remaining);
    let status = if days_remaining.map(|d| d <= 0).unwrap_or(false) {
        TestStatus::Failed
    } else if days_remaining.map(|d| d < 21).unwrap_or(false) || !proto.contains("TLSv1_3") && !proto.contains("TLSv1_2") {
        TestStatus::Warning
    } else {
        TestStatus::Passed
    };

    let pretty_proto = proto.replace("TLSv1_3", "TLS 1.3").replace("TLSv1_2", "TLS 1.2");
    let mut custom = HashMap::new();
    custom.insert("tls_version".into(), serde_json::json!(pretty_proto));
    custom.insert("cipher_suite".into(), serde_json::json!(cipher));
    custom.insert("grade".into(), serde_json::json!(grade));
    if let Some(d) = days_remaining {
        custom.insert("cert_days_remaining".into(), serde_json::json!(d));
    }

    TestResult {
        layer: 6,
        name: format!("TLS {}", host),
        status,
        message: format!(
            "Grade {} — {} / {} in {:.1}ms{}",
            grade,
            pretty_proto,
            cipher,
            hs_ms,
            days_remaining
                .map(|d| format!(" ({}d to cert expiry)", d))
                .unwrap_or_default()
        ),
        start_time: s,
        end_time: Utc::now(),
        metrics: TestMetrics {
            duration_ms: round2(timer.elapsed().as_secs_f64() * 1000.0),
            latency_ms: hs_ms,
            reliability_pct: if status == TestStatus::Failed { 0.0 } else { 100.0 },
            custom,
            ..Default::default()
        },
        sub_results: vec![],
        diagnostics: Some(serde_json::json!({
            "host": host,
            "tls_version": pretty_proto,
            "cipher_suite": cipher,
            "grade": grade,
            "subject": subject,
            "issuer": issuer,
            "not_after": not_after_str,
            "days_remaining": days_remaining,
            "handshake_ms": hs_ms,
        })),
    }
}

fn grade_tls(proto: &str, days_remaining: Option<i64>) -> &'static str {
    if let Some(d) = days_remaining {
        if d <= 0 {
            return "F";
        }
    }
    if proto.contains("TLSv1_3") {
        if days_remaining.map(|d| d >= 14).unwrap_or(true) {
            "A+"
        } else {
            "B"
        }
    } else if proto.contains("TLSv1_2") {
        if days_remaining.map(|d| d >= 14).unwrap_or(true) {
            "A"
        } else {
            "B"
        }
    } else {
        "C"
    }
}

pub fn run_encoding_pipeline_test() -> TestResult {
    let s = Utc::now();
    let timer = Instant::now();
    let sample = serde_json::json!({
        "suite": "LAYERS",
        "version": "2.0.0",
        "utf8": "⚡ OSI Telemetry — αβγδε 日本語",
        "vectors": (0..64).collect::<Vec<u32>>(),
    });
    let json_bytes = serde_json::to_vec(&sample).unwrap_or_default();
    let b64 = base64::engine::general_purpose::STANDARD.encode(&json_bytes);
    let decoded = base64::engine::general_purpose::STANDARD
        .decode(&b64)
        .unwrap_or_default();
    let roundtrip_ok = decoded == json_bytes;

    TestResult {
        layer: 6,
        name: "JSON & Base64 Codec".into(),
        status: if roundtrip_ok {
            TestStatus::Passed
        } else {
            TestStatus::Failed
        },
        message: format!(
            "UTF-8 JSON ({} B) → Base64 ({} B) integrity {}",
            json_bytes.len(),
            b64.len(),
            if roundtrip_ok { "verified" } else { "FAILED" }
        ),
        start_time: s,
        end_time: Utc::now(),
        metrics: TestMetrics {
            duration_ms: round2(timer.elapsed().as_secs_f64() * 1000.0),
            reliability_pct: if roundtrip_ok { 100.0 } else { 0.0 },
            ..Default::default()
        },
        sub_results: vec![],
        diagnostics: Some(serde_json::json!({
            "raw_bytes": json_bytes.len(),
            "base64_bytes": b64.len(),
            "verified": roundtrip_ok,
        })),
    }
}

pub fn run_gzip_benchmark() -> TestResult {
    let s = Utc::now();
    let timer = Instant::now();
    let payload: Vec<u8> = (0..65_536)
        .map(|i| ((i * 7 + (i / 13)) % 26) as u8 + b'a')
        .collect();

    let mut encoder = GzEncoder::new(Vec::new(), Compression::fast());
    let _ = encoder.write_all(&payload);
    let compressed = encoder.finish().unwrap_or_default();

    let mut decoder = GzDecoder::new(&compressed[..]);
    let mut restored = Vec::with_capacity(payload.len());
    let _ = decoder.read_to_end(&mut restored);

    let elapsed_s = timer.elapsed().as_secs_f64().max(1e-6);
    let ok = restored == payload;
    let ratio = if payload.is_empty() {
        1.0
    } else {
        round2(compressed.len() as f64 / payload.len() as f64)
    };
    let mb_s = round2(((payload.len() * 2) as f64 / (1024.0 * 1024.0)) / elapsed_s);

    let mut custom = HashMap::new();
    custom.insert("compression_ratio".into(), serde_json::json!(ratio));
    custom.insert("compressed_bytes".into(), serde_json::json!(compressed.len()));

    TestResult {
        layer: 6,
        name: "Gzip Compression Pipeline".into(),
        status: if ok {
            TestStatus::Passed
        } else {
            TestStatus::Failed
        },
        message: format!(
            "64 KB round-trip {} — ratio {:.2}x ({:.1} MB/s)",
            if ok { "verified" } else { "FAILED" },
            ratio,
            mb_s
        ),
        start_time: s,
        end_time: Utc::now(),
        metrics: TestMetrics {
            duration_ms: round2(elapsed_s * 1000.0),
            transfer_rate_mb_s: mb_s,
            reliability_pct: if ok { 100.0 } else { 0.0 },
            custom,
            ..Default::default()
        },
        sub_results: vec![],
        diagnostics: Some(serde_json::json!({
            "raw_bytes": payload.len(),
            "compressed_bytes": compressed.len(),
            "ratio": ratio,
            "throughput_mb_s": mb_s,
            "verified": ok,
        })),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codec_and_gzip_roundtrip_pass() {
        assert_eq!(run_encoding_pipeline_test().status, TestStatus::Passed);
        assert_eq!(run_gzip_benchmark().status, TestStatus::Passed);
    }

    #[test]
    fn tls_grading_works() {
        assert_eq!(grade_tls("TLSv1_3", Some(90)), "A+");
        assert_eq!(grade_tls("TLSv1_2", Some(30)), "A");
        assert_eq!(grade_tls("TLSv1_3", Some(-2)), "F");
    }
}
