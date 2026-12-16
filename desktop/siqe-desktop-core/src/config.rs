use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::Path;
use url::Url;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ServerMode {
    Builtin,
    Remote,
}

impl Default for ServerMode {
    fn default() -> Self {
        Self::Builtin
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DesktopConfig {
    #[serde(default)]
    pub server_mode: ServerMode,
    #[serde(default = "default_remote_url")]
    pub remote_url: String,
    #[serde(default = "default_keep_in_tray")]
    pub keep_in_tray: bool,
    #[serde(default)]
    pub start_at_login: bool,
}

fn default_remote_url() -> String {
    "http://127.0.0.1:8080".to_string()
}

const fn default_keep_in_tray() -> bool {
    true
}

impl Default for DesktopConfig {
    fn default() -> Self {
        Self {
            server_mode: ServerMode::Builtin,
            remote_url: default_remote_url(),
            keep_in_tray: true,
            start_at_login: false,
        }
    }
}

/// Normalize and validate a remote SIQE server URL (http/https only).
pub fn normalize_remote_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Server address cannot be empty.".to_string());
    }
    let parsed = Url::parse(trimmed).map_err(|e| format!("Invalid server address: {e}"))?;
    match parsed.scheme() {
        "http" | "https" => {}
        other => return Err(format!("Unsupported URL scheme '{other}'; use http or https.")),
    }
    if parsed.host_str().is_none() {
        return Err("Server address must include a host name.".to_string());
    }
    Ok(parsed.to_string().trim_end_matches('/').to_string())
}

/// Load desktop configuration from disk, returning defaults if the file does not exist yet.
pub fn load_config(path: &Path) -> Result<DesktopConfig, String> {
    if !path.exists() {
        return Ok(DesktopConfig::default());
    }
    let raw = fs::read_to_string(path).map_err(|e| format!("Failed to read config: {e}"))?;
    serde_json::from_str::<DesktopConfig>(&raw).map_err(|e| format!("Invalid desktop config JSON: {e}"))
}

/// Persist desktop configuration atomically via a temporary file and rename (ARC-16).
pub fn save_config_atomic(path: &Path, config: &DesktopConfig) -> Result<(), String> {
    if config.server_mode == ServerMode::Remote {
        normalize_remote_url(&config.remote_url)?;
    }
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create config dir: {e}"))?;
    }
    let serialized =
        serde_json::to_string_pretty(config).map_err(|e| format!("Failed to serialize config: {e}"))?;

    let tmp_name = format!(
        ".{}.tmp",
        path.file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("desktop-config.json")
    );
    let tmp_path = path.with_file_name(tmp_name);
    {
        let mut file =
            fs::File::create(&tmp_path).map_err(|e| format!("Failed to create temp config: {e}"))?;
        file.write_all(serialized.as_bytes())
            .and_then(|()| file.sync_all())
            .map_err(|e| format!("Failed to write temp config: {e}"))?;
    }
    fs::rename(&tmp_path, path).map_err(|e| format!("Failed to commit config file: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn defaults_and_atomic_roundtrip() {
        let dir = tempdir().unwrap();
        let cfg_path = dir.path().join("nested/desktop.json");
        assert_eq!(load_config(&cfg_path).unwrap(), DesktopConfig::default());

        let custom = DesktopConfig {
            server_mode: ServerMode::Remote,
            remote_url: "https://gpu-box:8080/".to_string(),
            keep_in_tray: false,
            start_at_login: true,
        };
        save_config_atomic(&cfg_path, &custom).unwrap();
        assert_eq!(load_config(&cfg_path).unwrap(), custom);
    }

    #[test]
    fn validates_remote_urls() {
        assert_eq!(
            normalize_remote_url(" https://gpu-box:8080/ ").unwrap(),
            "https://gpu-box:8080"
        );
        assert!(normalize_remote_url("ftp://bad-host").is_err());
        assert!(normalize_remote_url("   ").is_err());
    }
}
