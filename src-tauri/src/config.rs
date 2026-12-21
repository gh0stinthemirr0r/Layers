use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RetryConfig {
    pub enabled: bool,
    pub count: u32,
    pub interval_ms: u64,
    pub backoff_factor: f64,
}

impl Default for RetryConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            count: 2,
            interval_ms: 350,
            backoff_factor: 1.6,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LayerConfig {
    pub enabled: bool,
    pub timeout_ms: u64,
    pub targets: Vec<String>,
    pub priority: u8,
    #[serde(default)]
    pub options: HashMap<String, serde_json::Value>,
    #[serde(default)]
    pub retry: Option<RetryConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AlertThresholds {
    pub latency_warning_ms: f64,
    pub latency_error_ms: f64,
    pub packet_loss_warning_pct: f64,
    pub packet_loss_error_pct: f64,
    pub signal_strength_warning: u8,
    pub signal_strength_error: u8,
    pub jitter_warning_ms: f64,
    pub jitter_error_ms: f64,
}

impl Default for AlertThresholds {
    fn default() -> Self {
        Self {
            latency_warning_ms: 100.0,
            latency_error_ms: 350.0,
            packet_loss_warning_pct: 2.0,
            packet_loss_error_pct: 10.0,
            signal_strength_warning: 50,
            signal_strength_error: 25,
            jitter_warning_ms: 20.0,
            jitter_error_ms: 60.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    pub default_report_format: String,
    pub global_timeout_ms: u64,
    pub concurrent_mode: bool,
    pub max_concurrent: usize,
    pub stop_on_failure: bool,
    pub save_history: bool,
    pub history_retention: usize,
    pub global_retry: RetryConfig,
    pub alert_thresholds: AlertThresholds,
    pub layer1: LayerConfig,
    pub layer2: LayerConfig,
    pub layer3: LayerConfig,
    pub layer4: LayerConfig,
    pub layer5: LayerConfig,
    pub layer6: LayerConfig,
    pub layer7: LayerConfig,
}

impl Default for AppConfig {
    fn default() -> Self {
        let mut l1_opts = HashMap::new();
        l1_opts.insert("attempt_count".into(), serde_json::json!(2));
        l1_opts.insert("min_signal_strength".into(), serde_json::json!(45));

        let mut l2_opts = HashMap::new();
        l2_opts.insert("check_mac".into(), serde_json::json!(true));
        l2_opts.insert("check_mtu".into(), serde_json::json!(true));
        l2_opts.insert("check_arp".into(), serde_json::json!(true));

        let mut l3_opts = HashMap::new();
        l3_opts.insert("hostname".into(), serde_json::json!("cloudflare.com"));
        l3_opts.insert("ping_count".into(), serde_json::json!(4));

        let mut l4_opts = HashMap::new();
        l4_opts.insert("udp_addr".into(), serde_json::json!("8.8.8.8:53"));

        let mut l5_opts = HashMap::new();
        l5_opts.insert("check_keepalive".into(), serde_json::json!(true));
        l5_opts.insert("check_reconnect".into(), serde_json::json!(true));

        let mut l6_opts = HashMap::new();
        l6_opts.insert("check_compression".into(), serde_json::json!(true));
        l6_opts.insert("check_encoding".into(), serde_json::json!(true));

        let mut l7_opts = HashMap::new();
        l7_opts.insert("verify_ssl".into(), serde_json::json!(true));
        l7_opts.insert("follow_redirects".into(), serde_json::json!(true));
        l7_opts.insert("http_method".into(), serde_json::json!("GET"));

        Self {
            default_report_format: "pdf".into(),
            global_timeout_ms: 30_000,
            concurrent_mode: true,
            max_concurrent: 4,
            stop_on_failure: false,
            save_history: true,
            history_retention: 40,
            global_retry: RetryConfig::default(),
            alert_thresholds: AlertThresholds::default(),
            layer1: LayerConfig {
                enabled: true,
                timeout_ms: 8_000,
                targets: vec![],
                priority: 1,
                options: l1_opts,
                retry: None,
            },
            layer2: LayerConfig {
                enabled: true,
                timeout_ms: 6_000,
                targets: vec![],
                priority: 2,
                options: l2_opts,
                retry: None,
            },
            layer3: LayerConfig {
                enabled: true,
                timeout_ms: 12_000,
                targets: vec!["1.1.1.1".into(), "8.8.8.8".into()],
                priority: 3,
                options: l3_opts,
                retry: None,
            },
            layer4: LayerConfig {
                enabled: true,
                timeout_ms: 10_000,
                targets: vec!["1.1.1.1:443".into(), "8.8.8.8:53".into()],
                priority: 4,
                options: l4_opts,
                retry: None,
            },
            layer5: LayerConfig {
                enabled: true,
                timeout_ms: 10_000,
                targets: vec!["1.1.1.1:443".into(), "github.com:443".into()],
                priority: 5,
                options: l5_opts,
                retry: None,
            },
            layer6: LayerConfig {
                enabled: true,
                timeout_ms: 12_000,
                targets: vec!["cloudflare.com:443".into(), "github.com:443".into()],
                priority: 6,
                options: l6_opts,
                retry: None,
            },
            layer7: LayerConfig {
                enabled: true,
                timeout_ms: 15_000,
                targets: vec![
                    "https://www.cloudflare.com".into(),
                    "https://www.google.com".into(),
                    "https://api.github.com".into(),
                ],
                priority: 7,
                options: l7_opts,
                retry: None,
            },
        }
    }
}

impl AppConfig {
    pub fn layer_config(&self, layer: u8) -> Option<&LayerConfig> {
        match layer {
            1 => Some(&self.layer1),
            2 => Some(&self.layer2),
            3 => Some(&self.layer3),
            4 => Some(&self.layer4),
            5 => Some(&self.layer5),
            6 => Some(&self.layer6),
            7 => Some(&self.layer7),
            _ => None,
        }
    }

    pub fn validate(&self) -> Result<(), String> {
        if self.global_timeout_ms < 1000 {
            return Err("Global timeout must be at least 1000ms".into());
        }
        if self.max_concurrent == 0 || self.max_concurrent > 16 {
            return Err("Max concurrent tasks must be between 1 and 16".into());
        }
        if self.alert_thresholds.latency_warning_ms >= self.alert_thresholds.latency_error_ms {
            return Err("Latency warning threshold must be less than error threshold".into());
        }
        if self.alert_thresholds.packet_loss_warning_pct
            >= self.alert_thresholds.packet_loss_error_pct
        {
            return Err("Packet loss warning threshold must be less than error threshold".into());
        }
        if self.alert_thresholds.jitter_warning_ms >= self.alert_thresholds.jitter_error_ms {
            return Err("Jitter warning threshold must be less than error threshold".into());
        }
        let valid_formats = ["pdf", "csv", "json", "html", "md"];
        if !valid_formats.contains(&self.default_report_format.to_lowercase().as_str()) {
            return Err(format!(
                "Unsupported report format '{}'. Choose pdf, csv, json, html, or md.",
                self.default_report_format
            ));
        }
        for l in 1..=7 {
            if let Some(cfg) = self.layer_config(l) {
                if cfg.timeout_ms < 500 {
                    return Err(format!("Layer {} timeout must be at least 500ms", l));
                }
            }
        }
        Ok(())
    }
}

pub fn load_or_default(path: &Path) -> AppConfig {
    match std::fs::read_to_string(path) {
        Ok(content) => match serde_json::from_str::<AppConfig>(&content) {
            Ok(cfg) if cfg.validate().is_ok() => cfg,
            _ => {
                let def = AppConfig::default();
                let _ = save(path, &def);
                def
            }
        },
        Err(_) => {
            let def = AppConfig::default();
            let _ = save(path, &def);
            def
        }
    }
}

pub fn save(path: &Path, config: &AppConfig) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Failed to create dir: {e}"))?;
    }
    let json = serde_json::to_string_pretty(config)
        .map_err(|e| format!("Failed to serialize config: {e}"))?;
    std::fs::write(path, json).map_err(|e| format!("Failed to write config: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_config_is_valid() {
        let cfg = AppConfig::default();
        assert!(cfg.validate().is_ok());
        assert_eq!(cfg.layer3.targets.len(), 2);
    }

    #[test]
    fn invalid_thresholds_are_rejected() {
        let mut cfg = AppConfig::default();
        cfg.alert_thresholds.latency_warning_ms = 500.0;
        cfg.alert_thresholds.latency_error_ms = 100.0;
        assert!(cfg.validate().is_err());
    }
}
