export type DesktopServerMode = "builtin" | "remote";

export interface DesktopConfig {
  server_mode: DesktopServerMode;
  remote_url: string;
  keep_in_tray: boolean;
  start_at_login: boolean;
}

interface TauriInternals {
  invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

function tauriInternals(): TauriInternals | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
}

/** True when running inside the Tauri 2 desktop webview. */
export function isDesktop(): boolean {
  return Boolean(tauriInternals()?.invoke);
}

export async function invokeTauri<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const invoke = tauriInternals()?.invoke;
  if (!invoke) {
    throw new Error(`Tauri IPC is unavailable outside desktop mode (${cmd})`);
  }
  return invoke<T>(cmd, args);
}

export async function windowMinimize(): Promise<void> {
  if (!isDesktop()) return;
  await invokeTauri<void>("window_minimize");
}

export async function windowToggleMaximize(): Promise<boolean> {
  if (!isDesktop()) return false;
  return invokeTauri<boolean>("window_toggle_maximize");
}

export async function windowClose(): Promise<void> {
  if (!isDesktop()) return;
  await invokeTauri<void>("window_close");
}

export async function windowIsMaximized(): Promise<boolean> {
  if (!isDesktop()) return false;
  return invokeTauri<boolean>("window_is_maximized");
}

export async function pickFolder(title?: string): Promise<string | null> {
  if (!isDesktop()) return null;
  return invokeTauri<string | null>("pick_folder", title ? { title } : undefined);
}

export async function getDesktopConfig(): Promise<DesktopConfig | null> {
  if (!isDesktop()) return null;
  return invokeTauri<DesktopConfig>("get_desktop_config");
}

export async function saveDesktopConfig(config: DesktopConfig): Promise<DesktopConfig | null> {
  if (!isDesktop()) return null;
  return invokeTauri<DesktopConfig>("save_desktop_config", { config });
}

export async function storeServerApiKey(key: string): Promise<void> {
  if (!isDesktop()) return;
  await invokeTauri<void>("store_server_api_key", { key });
}

export async function getServerApiKey(): Promise<string | null> {
  if (!isDesktop()) return null;
  return invokeTauri<string | null>("get_server_api_key");
}

export async function clearServerApiKey(): Promise<void> {
  if (!isDesktop()) return;
  await invokeTauri<void>("clear_server_api_key");
}

export interface ServerConnection {
  mode: DesktopServerMode;
  url: string;
  api_key: string | null;
  running: boolean;
}

export async function getServerConnection(): Promise<ServerConnection | null> {
  if (!isDesktop()) return null;
  return invokeTauri<ServerConnection>("get_server_connection");
}

export async function restartServer(): Promise<ServerConnection | null> {
  if (!isDesktop()) return null;
  return invokeTauri<ServerConnection>("restart_server");
}

export async function updateTrayStatus(runningJobs: number): Promise<void> {
  if (!isDesktop()) return;
  await invokeTauri<void>("update_tray_status", { runningJobs });
}

export async function notifyJobFinished(title: string, body: string): Promise<void> {
  if (!isDesktop()) return;
  await invokeTauri<void>("notify_job_finished", { title, body });
}
