#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

pub mod commands;
pub mod config;
pub mod engine;
pub mod history;
pub mod layers;
pub mod models;
pub mod reports;
pub mod security;

use std::path::PathBuf;
use std::sync::Arc;
use tokio::sync::Mutex;
use tracing_subscriber::EnvFilter;

use crate::config::AppConfig;
use crate::engine::TestEngine;

pub struct AppState {
    pub config: Arc<Mutex<AppConfig>>,
    pub data_dir: PathBuf,
    pub engine: Arc<TestEngine>,
}

fn resolve_data_dir() -> PathBuf {
    if let Some(dir) = dirs_fallback() {
        let _ = std::fs::create_dir_all(&dir);
        return dir;
    }
    let fallback = PathBuf::from("layers-data");
    let _ = std::fs::create_dir_all(&fallback);
    fallback
}

fn dirs_fallback() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        if let Ok(appdata) = std::env::var("APPDATA") {
            return Some(PathBuf::from(appdata).join("LayersStudio"));
        }
    }
    if let Ok(home) = std::env::var("HOME") {
        return Some(PathBuf::from(home).join(".layers-studio"));
    }
    None
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let _ = rustls::crypto::ring::default_provider().install_default();

    let _ = tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .try_init();

    let data_dir = resolve_data_dir();
    let config_path = data_dir.join("config.json");
    let loaded_config = config::load_or_default(&config_path);
    let config_arc = Arc::new(Mutex::new(loaded_config));
    let engine = Arc::new(TestEngine::new(data_dir.clone()));

    let state = AppState {
        config: config_arc,
        data_dir,
        engine,
    };

    tauri::Builder::default()
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            commands::get_layer_catalog,
            commands::get_config,
            commands::update_config,
            commands::reset_config,
            commands::start_diagnostic_run,
            commands::cancel_diagnostic_run,
            commands::get_live_snapshot,
            commands::get_history,
            commands::get_history_run,
            commands::compare_history,
            commands::export_report,
            commands::open_path_in_explorer,
        ])
        .run(tauri::generate_context!())
        .expect("error while running LAYERS desktop application");
}
