import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getDesktopConfig,
  isDesktop,
  pickFolder,
  saveDesktopConfig,
  windowClose,
  windowMinimize,
  windowToggleMaximize,
} from "./desktop";

afterEach(() => {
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
      return undefined;
    });
    (window as unknown as { __TAURI_INTERNALS__: { invoke: typeof invoke } }).__TAURI_INTERNALS__ = {
      invoke,
    };

    expect(isDesktop()).toBe(true);
    await windowMinimize();
    expect(await windowToggleMaximize()).toBe(true);
    expect(await pickFolder("Choose output")).toBe("/photos/scans");
    await saveDesktopConfig({
      server_mode: "builtin",
      remote_url: "http://127.0.0.1:8080",
      keep_in_tray: true,
      start_at_login: false,
    });

    expect(invoke).toHaveBeenCalledWith("window_minimize", undefined);
    expect(invoke).toHaveBeenCalledWith("window_toggle_maximize", undefined);
    expect(invoke).toHaveBeenCalledWith("pick_folder", { title: "Choose output" });
  });
});
