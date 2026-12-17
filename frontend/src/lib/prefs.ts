import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type PrefsTheme = "dark" | "light" | "system";
export type PrefsDensity = "roomy" | "compact";
export type PrefsView = "table" | "list" | "grid" | "board";

export interface PrefsState {
  theme: PrefsTheme;
  density: PrefsDensity;
  sidebarCollapsed: boolean;
  confirmDelete: boolean;
  sidePanel: Record<string, boolean>;
  view: Record<string, PrefsView>;

  // Ephemeral UI state (not persisted)
  settingsOpen: boolean;
  settingsCategory: string;
  paletteOpen: boolean;
  mobileNavOpen: boolean;

  setTheme: (theme: PrefsTheme) => void;
  setDensity: (density: PrefsDensity) => void;
  setConfirmDelete: (confirm: boolean) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  setSidePanel: (page: string, open: boolean) => void;
  toggleSidePanel: (page: string) => void;
  setView: (page: string, view: PrefsView) => void;
  openSettings: (category?: string) => void;
  closeSettings: () => void;
  setSettingsOpen: (open: boolean) => void;
  setSettingsCategory: (category: string) => void;
  setPaletteOpen: (open: boolean) => void;
  setMobileNavOpen: (open: boolean) => void;
}

/** Apply the user's theme preference to the root document element. */
export function applyPrefsTheme(theme: PrefsTheme): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;
}

/** Read whether a page's side panel is open, defaulting to true. */
export function isSidePanelOpen(sidePanel: Record<string, boolean>, page: string): boolean {
  return sidePanel[page] ?? true;
}

/** Read a page's saved collection view, defaulting to the given fallback. */
export function getCollectionView(
  view: Record<string, PrefsView>,
  page: string,
  fallback: PrefsView = "table",
): PrefsView {
  return view[page] ?? fallback;
}

export const usePrefs = create<PrefsState>()(
  persist(
    (set) => ({
      theme: "dark",
      density: "roomy",
      sidebarCollapsed: false,
      confirmDelete: true,
      sidePanel: {},
      view: {},

      settingsOpen: false,
      settingsCategory: "general",
      paletteOpen: false,
      mobileNavOpen: false,

      setTheme: (theme) => {
        applyPrefsTheme(theme);
        set({ theme });
      },
      setDensity: (density) => {
        if (typeof document !== "undefined") {
          document.documentElement.dataset.density = density;
        }
        set({ density });
      },
      setConfirmDelete: (confirmDelete) => set({ confirmDelete }),
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setSidePanel: (page, open) =>
        set((s) => ({
          sidePanel: { ...s.sidePanel, [page]: open },
        })),
      toggleSidePanel: (page) =>
        set((s) => ({
          sidePanel: { ...s.sidePanel, [page]: !isSidePanelOpen(s.sidePanel, page) },
        })),
      setView: (page, view) =>
        set((s) => ({
          view: { ...s.view, [page]: view },
        })),
      openSettings: (category) =>
        set((s) => ({
          settingsOpen: true,
          settingsCategory: category ?? s.settingsCategory,
        })),
      closeSettings: () => set({ settingsOpen: false }),
      setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
      setSettingsCategory: (settingsCategory) => set({ settingsCategory }),
      setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
      setMobileNavOpen: (mobileNavOpen) => set({ mobileNavOpen }),
    }),
    {
      name: "siqe-prefs",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        theme: s.theme,
        density: s.density,
        sidebarCollapsed: s.sidebarCollapsed,
        confirmDelete: s.confirmDelete,
        sidePanel: s.sidePanel,
        view: s.view,
      }),
    },
  ),
);
