import { afterEach, describe, expect, it, vi } from "vitest";
import { getApiBaseUrl, getApiHeaders, resolveApiUrl, setApiConnection } from "./api/client";
import {
  getDesktopConfig,
  getServerConnection,
  isDesktop,
  notifyJobFinished,
  pickFolder,
  restartServer,
  saveDesktopConfig,
  updateTrayStatus,
  windowClose,
  windowMinimize,
  windowToggleMaximize,
} from "./desktop";

afterEach(() => {
  setApiConnection("", null);
  delete (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
});

describe("desktop bridge", () => {
  it("reports false and safely no-ops in browser mode", async () => {
    expect(isDesktop()).toBe(false);
    await expect(windowMinimize()).resolves.toBeUndefined();
    await expect(windowToggleMaximize()).resolves.toBe(false);
    await expect(windowClose()).resolves.toBeUndefined();
    await expect(pickFolder()).resolves.toBeNull();
    await expect(getDesktopConfig()).resolves.toBeNull();
    await expect(getServerConnection()).resolves.toBeNull();
    await expect(restartServer()).resolves.toBeNull();
    await expect(updateTrayStatus(2)).resolves.toBeUndefined();
    await expect(notifyJobFinished("Done", "Body")).resolves.toBeUndefined();
  });

  it("invokes Tauri IPC commands when __TAURI_INTERNALS__ is present", async () => {
    const invoke = vi.fn(async (cmd: string) => {
      if (cmd === "window_toggle_maximize") return true;
      if (cmd === "pick_folder") return "/photos/scans";
      if (cmd === "save_desktop_config") {
        return {
          server_mode: "builtin",
          remote_url: "http://127.0.0.1:8080",
          keep_in_tray: true,
          start_at_login: false,
        };
      }
      if (cmd === "get_server_connection" || cmd === "restart_server") {
        return {
          mode: "builtin",
          url: "http://127.0.0.1:41234",
          api_key: null,
          running: true,
        };
      }
      return undefined;
    });
    (window as unknown as { __TAURI_INTERNALS__: { invoke: typeof invoke } }).__TAURI_INTERNALS__ = {
      invoke,
    };

    expect(isDesktop()).toBe(true);
    await windowMinimize();
    expect(await windowToggleMaximize()).toBe(true);
    expect(await pickFolder("Choose output")).toBe("/photos/scans");
    expect((await getServerConnection())?.url).toBe("http://127.0.0.1:41234");
    expect((await restartServer())?.running).toBe(true);
    await updateTrayStatus(3);
    await notifyJobFinished("Enhance done", "Saved photo.png");
    await saveDesktopConfig({
      server_mode: "builtin",
      remote_url: "http://127.0.0.1:8080",
      keep_in_tray: true,
      start_at_login: false,
    });

    expect(invoke).toHaveBeenCalledWith("window_minimize", undefined);
    expect(invoke).toHaveBeenCalledWith("window_toggle_maximize", undefined);
    expect(invoke).toHaveBeenCalledWith("pick_folder", { title: "Choose output" });
    expect(invoke).toHaveBeenCalledWith("update_tray_status", { runningJobs: 3 });
    expect(invoke).toHaveBeenCalledWith("notify_job_finished", {
      title: "Enhance done",
      body: "Saved photo.png",
    });
  });

  it("configures API base URL and Authorization headers for desktop sessions", () => {
    expect(getApiBaseUrl()).toBe("");
    expect(getApiHeaders()).toEqual({});
    expect(resolveApiUrl("/api/health")).toBe("/api/health");

    setApiConnection("http://127.0.0.1:41234/", " siqe_secret_key ");
    expect(getApiBaseUrl()).toBe("http://127.0.0.1:41234");
    expect(getApiHeaders()).toEqual({ Authorization: "Bearer siqe_secret_key" });
    expect(resolveApiUrl("/api/events/stream")).toBe("http://127.0.0.1:41234/api/events/stream");
  });
});
