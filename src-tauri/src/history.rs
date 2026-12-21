use crate::models::{DiagnosticRun, HistoryDiff, HistorySummary, LayerDiffItem, TestStatus};
use std::path::{Path, PathBuf};

fn history_dir(data_dir: &Path) -> PathBuf {
    let dir = data_dir.join("history");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub fn save_run(data_dir: &Path, run: &DiagnosticRun, retention: usize) -> Result<PathBuf, String> {
    let dir = history_dir(data_dir);
    let path = dir.join(format!("{}.json", run.id));
    let json = serde_json::to_string_pretty(run)
        .map_err(|e| format!("Failed to serialize run: {e}"))?;
    std::fs::write(&path, json).map_err(|e| format!("Failed to write history: {e}"))?;

    // Trim old entries
    let mut files: Vec<(std::time::SystemTime, PathBuf)> = std::fs::read_dir(&dir)
        .ok()
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let p = e.path();
            if p.extension().and_then(|s| s.to_str()) == Some("json") {
                let mtime = e.metadata().ok()?.modified().ok()?;
                Some((mtime, p))
            } else {
                None
            }
        })
        .collect();
    files.sort_by(|a, b| b.0.cmp(&a.0));
    if files.len() > retention && retention > 0 {
        for (_, old_path) in files.into_iter().skip(retention) {
            let _ = std::fs::remove_file(old_path);
        }
    }

    Ok(path)
}

pub fn list_summaries(data_dir: &Path, limit: usize) -> Vec<HistorySummary> {
    let dir = history_dir(data_dir);
    let mut runs = Vec::new();
    if let Ok(entries) = std::fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|s| s.to_str()) != Some("json") {
                continue;
            }
            if let Ok(raw) = std::fs::read_to_string(&path) {
                if let Ok(run) = serde_json::from_str::<DiagnosticRun>(&raw) {
                    let passed_count = run
                        .results
                        .iter()
                        .filter(|r| r.status == TestStatus::Passed)
                        .count();
                    let warning_count = run
                        .results
                        .iter()
                        .filter(|r| r.status == TestStatus::Warning)
                        .count();
                    let failed_count = run
                        .results
                        .iter()
                        .filter(|r| matches!(r.status, TestStatus::Failed | TestStatus::Mixed))
                        .count();
                    runs.push(HistorySummary {
                        id: run.id,
                        started_at: run.started_at,
                        duration_ms: run.duration_ms,
                        overall_status: run.overall_status,
                        health_score: run.health_score,
                        selected_layers: run.selected_layers,
                        passed_count,
                        warning_count,
                        failed_count,
                        risk_score: run.security.as_ref().map(|s| s.risk_score).unwrap_or(0),
                    });
                }
            }
        }
    }
    runs.sort_by(|a, b| b.started_at.cmp(&a.started_at));
    runs.truncate(limit);
    runs
}

pub fn load_run(data_dir: &Path, id: &str) -> Result<DiagnosticRun, String> {
    // Reject path traversal
    if id.contains("..") || id.contains('/') || id.contains('\\') {
        return Err("Invalid run ID".into());
    }
    let path = history_dir(data_dir).join(format!("{id}.json"));
    let raw = std::fs::read_to_string(&path)
        .map_err(|_| format!("Run '{id}' not found in history"))?;
    serde_json::from_str(&raw).map_err(|e| format!("Failed to parse history file: {e}"))
}

pub fn diff_runs(base: &DiagnosticRun, compare: &DiagnosticRun) -> HistoryDiff {
    let mut items = Vec::new();
    for b in &base.results {
        if let Some(c) = compare.results.iter().find(|r| r.layer == b.layer) {
            let lat_delta = ((c.metrics.latency_ms - b.metrics.latency_ms) * 100.0).round() / 100.0;
            let loss_delta =
                ((c.metrics.packet_loss_pct - b.metrics.packet_loss_pct) * 100.0).round() / 100.0;
            items.push(LayerDiffItem {
                layer: b.layer,
                name: b.name.clone(),
                base_status: b.status.as_str().to_string(),
                compare_status: c.status.as_str().to_string(),
                status_changed: b.status != c.status,
                base_latency_ms: b.metrics.latency_ms,
                compare_latency_ms: c.metrics.latency_ms,
                latency_delta_ms: lat_delta,
                packet_loss_delta_pct: loss_delta,
            });
        }
    }
    items.sort_by_key(|i| i.layer);
    HistoryDiff {
        base_id: base.id.clone(),
        compare_id: compare.id.clone(),
        health_score_delta: compare.health_score as i16 - base.health_score as i16,
        duration_delta_ms: ((compare.duration_ms - base.duration_ms) * 100.0).round() / 100.0,
        items,
    }
}
