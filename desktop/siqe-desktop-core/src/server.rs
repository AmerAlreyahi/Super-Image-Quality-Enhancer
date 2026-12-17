use serde::{Deserialize, Serialize};
use std::net::TcpListener;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ServerConnection {
    pub mode: String,
    pub url: String,
    pub api_key: Option<String>,
    pub running: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ServerLaunchPlan {
    pub program: String,
    pub args: Vec<String>,
    pub host: String,
    pub port: u16,
    pub api_key: String,
}

impl ServerLaunchPlan {
    pub fn base_url(&self) -> String {
        format!("http://{}:{}", self.host, self.port)
    }
}

/// Bind an ephemeral localhost port and return it so the built-in server avoids port clashes.
pub fn pick_free_local_port() -> Result<u16, String> {
    let listener =
        TcpListener::bind("127.0.0.1:0").map_err(|e| format!("Failed to bind local port: {e}"))?;
    let addr = listener
        .local_addr()
        .map_err(|e| format!("Failed to inspect local port: {e}"))?;
    Ok(addr.port())
}

/// Generate a 32-byte random API key prefixed with `siqe_` for built-in server sessions.
pub fn generate_ephemeral_key() -> Result<String, String> {
    let mut bytes = [0u8; 24];
    getrandom::getrandom(&mut bytes).map_err(|e| format!("RNG error generating session key: {e}"))?;
    let mut hex = String::with_capacity(bytes.len() * 2 + 5);
    hex.push_str("siqe_");
    for b in bytes {
        hex.push_str(&format!("{b:02x}"));
    }
    Ok(hex)
}

/// Build the command plan for running `siqe serve` via a bundled `uv` sidecar or local `siqe` CLI.
pub fn build_server_launch(
    uv_sidecar: Option<&Path>,
    backend_dir: Option<&Path>,
    port: u16,
    api_key: String,
) -> ServerLaunchPlan {
    let host = "127.0.0.1".to_string();
    let port_str = port.to_string();

    if let (Some(uv), Some(dir)) = (uv_sidecar, backend_dir) {
        return ServerLaunchPlan {
            program: uv.to_string_lossy().into_owned(),
            args: vec![
                "run".to_string(),
                "--directory".to_string(),
                dir.to_string_lossy().into_owned(),
                "siqe".to_string(),
                "serve".to_string(),
                "--host".to_string(),
                host.clone(),
                "--port".to_string(),
                port_str,
            ],
            host,
            port,
            api_key,
        };
    }

    let mut args = vec![
        "serve".to_string(),
        "--host".to_string(),
        host.clone(),
        "--port".to_string(),
        port_str,
    ];
    let program = if let Some(dir) = backend_dir {
        let candidate: PathBuf = dir.join(".venv").join("bin").join("siqe");
        if candidate.exists() {
            candidate.to_string_lossy().into_owned()
        } else {
            args.splice(
                0..0,
                ["run".into(), "--directory".into(), dir.to_string_lossy().into_owned(), "siqe".into()],
            );
            "uv".to_string()
        }
    } else {
        "siqe".to_string()
    };

    ServerLaunchPlan {
        program,
        args,
        host,
        port,
        api_key,
    }
}

/// Environment variables passed to the spawned built-in SIQE server process.
pub fn build_server_env(data_dir: &Path, api_key: Option<&str>) -> Vec<(String, String)> {
    let mut env = vec![
        ("SIQE_DATA_DIR".to_string(), data_dir.to_string_lossy().into_owned()),
        ("SIQE_BIND".to_string(), "127.0.0.1".to_string()),
    ];
    match api_key {
        Some(key) if !key.trim().is_empty() => {
            env.push(("SIQE_API_AUTH".to_string(), "keys".to_string()));
            env.push(("SIQE_BOOTSTRAP_KEY".to_string(), key.trim().to_string()));
        }
        _ => {
            env.push(("SIQE_API_AUTH".to_string(), "off".to_string()));
        }
    }
    env
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_port_and_generates_unique_keys() {
        let port = pick_free_local_port().unwrap();
        assert!(port > 0);
        let k1 = generate_ephemeral_key().unwrap();
        let k2 = generate_ephemeral_key().unwrap();
        assert!(k1.starts_with("siqe_"));
        assert_eq!(k1.len(), 53);
        assert_ne!(k1, k2);
    }

    #[test]
    fn builds_uv_sidecar_plan() {
        let plan = build_server_launch(
            Some(Path::new("/app/uv")),
            Some(Path::new("/app/backend")),
            41234,
            "siqe_test".to_string(),
        );
        assert_eq!(plan.program, "/app/uv");
        assert_eq!(plan.base_url(), "http://127.0.0.1:41234");
        assert!(plan.args.contains(&"41234".to_string()));
    }

    #[test]
    fn builds_builtin_server_env_with_valid_auth_modes() {
        let off_env = build_server_env(Path::new("/tmp/siqe-data"), None);
        assert!(off_env.contains(&("SIQE_DATA_DIR".to_string(), "/tmp/siqe-data".to_string())));
        assert!(off_env.contains(&("SIQE_BIND".to_string(), "127.0.0.1".to_string())));
        assert!(off_env.contains(&("SIQE_API_AUTH".to_string(), "off".to_string())));

        let key_env = build_server_env(Path::new("/tmp/siqe-data"), Some("siqe_abc"));
        assert!(key_env.contains(&("SIQE_API_AUTH".to_string(), "keys".to_string())));
        assert!(key_env.contains(&("SIQE_BOOTSTRAP_KEY".to_string(), "siqe_abc".to_string())));
    }
}
