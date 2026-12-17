import { useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { clsx } from "clsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { SignIn } from "@/features/access/SignIn";
import { SettingsDialog } from "@/features/settings/SettingsDialog";
import { isSettingsCategoryId } from "@/features/settings/schema";
import { setApiConnection } from "@/lib/api/client";
import { useJobs, useStartSelfTest, useSystem } from "@/lib/api/queries";
import { BRAND } from "@/lib/brand";
import {
  getServerConnection,
  isDesktop,
  notifyJobFinished,
  updateTrayStatus,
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
import { pushToast, useToastStore } from "@/lib/toast";
import {
  AppShell,
  Icon,
  type IconName,
  Modal,
  SearchField,
  Sidebar,
  type SidebarSystemStatus,
  TitleBar,
  Toast,
} from "@/ui";
import { NAV_GROUPS, NAV_ITEMS, navItemByPath } from "./nav";

export function ShellLayout() {
  const { data: auth } = useAuthStatus();
  const { data: system } = useSystem();
  const { data: jobs } = useJobs();
  const { data: apiKeys } = useApiKeys();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const searchStr = useRouterState({ select: (s) => s.location.searchStr });

  const sidebarCollapsed = usePrefs((s) => s.sidebarCollapsed);
  const toggleSidebar = usePrefs((s) => s.toggleSidebar);
  const theme = usePrefs((s) => s.theme);
  const setTheme = usePrefs((s) => s.setTheme);
  const settingsOpen = usePrefs((s) => s.settingsOpen);
  const openSettings = usePrefs((s) => s.openSettings);
  const closeSettings = usePrefs((s) => s.closeSettings);
  const paletteOpen = usePrefs((s) => s.paletteOpen);
  const setPaletteOpen = usePrefs((s) => s.setPaletteOpen);
  const mobileNavOpen = usePrefs((s) => s.mobileNavOpen);
  const setMobileNavOpen = usePrefs((s) => s.setMobileNavOpen);
  const toasts = useToastStore((s) => s.toasts);
  const dismissToast = useToastStore((s) => s.dismissToast);
  const startSelfTest = useStartSelfTest();

  const [paletteQuery, setPaletteQuery] = useState("");
  const [paletteIndex, setPaletteIndex] = useState(0);
  const paletteInputRef = useRef<HTMLInputElement>(null);
  const trackedActiveJobsRef = useRef<Set<string>>(new Set());
  const desktopMode = isDesktop();
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!desktopMode) return;
    let alive = true;
    void getServerConnection().then((conn) => {
      if (!alive || !conn) return;
      setApiConnection(conn.url, conn.api_key);
      void queryClient.invalidateQueries();
    });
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
  }, [desktopMode, queryClient]);

  // Sync ?settings=<category> URL query param with the Settings modal.
  useEffect(() => {
    const params = new URLSearchParams(searchStr);
    const category = params.get("settings");
    if (isSettingsCategoryId(category)) {
      openSettings(category);
    }
  }, [openSettings, searchStr]);

  // Global keyboard shortcuts: Ctrl/Cmd+B (sidebar), Ctrl/Cmd+K (command palette), Ctrl/Cmd+, (settings).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === "b") {
        e.preventDefault();
        toggleSidebar();
      } else if (key === "k") {
        e.preventDefault();
        setPaletteIndex(0);
        setPaletteOpen(!usePrefs.getState().paletteOpen);
      } else if (key === ",") {
        e.preventDefault();
        openSettings();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openSettings, setPaletteOpen, toggleSidebar]);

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

  useEffect(() => {
    if (!desktopMode) return;
    void updateTrayStatus(jobCounts.running);
    const current = jobs ?? [];
    for (const job of current) {
      if (job.state === "running" || job.state === "queued") {
        trackedActiveJobsRef.current.add(job.id);
      } else if (
        trackedActiveJobsRef.current.has(job.id) &&
        (job.state === "succeeded" || job.state === "failed")
      ) {
        trackedActiveJobsRef.current.delete(job.id);
        if (typeof document !== "undefined" && document.hidden) {
          void notifyJobFinished(
            job.state === "succeeded" ? "Job finished" : "Job failed",
            job.title || job.kind,
          );
        }
      }
    }
  }, [desktopMode, jobCounts.running, jobs]);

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
    interface PaletteEntry {
      id: string;
      label: string;
      hint?: string;
      icon: IconName;
      ai?: boolean;
      run: () => void;
    }
    const navEntries: PaletteEntry[] = NAV_ITEMS.map((item) => ({
      id: `nav-${item.id}`,
      label: item.label,
      icon: item.icon,
      ai: item.ai,
      run: () => void navigate({ to: item.path }),
    }));
    const actionEntries: PaletteEntry[] = [
      {
        id: "act-enhance",
        label: "New enhancement",
        icon: "plus",
        ai: true,
        run: () => void navigate({ to: "/enhance" }),
      },
      {
        id: "act-settings",
        label: "Open Settings",
        hint: "Ctrl+,",
        icon: "general",
        run: () => openSettings(),
      },
      {
        id: "act-theme",
        label: theme === "light" ? "Switch to Dark theme" : "Switch to Light theme",
        icon: "sparkles",
        run: () => {
          const next = theme === "light" ? "dark" : "light";
          setTheme(next);
          pushToast({ title: `Switched to ${next} theme`, tone: "good" });
        },
      },
      {
        id: "act-sidebar",
        label: sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar",
        hint: "Ctrl+B",
        icon: "home",
        run: () => toggleSidebar(),
      },
      {
        id: "act-selftest",
        label: "Run system self-test",
        icon: "gpu",
        run: () => {
          startSelfTest.mutate(undefined, {
            onSuccess: () => pushToast({ title: "Self-test queued", tone: "good" }),
          });
        },
      },
    ];
    const all = [...navEntries, ...actionEntries];
    const q = paletteQuery.trim().toLowerCase();
    return all.filter((item) => !q || item.label.toLowerCase().includes(q));
  }, [navigate, openSettings, paletteQuery, setTheme, sidebarCollapsed, startSelfTest, theme, toggleSidebar]);

  const clampedPaletteIndex =
    filteredPaletteItems.length > 0 ? Math.min(paletteIndex, filteredPaletteItems.length - 1) : 0;

  const runPaletteItem = (index: number) => {
    const entry = filteredPaletteItems[index];
    if (!entry) return;
    setPaletteOpen(false);
    setPaletteQuery("");
    setPaletteIndex(0);
    entry.run();
  };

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
          setPaletteIndex(0);
        }}
        initialFocusRef={paletteInputRef}
        aria-label="Command palette"
        className="w-[min(34rem,100%)]"
      >
        <div className="p-3 flex flex-col gap-2">
          <SearchField
            ref={paletteInputRef}
            aria-label="Go to a screen or action"
            placeholder="Go to a screen or run an action…"
            value={paletteQuery}
            onChange={(e) => {
              setPaletteQuery(e.target.value);
              setPaletteIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setPaletteIndex((i) =>
                  filteredPaletteItems.length > 0 ? (i + 1) % filteredPaletteItems.length : 0,
                );
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setPaletteIndex((i) =>
                  filteredPaletteItems.length > 0
                    ? (i - 1 + filteredPaletteItems.length) % filteredPaletteItems.length
                    : 0,
                );
              } else if (e.key === "Enter") {
                e.preventDefault();
                runPaletteItem(clampedPaletteIndex);
              }
            }}
          />
          <div className="max-h-72 overflow-y-auto flex flex-col gap-0.5">
            {filteredPaletteItems.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setPaletteIndex(idx)}
                onClick={() => runPaletteItem(idx)}
                className={clsx(
                  "flex items-center justify-between gap-2.5 w-full px-2.5 py-2 border-0 rounded-[var(--radius-nav)] text-fg text-left text-sm cursor-pointer",
                  idx === clampedPaletteIndex
                    ? "bg-raised shadow-[inset_0_0_0_1px_var(--line-2)]"
                    : "bg-transparent hover:bg-hover",
                )}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon name={item.icon} size={15} className={item.ai ? "text-gold" : "text-fg-2"} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.hint ? <span className="text-xs text-fg-3 font-mono">{item.hint}</span> : null}
              </button>
            ))}
          </div>
        </div>
      </Modal>

      <Toast toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
