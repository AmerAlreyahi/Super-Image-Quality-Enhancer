mod keyring_store;
mod tray;

use siqe_desktop_core::{
    build_server_env, build_server_launch, generate_ephemeral_key, load_config,
    normalize_remote_url, pick_free_local_port, save_config_atomic, DesktopConfig,
    ServerConnection, ServerMode,
};
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager, RunEvent, State, Window, WindowEvent};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_notification::NotificationExt;

struct DesktopState {
    config_path: PathBuf,
    config: Mutex<DesktopConfig>,
    server_child: Arc<Mutex<Option<Child>>>,
    server_port: Mutex<Option<u16>>,
    server_api_key: Mutex<Option<String>>,
}

fn config_file_path(app: &AppHandle) -> PathBuf {
    app.path()
        .app_config_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("desktop.json")
}

fn server_data_dir(app: &AppHandle) -> PathBuf {
    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("data")
}

fn maybe_start_builtin_server(app: &AppHandle, cfg: &DesktopConfig, state: &DesktopState) {
    if cfg.server_mode != ServerMode::Builtin {
        return;
    }
    let mut guard = match state.server_child.lock() {
        Ok(g) => g,
        Err(_) => return,
    };
    if guard.is_some() {
        return;
    }
    let Ok(port) = pick_free_local_port() else {
        return;
    };
    let Ok(api_key) = generate_ephemeral_key() else {
        return;
    };

    let resource_dir = app.path().resource_dir().ok();
    let backend_dir = resource_dir
        .as_ref()
        .map(|d| d.join("backend"))
        .filter(|d| d.exists());
    let plan = build_server_launch(None, backend_dir.as_deref(), port, api_key);
    let data_dir = server_data_dir(app);
    let envs = build_server_env(&data_dir, None);

    let mut cmd = Command::new(&plan.program);
    cmd.args(&plan.args);
    for (k, v) in envs {
        cmd.env(k, v);
    }
    if let Ok(child) = cmd.spawn() {
        *guard = Some(child);
        if let Ok(mut p) = state.server_port.lock() {
            *p = Some(port);
        }
        if let Ok(mut k) = state.server_api_key.lock() {
            *k = None;
        }
    }
}

fn current_connection(state: &DesktopState) -> ServerConnection {
    let cfg = state
        .config
        .lock()
        .map(|c| c.clone())
        .unwrap_or_default();
    if cfg.server_mode == ServerMode::Remote {
        let url = normalize_remote_url(&cfg.remote_url).unwrap_or(cfg.remote_url);
        let api_key = keyring_store::get_api_key().ok().flatten();
        return ServerConnection {
            mode: "remote".to_string(),
            url,
            api_key,
            running: true,
        };
    }
    let running = state
        .server_child
        .lock()
        .map(|g| g.is_some())
        .unwrap_or(false);
    let port = state.server_port.lock().ok().and_then(|g| *g).unwrap_or(8080);
    let api_key = state
        .server_api_key
        .lock()
        .ok()
        .and_then(|g| g.clone());
    ServerConnection {
        mode: "builtin".to_string(),
        url: format!("http://127.0.0.1:{port}"),
        api_key,
        running,
    }
}

