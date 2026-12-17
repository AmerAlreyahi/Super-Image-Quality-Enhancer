import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { SignIn } from "@/features/access/SignIn";
import { SettingsDialog } from "@/features/settings/SettingsDialog";
import { isSettingsCategoryId } from "@/features/settings/schema";
import { useJobs, useSystem } from "@/lib/api/queries";
import { BRAND } from "@/lib/brand";
import {
  isDesktop,
  windowClose,
  windowIsMaximized,
  windowMinimize,
  windowToggleMaximize,
} from "@/lib/desktop";
import { formatBytes } from "@/lib/format";
import { usePrefs } from "@/lib/prefs";
import { useAuthStatus } from "@/lib/queries/auth";
import { useApiKeys } from "@/lib/queries/settings";
import { gpuSummary } from "@/lib/system";
import { AppShell, Icon, Modal, SearchField, Sidebar, type SidebarSystemStatus, TitleBar } from "@/ui";
import { NAV_GROUPS, NAV_ITEMS, navItemByPath } from "./nav";

export function ShellLayout() {
  const { data: auth } = useAuthStatus();
  const { data: system } = useSystem();
  const { data: jobs } = useJobs();
  const { data: apiKeys } = useApiKeys();
  const navigate = useNavigate();

  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const searchStr = useRouterState({ select: (s) => s.location.searchStr });

  const sidebarCollapsed = usePrefs((s) => s.sidebarCollapsed);
  const toggleSidebar = usePrefs((s) => s.toggleSidebar);
  const settingsOpen = usePrefs((s) => s.settingsOpen);
  const openSettings = usePrefs((s) => s.openSettings);
  const closeSettings = usePrefs((s) => s.closeSettings);
  const paletteOpen = usePrefs((s) => s.paletteOpen);
  const setPaletteOpen = usePrefs((s) => s.setPaletteOpen);
  const mobileNavOpen = usePrefs((s) => s.mobileNavOpen);
  const setMobileNavOpen = usePrefs((s) => s.setMobileNavOpen);

  const [paletteQuery, setPaletteQuery] = useState("");
  const paletteInputRef = useRef<HTMLInputElement>(null);
  const desktopMode = isDesktop();
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!desktopMode) return;
    let alive = true;
    const sync = () => {
      void windowIsMaximized().then((next) => {
        if (alive) setMaximized(next);
      });
    };
    sync();
    window.addEventListener("resize", sync);
    return () => {
      alive = false;
      window.removeEventListener("resize", sync);
    };
  }, [desktopMode]);

  // Sync ?settings=<category> URL query param with the Settings modal.
  useEffect(() => {
    const params = new URLSearchParams(searchStr);
    const category = params.get("settings");
    if (isSettingsCategoryId(category)) {
      openSettings(category);
    }
  }, [openSettings, searchStr]);

  // Global keyboard shortcuts: Ctrl/Cmd+B (sidebar) and Ctrl/Cmd+K (command search).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === "b") {
        e.preventDefault();
        toggleSidebar();
      } else if (key === "k") {
        e.preventDefault();
        setPaletteOpen(!usePrefs.getState().paletteOpen);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setPaletteOpen, toggleSidebar]);

  const handleCloseSettings = () => {
    closeSettings();
    const params = new URLSearchParams(searchStr);
    if (params.has("settings")) {
      void navigate({ to: pathname as never, search: {} as never, replace: true });
    }
  };

  const activeNav = navItemByPath(pathname);
  const activeId = activeNav?.id ?? "home";

  const jobCounts = useMemo(() => {
    const list = jobs ?? [];
    const running = list.filter((j) => j.state === "running").length;
    const waiting = list.filter((j) => j.state === "queued").length;
    const training = list.filter(
      (j) => (j.state === "running" || j.state === "queued") && j.kind.includes("train"),
    ).length;
    return { running, waiting, active: running + waiting, training };
  }, [jobs]);

  const sidebarGroups = useMemo(
    () =>
      NAV_GROUPS.map((group) => ({
        label: group.label,
        items: group.items.map((item) => ({
          id: item.id,
          label: item.label,
          href: item.path,
          icon: item.icon,
          badge:
            item.badgeKey === "results" && jobCounts.active > 0
              ? jobCounts.active
              : item.badgeKey === "training" && jobCounts.training > 0
                ? jobCounts.training
                : undefined,
        })),
      })),
    [jobCounts],
  );

  const systemStatus: SidebarSystemStatus = useMemo(() => {
    const { devices, worker } = gpuSummary(system);
    const gpu = devices[0];
    const used = gpu?.memory_used_bytes ?? 0;
    const total = gpu?.memory_total_bytes ?? 0;
    const memoryPercent = total > 0 ? Math.round((used / total) * 100) : 0;
    const memoryText = total > 0 ? `${formatBytes(used)} / ${formatBytes(total)}` : "Idle";
    const label = gpu?.name ?? (worker?.online ? "CPU worker" : "Local server");
    const status = jobCounts.running > 0 ? "running" : "ready";
    const queueText = `${jobCounts.running} running · ${jobCounts.waiting} waiting`;
    const queueCompactText = jobCounts.active > 0 ? `${jobCounts.running}+${jobCounts.waiting}` : undefined;
    const activeAppsCount = Array.isArray(apiKeys) ? apiKeys.filter((k) => !k.revoked_at).length : 0;
    const appsText = `${activeAppsCount} ${activeAppsCount === 1 ? "app" : "apps"} connected`;

    return {
      label,
      status,
      memoryText,
      memoryPercent,
      queueText,
      queueCompactText,
      appsText,
      onClick: () => void navigate({ to: "/results" }),
    };
  }, [apiKeys, jobCounts, navigate, system]);

  const filteredPaletteItems = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    return NAV_ITEMS.filter((item) => !q || item.label.toLowerCase().includes(q));
  }, [paletteQuery]);

  if (auth?.mode === "keys" && !auth.signed_in) {
    return <SignIn />;
  }

  return (
    <>
      <AppShell
        titleBar={
          desktopMode ? (
            <TitleBar
              brandName={BRAND.name}
              subtitle="Desktop"
              maximized={maximized}
              onMinimize={() => void windowMinimize()}
              onToggleMaximize={() =>
                void windowToggleMaximize().then((next) => {
                  setMaximized(next);
                })
              }
              onClose={() => void windowClose()}
            />
          ) : undefined
        }
        mobileNavOpen={mobileNavOpen}
        onCloseMobileNav={() => setMobileNavOpen(false)}
        sidebar={
          <Sidebar
            brandName={BRAND.name}
            collapsed={sidebarCollapsed}
            onToggleCollapse={toggleSidebar}
            groups={sidebarGroups}
            activeId={activeId}
            renderLink={(item, linkProps) => (
              <Link to={item.href} {...linkProps} onClick={() => setMobileNavOpen(false)} />
            )}
            onSearchClick={() => setPaletteOpen(true)}
            primaryAction={{
              label: "New enhancement",
              icon: "plus",
              onClick: () => {
                setMobileNavOpen(false);
                void navigate({ to: "/enhance" });
              },
            }}
            systemStatus={systemStatus}
            onOpenSettings={() => {
              setMobileNavOpen(false);
              openSettings();
            }}
            settingsActive={settingsOpen}
          />
        }
      >
        <Outlet />
      </AppShell>

      <SettingsDialog open={settingsOpen} onClose={handleCloseSettings} />

      <Modal
        open={paletteOpen}
        onClose={() => {
          setPaletteOpen(false);
          setPaletteQuery("");
        }}
        initialFocusRef={paletteInputRef}
        aria-label="Command palette"
        className="w-[min(34rem,100%)]"
      >
        <div className="p-3 flex flex-col gap-2">
          <SearchField
            ref={paletteInputRef}
            aria-label="Go to a screen or action"
            placeholder="Go to a screen…"
            value={paletteQuery}
            onChange={(e) => setPaletteQuery(e.target.value)}
          />
          <div className="max-h-72 overflow-y-auto flex flex-col gap-0.5">
            {filteredPaletteItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setPaletteOpen(false);
                  setPaletteQuery("");
                  void navigate({ to: item.path });
                }}
                className="flex items-center gap-2.5 w-full px-2.5 py-2 border-0 rounded-[var(--radius-nav)] bg-transparent text-fg text-left text-sm cursor-pointer hover:bg-hover"
              >
                <Icon name={item.icon} size={15} className={item.ai ? "text-gold" : "text-fg-2"} />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      </Modal>
    </>
  );
}
