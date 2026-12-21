use crate::config::{self, AppConfig};
use crate::history;
use crate::layers::{self, hidden_command};
use crate::models::{
    DiagnosticRun, HistoryDiff, HistorySummary, LayerMeta, LiveSnapshot,
};
use crate::reports;
use crate::security;
use crate::AppState;
use chrono::Utc;
use tauri::{AppHandle, State};

#[tauri::command]
pub fn get_layer_catalog() -> Vec<LayerMeta> {
    layers::catalog()
}

#[tauri::command]
pub async fn get_config(state: State<'_, AppState>) -> Result<AppConfig, String> {
    Ok(state.config.lock().await.clone())
}

#[tauri::command]
pub async fn update_config(
    state: State<'_, AppState>,
    new_config: AppConfig,
) -> Result<AppConfig, String> {
    new_config.validate()?;
    let path = state.data_dir.join("config.json");
    config::save(&path, &new_config)?;
    let mut guard = state.config.lock().await;
    *guard = new_config.clone();
    Ok(new_config)
}

#[tauri::command]
pub async fn reset_config(state: State<'_, AppState>) -> Result<AppConfig, String> {
    let def = AppConfig::default();
    let path = state.data_dir.join("config.json");
    config::save(&path, &def)?;
    let mut guard = state.config.lock().await;
    *guard = def.clone();
    Ok(def)
}

#[tauri::command]
pub async fn start_diagnostic_run(
    app: AppHandle,
    state: State<'_, AppState>,
    selected_layers: Vec<u8>,
) -> Result<DiagnosticRun, String> {
    let cfg = state.config.lock().await.clone();
    state.engine.run_diagnostic(app, cfg, selected_layers).await
}

#[tauri::command]
pub async fn cancel_diagnostic_run(state: State<'_, AppState>) -> Result<bool, String> {
    Ok(state.engine.cancel().await)
}

#[tauri::command]
pub async fn get_live_snapshot() -> Result<LiveSnapshot, String> {
    let security = security::collect_security_findings().await;
    let hostname = std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_else(|_| "LOCAL-HOST".into());
    let os_name = format!("{} {}", std::env::consts::OS, std::env::consts::ARCH);
    Ok(LiveSnapshot {
        security,
        hostname,
        os_name,
        captured_at: Utc::now(),
    })
}

#[tauri::command]
pub fn get_history(state: State<'_, AppState>, limit: Option<usize>) -> Vec<HistorySummary> {
    history::list_summaries(&state.data_dir, limit.unwrap_or(30))
}

#[tauri::command]
pub fn get_history_run(state: State<'_, AppState>, id: String) -> Result<DiagnosticRun, String> {
    history::load_run(&state.data_dir, &id)
}

#[tauri::command]
pub fn compare_history(
    state: State<'_, AppState>,
    base_id: String,
    compare_id: String,
) -> Result<HistoryDiff, String> {
    let base = history::load_run(&state.data_dir, &base_id)?;
    let compare = history::load_run(&state.data_dir, &compare_id)?;
    Ok(history::diff_runs(&base, &compare))
}

#[tauri::command]
pub fn export_report(
    state: State<'_, AppState>,
    run: DiagnosticRun,
    format: String,
) -> Result<String, String> {
    let path = reports::export_run(&state.data_dir, &run, &format)?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn open_path_in_explorer(path: String) -> Result<(), String> {
    let p = std::path::Path::new(&path);
    #[cfg(target_os = "windows")]
    {
        if p.is_file() {
            hidden_command("explorer")
                .args(["/select,", &path])
                .spawn()
                .map_err(|e| format!("Failed to open Explorer: {e}"))?;
        } else {
            hidden_command("explorer")
                .arg(&path)
                .spawn()
                .map_err(|e| format!("Failed to open Explorer: {e}"))?;
        }
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    {
        hidden_command("open")
            .args(if p.is_file() { vec!["-R", &path] } else { vec![&path] })
            .spawn()
            .map_err(|e| format!("Failed to open Finder: {e}"))?;
        return Ok(());
    }
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        let target = if p.is_file() {
            p.parent().map(|d| d.to_string_lossy().to_string()).unwrap_or(path)
        } else {
            path
        };
        hidden_command("xdg-open")
            .arg(target)
            .spawn()
            .map_err(|e| format!("Failed to open file manager: {e}"))?;
        Ok(())
    }
}
