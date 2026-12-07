import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type Theme = "system" | "light" | "dark";

interface UiState {
  theme: Theme;
  sidebarCollapsed: boolean;
  paletteOpen: boolean;
  updatesOpen: boolean;
  settingsOpen: boolean;
  setTheme: (theme: Theme) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  setPaletteOpen: (open: boolean) => void;
  setUpdatesOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
}

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;
}

/** Per-browser preferences. Only the theme is persisted. */
export const useUi = create<UiState>()(
  persist(
    (set) => ({
      theme: "system",
      sidebarCollapsed: true,
      paletteOpen: false,
      updatesOpen: false,
      settingsOpen: false,
      setTheme: (theme) => {
        applyTheme(theme);
        set({ theme });
      },
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
      setUpdatesOpen: (updatesOpen) => set({ updatesOpen }),
      setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
    }),
    {
      name: "siqe-ui",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ theme: s.theme, sidebarCollapsed: s.sidebarCollapsed }),
    },
  ),
);
