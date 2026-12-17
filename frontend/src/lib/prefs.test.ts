import { beforeEach, describe, expect, it } from "vitest";
import { applyPrefsTheme, getCollectionView, isSidePanelOpen, usePrefs } from "./prefs";

describe("prefs store", () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    delete document.documentElement.dataset.density;
    usePrefs.setState({
      theme: "dark",
      density: "roomy",
      sidebarCollapsed: false,
      sidePanel: {},
      view: {},
      settingsOpen: false,
      settingsCategory: "general",
      paletteOpen: false,
      mobileNavOpen: false,
    });
  });

  it("defaults sidePanel to true and toggles per page", () => {
    expect(isSidePanelOpen(usePrefs.getState().sidePanel, "results")).toBe(true);
    usePrefs.getState().toggleSidePanel("results");
    expect(isSidePanelOpen(usePrefs.getState().sidePanel, "results")).toBe(false);
    expect(isSidePanelOpen(usePrefs.getState().sidePanel, "home")).toBe(true);
    usePrefs.getState().setSidePanel("results", true);
    expect(isSidePanelOpen(usePrefs.getState().sidePanel, "results")).toBe(true);
  });

  it("persists theme, density, sidebarCollapsed, sidePanel, and view to siqe-prefs without ephemeral flags", () => {
    usePrefs.getState().setTheme("light");
    usePrefs.getState().setDensity("compact");
    usePrefs.getState().toggleSidebar();
    usePrefs.getState().setSidePanel("enhance", false);
    usePrefs.getState().setView("results", "board");
    usePrefs.getState().openSettings("apps");
    usePrefs.getState().setPaletteOpen(true);
    usePrefs.getState().setMobileNavOpen(true);

    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.dataset.density).toBe("compact");
    expect(getCollectionView(usePrefs.getState().view, "results")).toBe("board");
    expect(getCollectionView(usePrefs.getState().view, "models", "grid")).toBe("grid");

    const raw = localStorage.getItem("siqe-prefs");
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw ?? "{}") as { state: Record<string, unknown> };
    expect(parsed.state).toEqual({
      theme: "light",
      density: "compact",
      sidebarCollapsed: true,
      confirmDelete: true,
      sidePanel: { enhance: false },
      view: { results: "board" },
    });
    expect(parsed.state.settingsOpen).toBeUndefined();
    expect(parsed.state.paletteOpen).toBeUndefined();
    expect(parsed.state.mobileNavOpen).toBeUndefined();
  });

  it("applyPrefsTheme clears data-theme when set to system", () => {
    applyPrefsTheme("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    applyPrefsTheme("system");
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it("updates settings state and closes cleanly", () => {
    usePrefs.getState().openSettings("gpu");
    expect(usePrefs.getState().settingsOpen).toBe(true);
    expect(usePrefs.getState().settingsCategory).toBe("gpu");
    usePrefs.getState().closeSettings();
    expect(usePrefs.getState().settingsOpen).toBe(false);
    expect(usePrefs.getState().settingsCategory).toBe("gpu");
  });
});
