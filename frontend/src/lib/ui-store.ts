import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type Theme = "system" | "dark" | "light" | "aurora" | "nord" | "rose";
export type GlassMode = "liquid" | "frosted" | "solid";
export type FontStyle = "modern" | "geometric" | "technical";
export type RadiusStyle = "soft" | "pill";

export interface AppearancePrefs {
  theme: Theme;
  glass: GlassMode;
  fontStyle: FontStyle;
  radius: RadiusStyle;
}

interface UiState extends AppearancePrefs {
  sidebarCollapsed: boolean;
  defaultSnap: boolean;
  defaultMinimap: boolean;
  paletteOpen: boolean;
  updatesOpen: boolean;
  settingsOpen: boolean;
  setTheme: (theme: Theme) => void;
  setGlass: (glass: GlassMode) => void;
  setFontStyle: (fontStyle: FontStyle) => void;
  setRadius: (radius: RadiusStyle) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  setDefaultSnap: (snap: boolean) => void;
  setDefaultMinimap: (minimap: boolean) => void;
  setPaletteOpen: (open: boolean) => void;
  setUpdatesOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
}

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;
}

export function applyAppearance({ theme, glass, fontStyle, radius }: AppearancePrefs): void {
  const root = document.documentElement;
  applyTheme(theme);
  root.dataset.glass = glass;
  root.dataset.font = fontStyle;
  root.dataset.radius = radius;
}

/** Per-browser UI and appearance preferences persisted locally. */
export const useUi = create<UiState>()(
  persist(
    (set, get) => ({
      theme: "system",
      glass: "liquid",
      fontStyle: "modern",
      radius: "soft",
      sidebarCollapsed: true,
      defaultSnap: true,
      defaultMinimap: false,
      paletteOpen: false,
      updatesOpen: false,
      settingsOpen: false,
      setTheme: (theme) => {
        applyTheme(theme);
        set({ theme });
      },
      setGlass: (glass) => {
        applyAppearance({ ...get(), glass });
        set({ glass });
      },
      setFontStyle: (fontStyle) => {
        applyAppearance({ ...get(), fontStyle });
        set({ fontStyle });
      },
      setRadius: (radius) => {
        applyAppearance({ ...get(), radius });
        set({ radius });
      },
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setDefaultSnap: (defaultSnap) => set({ defaultSnap }),
      setDefaultMinimap: (defaultMinimap) => set({ defaultMinimap }),
      setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
      setUpdatesOpen: (updatesOpen) => set({ updatesOpen }),
      setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
    }),
    {
      name: "siqe-ui",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        theme: s.theme,
        glass: s.glass,
        fontStyle: s.fontStyle,
        radius: s.radius,
        sidebarCollapsed: s.sidebarCollapsed,
        defaultSnap: s.defaultSnap,
        defaultMinimap: s.defaultMinimap,
      }),
    },
  ),
);
