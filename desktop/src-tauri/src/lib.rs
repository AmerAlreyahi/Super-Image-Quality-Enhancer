mod keyring_store;
mod tray;

use siqe_desktop_core::{
    build_server_launch, generate_ephemeral_key, load_config, pick_free_local_port,
    save_config_atomic, DesktopConfig, ServerMode,
};
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager, RunEvent, State, Window, WindowEvent};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_dialog::DialogExt;

struct DesktopState {
    config_path: PathBuf,
    config: Mutex<DesktopConfig>,
    server_child: Arc<Mutex<Option<Child>>>,
}

fn config_file_path(app: &AppHandle) -> PathBuf {
    app.path()
        .app_config_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("desktop.json")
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

    if let Ok(child) = Command::new(&plan.program).args(&plan.args).spawn() {
        *guard = Some(child);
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
        ])
        .build(tauri::generate_context!())
        .expect("error while building SIQE Studio desktop app");

    app.run(move |_app, event| {
        if matches!(event, RunEvent::Exit) {
            stop_builtin_server(&exit_child);
        }
    });
}
