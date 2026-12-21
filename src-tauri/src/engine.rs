use crate::config::AppConfig;
use crate::history;
use crate::layers::{runner_for, LayerContext};
use crate::models::{DiagnosticRun, TelemetryEvent, TestResult, TestStatus};
use crate::security;
use chrono::Utc;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use tokio::sync::{Mutex, Semaphore};
use tokio_util::sync::CancellationToken;

pub struct TestEngine {
    data_dir: PathBuf,
    active_cancel: Mutex<Option<CancellationToken>>,
}

impl TestEngine {
    pub fn new(data_dir: PathBuf) -> Self {
        Self {
            data_dir,
            active_cancel: Mutex::new(None),
        }
    }

    pub async fn cancel(&self) -> bool {
        let guard = self.active_cancel.lock().await;
        if let Some(ref token) = *guard {
            token.cancel();
            true
        } else {
            false
        }
    }

    pub async fn run_diagnostic(
        &self,
        app: AppHandle,
        config: AppConfig,
        selected_layers: Vec<u8>,
    ) -> Result<DiagnosticRun, String> {
        let mut layers = selected_layers;
        layers.retain(|l| (1..=7).contains(l));
        layers.sort();
        layers.dedup();
        if layers.is_empty() {
            layers = vec![1, 2, 3, 4, 5, 6, 7];
        }

        // Cancel any previous run
        let token = CancellationToken::new();
        {
            let mut guard = self.active_cancel.lock().await;
            if let Some(prev) = guard.replace(token.clone()) {
                prev.cancel();
            }
        }

        let started_at = Utc::now();
        let timer = Instant::now();
        let run_id = format!("run_{}", started_at.format("%Y%m%d_%H%M%S"));
        let total_layers = layers.len();

        emit(
            &app,
            TelemetryEvent::RunStarted {
                run_id: run_id.clone(),
                layers: layers.clone(),
                total_layers,
            },
        );
        emit_log(&app, "info", None, format!("Starting diagnostic run {run_id} across layers {layers:?}"));

        let completed_counter = Arc::new(Mutex::new(0usize));
        let results_acc = Arc::new(Mutex::new(Vec::<TestResult>::new()));

        if config.concurrent_mode {
            let sem = Arc::new(Semaphore::new(config.max_concurrent.clamp(1, 8)));
            let mut handles = Vec::new();
            for layer in &layers {
                let l = *layer;
                let cfg = config.clone();
                let app_c = app.clone();
                let run_id_c = run_id.clone();
                let token_c = token.clone();
                let sem_c = sem.clone();
                let completed_c = completed_counter.clone();
                let results_c = results_acc.clone();

                handles.push(tokio::spawn(async move {
                    let _permit = sem_c.acquire().await.ok();
                    if token_c.is_cancelled() {
                        return;
                    }
                    let res = execute_layer_with_retry(&app_c, &run_id_c, l, &cfg, &token_c).await;
                    if let Some(result) = res {
                        for sub in &result.sub_results {
                            emit(
                                &app_c,
                                TelemetryEvent::ProbePulse {
                                    run_id: run_id_c.clone(),
                                    layer: l,
                                    target: sub.name.clone(),
                                    latency_ms: sub.metrics.latency_ms,
                                    ok: matches!(sub.status, TestStatus::Passed | TestStatus::Warning),
                                },
                            );
                        }
                        let mut count = completed_c.lock().await;
                        *count += 1;
                        let completed_now = *count;
                        drop(count);
                        emit(
                            &app_c,
                            TelemetryEvent::LayerCompleted {
                                run_id: run_id_c.clone(),
                                layer: l,
                                completed_count: completed_now,
                                total_layers,
                                result: result.clone(),
                            },
                        );
                        results_c.lock().await.push(result);
                    }
                }));
            }
            for h in handles {
                let _ = h.await;
            }
        } else {
            for layer in &layers {
                if token.is_cancelled() {
                    break;
                }
                if let Some(result) =
                    execute_layer_with_retry(&app, &run_id, *layer, &config, &token).await
                {
                    let should_stop = config.stop_on_failure && result.status == TestStatus::Failed;
                    for sub in &result.sub_results {
                        emit(
                            &app,
                            TelemetryEvent::ProbePulse {
                                run_id: run_id.clone(),
                                layer: *layer,
                                target: sub.name.clone(),
                                latency_ms: sub.metrics.latency_ms,
                                ok: matches!(sub.status, TestStatus::Passed | TestStatus::Warning),
                            },
                        );
                    }
                    let mut count = completed_counter.lock().await;
                    *count += 1;
                    let completed_now = *count;
                    drop(count);
                    emit(
                        &app,
                        TelemetryEvent::LayerCompleted {
                            run_id: run_id.clone(),
                            layer: *layer,
                            completed_count: completed_now,
                            total_layers,
                            result: result.clone(),
                        },
                    );
                    results_acc.lock().await.push(result);
                    if should_stop {
                        emit_log(
                            &app,
                            "warn",
                            Some(*layer),
                            "Stopping sequential run due to stop_on_failure policy".into(),
                        );
                        break;
                    }
                }
            }
        }

        if token.is_cancelled() {
            emit(&app, TelemetryEvent::RunCancelled { run_id: run_id.clone() });
            emit_log(&app, "warn", None, format!("Run {run_id} cancelled by user"));
            let mut guard = self.active_cancel.lock().await;
            *guard = None;
            return Err("Diagnostic run cancelled".into());
        }

        // Security assessment
        emit_log(&app, "info", None, "Running local security posture & port exposure scan...".into());
        let sec = security::collect_security_findings().await;
        emit(
            &app,
            TelemetryEvent::SecurityCompleted {
                run_id: run_id.clone(),
                findings: sec.clone(),
            },
        );

        let mut results = results_acc.lock().await.clone();
        results.sort_by_key(|r| r.layer);

        let overall_status = TestResult::aggregate_status(&results);
        let health_score = compute_health_score(&results, &sec);
        let ended_at = Utc::now();
        let duration_ms = ((timer.elapsed().as_secs_f64() * 1000.0) * 100.0).round() / 100.0;

        let run = DiagnosticRun {
            id: run_id.clone(),
            started_at,
            ended_at,
            duration_ms,
            selected_layers: layers,
            overall_status,
            health_score,
            results,
            security: Some(sec),
        };

        if config.save_history {
            if let Err(e) = history::save_run(&self.data_dir, &run, config.history_retention) {
                emit_log(&app, "error", None, format!("Failed to save history: {e}"));
            }
        }

        emit(&app, TelemetryEvent::RunCompleted { run: run.clone() });
        emit_log(
            &app,
            "info",
            None,
            format!(
                "Run {run_id} complete — Health {}/100 ({}) in {:.0}ms",
                run.health_score,
                run.overall_status.as_str(),
                run.duration_ms
            ),
        );

        let mut guard = self.active_cancel.lock().await;
        *guard = None;

        Ok(run)
    }
}