fn stop_builtin_server(child_slot: &Arc<Mutex<Option<Child>>>) {
    if let Ok(mut guard) = child_slot.lock() {
        if let Some(mut child) = guard.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

#[tauri::command]
fn window_minimize(window: Window) -> Result<(), String> {
    window.minimize().map_err(|e| e.to_string())
}

#[tauri::command]
fn window_toggle_maximize(window: Window) -> Result<bool, String> {
    let maximized = window.is_maximized().map_err(|e| e.to_string())?;
    if maximized {
        window.unmaximize().map_err(|e| e.to_string())?;
        Ok(false)
    } else {
        window.maximize().map_err(|e| e.to_string())?;
        Ok(true)
    }
}

#[tauri::command]
fn window_close(window: Window, state: State<'_, DesktopState>) -> Result<(), String> {
    let keep_in_tray = state
        .config
        .lock()
        .map(|cfg| cfg.keep_in_tray)
        .unwrap_or(true);
    if keep_in_tray {
        window.hide().map_err(|e| e.to_string())
    } else {
        window.close().map_err(|e| e.to_string())
    }
}

#[tauri::command]
fn window_is_maximized(window: Window) -> Result<bool, String> {
    window.is_maximized().map_err(|e| e.to_string())
}

#[tauri::command]
fn get_desktop_config(state: State<'_, DesktopState>) -> Result<DesktopConfig, String> {
    state
        .config
        .lock()
        .map(|c| c.clone())
        .map_err(|_| "Desktop config lock poisoned".to_string())
}

#[tauri::command]
fn save_desktop_config(
    app: AppHandle,
    state: State<'_, DesktopState>,
    config: DesktopConfig,
) -> Result<DesktopConfig, String> {
    save_config_atomic(&state.config_path, &config)?;
    let autolaunch = app.autolaunch();
    if config.start_at_login {
        let _ = autolaunch.enable();
    } else {
        let _ = autolaunch.disable();
    }
    if let Ok(mut guard) = state.config.lock() {
        *guard = config.clone();
    }
    Ok(config)
}

#[tauri::command]
fn store_server_api_key(key: String) -> Result<(), String> {
    keyring_store::store_api_key(&key)
}

#[tauri::command]
fn get_server_api_key() -> Result<Option<String>, String> {
    keyring_store::get_api_key()
}

#[tauri::command]
fn clear_server_api_key() -> Result<(), String> {
    keyring_store::clear_api_key()
}

#[tauri::command]
fn pick_folder(app: AppHandle, title: Option<String>) -> Result<Option<String>, String> {
    let mut dialog = app.dialog().file();
    if let Some(t) = title {
        dialog = dialog.set_title(t);
    }
    Ok(dialog
        .blocking_pick_folder()
        .map(|p| p.to_string()))
}

#[tauri::command]
fn get_server_connection(state: State<'_, DesktopState>) -> Result<ServerConnection, String> {
    Ok(current_connection(&state))
}

#[tauri::command]
fn restart_server(app: AppHandle, state: State<'_, DesktopState>) -> Result<ServerConnection, String> {
    stop_builtin_server(&state.server_child);
    if let Ok(mut p) = state.server_port.lock() {
        *p = None;
    }
    let cfg = load_config(&state.config_path).unwrap_or_default();
    if let Ok(mut guard) = state.config.lock() {
        *guard = cfg.clone();
    }
    maybe_start_builtin_server(&app, &cfg, &state);
    Ok(current_connection(&state))
}

#[tauri::command]
fn update_tray_status(app: AppHandle, running_jobs: usize) -> Result<(), String> {
    if let Some(tray) = app.tray_by_id("siqe-tray") {
        let tip = if running_jobs == 0 {
            "SIQE Studio — Ready".to_string()
        } else if running_jobs == 1 {
            "SIQE Studio — 1 job running".to_string()
        } else {
            format!("SIQE Studio — {running_jobs} jobs running")
        };
        let _ = tray.set_tooltip(Some(&tip));
    }
    Ok(())
}

#[tauri::command]
fn notify_job_finished(app: AppHandle, title: String, body: String) -> Result<(), String> {
    let _ = app.notification().builder().title(title).body(body).show();
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let server_child: Arc<Mutex<Option<Child>>> = Arc::new(Mutex::new(None));
    let exit_child = Arc::clone(&server_child);

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            tray::show_main_window(app);
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .setup(move |app| {
            let handle = app.handle();
            let path = config_file_path(handle);
            let cfg = load_config(&path).unwrap_or_default();
            let state = DesktopState {
                config_path: path,
                config: Mutex::new(cfg.clone()),
                server_child: Arc::clone(&server_child),
                server_port: Mutex::new(None),
                server_api_key: Mutex::new(None),
            };
            maybe_start_builtin_server(handle, &cfg, &state);
            app.manage(state);
            tray::setup_tray(handle)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let keep = window
                    .app_handle()
                    .state::<DesktopState>()
                    .config
                    .lock()
                    .map(|c| c.keep_in_tray)
                    .unwrap_or(true);
                if keep {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            window_minimize,
            window_toggle_maximize,
            window_close,
            window_is_maximized,
            get_desktop_config,
            save_desktop_config,
            store_server_api_key,
            get_server_api_key,
            clear_server_api_key,
            pick_folder,
            get_server_connection,
            restart_server,
            update_tray_status,
            notify_job_finished,
        ])
        .build(tauri::generate_context!())
        .expect("error while building SIQE Studio desktop app");

    app.run(move |_app, event| {
        if matches!(event, RunEvent::Exit) {
            stop_builtin_server(&exit_child);
        }
    });
}
