pub mod config;
pub mod server;

pub use config::{load_config, normalize_remote_url, save_config_atomic, DesktopConfig, ServerMode};
pub use server::{
    build_server_env, build_server_launch, generate_ephemeral_key, pick_free_local_port,
    ServerConnection, ServerLaunchPlan,
};