async fn execute_layer_with_retry(
    app: &AppHandle,
    run_id: &str,
    layer: u8,
    config: &AppConfig,
    cancel: &CancellationToken,
) -> Option<TestResult> {
    let layer_cfg = config.layer_config(layer)?.clone();
    let runner = runner_for(layer)?;
    let retry = layer_cfg
        .retry
        .clone()
        .unwrap_or_else(|| config.global_retry.clone());
    let max_attempts = if retry.enabled { retry.count.min(4) } else { 0 };

    let ctx = LayerContext {
        layer,
        config: layer_cfg.clone(),
        thresholds: config.alert_thresholds.clone(),
    };

    let mut last_result = None;
    for attempt in 0..=max_attempts {
        if cancel.is_cancelled() {
            return None;
        }
        let name = format!("Layer {}", layer);
        emit(
            app,
            TelemetryEvent::LayerStarted {
                run_id: run_id.to_string(),
                layer,
                name,
                attempt: attempt + 1,
            },
        );

        let timeout = Duration::from_millis(layer_cfg.timeout_ms.max(1000));
        let fut = runner.run(&ctx);
        let result = tokio::select! {
            _ = cancel.cancelled() => return None,
            res = tokio::time::timeout(timeout, fut) => match res {
                Ok(r) => r,
                Err(_) => TestResult {
                    layer,
                    name: format!("Layer {} Timeout", layer),
                    status: TestStatus::Failed,
                    message: format!("Layer {} exceeded {}ms timeout", layer, timeout.as_millis()),
                    start_time: Utc::now(),
                    end_time: Utc::now(),
                    metrics: Default::default(),
                    sub_results: vec![],
                    diagnostics: None,
                },
            }
        };

        let passed = !matches!(result.status, TestStatus::Failed);
        emit_log(
            app,
            if passed { "info" } else { "warn" },
            Some(layer),
            format!(
                "L{} {} — {} ({:.0}ms)",
                layer,
                result.status.as_str(),
                result.message,
                result.metrics.duration_ms
            ),
        );

        last_result = Some(result);
        if passed || attempt >= max_attempts {
            break;
        }

        let backoff_ms = (retry.interval_ms as f64 * retry.backoff_factor.powi(attempt as i32)) as u64;
        tokio::select! {
            _ = cancel.cancelled() => return None,
            _ = tokio::time::sleep(Duration::from_millis(backoff_ms.min(4000))) => {}
        }
    }

    last_result
}

fn compute_health_score(results: &[TestResult], sec: &crate::models::SecurityFindings) -> u8 {
    if results.is_empty() {
        return 0;
    }
    let layer_sum: f64 = results
        .iter()
        .map(|r| match r.status {
            TestStatus::Passed => 100.0,
            TestStatus::Warning => 78.0,
            TestStatus::Mixed => 55.0,
            TestStatus::Skipped => 80.0,
            TestStatus::Failed => 15.0,
        })
        .sum();
    let layer_avg = layer_sum / results.len() as f64;
    let sec_score = 100.0 - sec.risk_score as f64;
    let blended = layer_avg * 0.80 + sec_score * 0.20;
    blended.round().clamp(0.0, 100.0) as u8
}

fn emit(app: &AppHandle, event: TelemetryEvent) {
    let _ = app.emit("layers://telemetry", event);
}

fn emit_log(app: &AppHandle, level: &str, layer: Option<u8>, message: String) {
    emit(
        app,
        TelemetryEvent::Log {
            level: level.into(),
            layer,
            message,
            timestamp: Utc::now(),
        },
    );
}
