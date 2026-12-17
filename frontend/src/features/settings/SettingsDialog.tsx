import { useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { type ApiKeyCreated, setApiConnection } from "@/lib/api/client";
import { BRAND } from "@/lib/brand";
import {
  clearServerApiKey,
  type DesktopConfig,
  getDesktopConfig,
  getServerApiKey,
  isDesktop,
  pickFolder,
  restartServer,
  saveDesktopConfig,
  storeServerApiKey,
} from "@/lib/desktop";
import { formatBytes, relativeTime } from "@/lib/format";
import { type PrefsDensity, type PrefsTheme, usePrefs } from "@/lib/prefs";
import {
  useApiKeys,
  useAppSettings,
  useCreateApiKey,
  useRefreshUpdates,
  useRevokeApiKey,
  useStartSelfTest,
  useSystem,
  useUpdateApiKey,
  useUpdateAppSettings,
  useUpdates,
} from "@/lib/queries/settings";
import { apiResources, gpuSummary } from "@/lib/system";
import { pushToast } from "@/lib/toast";
import {
  BrandMark,
  Button,
  ConfirmDialog,
  Icon,
  IconButton,
  Modal,
  SearchField,
  Select,
  type SettingRowConfig,
  SettingsGroup,
  Tag,
} from "@/ui";
import { ABOUT_CAPABILITIES, ABOUT_CHIPS, ABOUT_LINKS, DEVELOPER_LINKS } from "./about";
import {
  getSettingsCategory,
  isSettingsCategoryId,
  SETTINGS_CATEGORIES,
  type SettingRow,
  type SettingsCategoryId,
  type SettingValue,
} from "./schema";

const THEME_TO_LABEL: Record<PrefsTheme, string> = {
  dark: "Dark",
  light: "Light",
  system: "System",
};

const LABEL_TO_THEME: Record<string, PrefsTheme> = {
  Dark: "dark",
  Light: "light",
  System: "system",
};

const DENSITY_TO_LABEL: Record<PrefsDensity, string> = {
  roomy: "Roomy",
  compact: "Compact",
};

const LABEL_TO_DENSITY: Record<string, PrefsDensity> = {
  Roomy: "roomy",
  Compact: "compact",
};

const RETENTION_TO_DAYS: Record<string, number> = {
  "1 day": 1,
  "7 days": 7,
  "30 days": 30,
  Forever: 365,
};

function daysToRetentionLabel(days: number): string {
  if (days <= 1) return "1 day";
  if (days <= 7) return "7 days";
  if (days <= 30) return "30 days";
  return "Forever";
}

const ROW_TO_BACKEND_KEY: Record<string, string> = {
  idle: "gpu_idle_exit_minutes",
  pool: "warm_model_pool_size",
  trt: "ort_tensorrt",
  compile: "torch_compile",
  keep: "output_retention_days",
};

function defaultRowValue(row: SettingRow): SettingValue {
  switch (row.type) {
    case "toggle":
    case "seg":
    case "slider":
    case "step":
    case "select":
    case "path":
      return row.def;
    case "info":
      return row.value;
    case "action":
      return "";
  }
}

export interface SettingsDialogProps {
  open?: boolean;
  onClose?: () => void;
}

export function SettingsDialog({ open: openProp, onClose: onCloseProp }: SettingsDialogProps) {
  const storeOpen = usePrefs((s) => s.settingsOpen);
  const storeCategory = usePrefs((s) => s.settingsCategory);
  const closeSettings = usePrefs((s) => s.closeSettings);
  const setSettingsCategory = usePrefs((s) => s.setSettingsCategory);
  const theme = usePrefs((s) => s.theme);
  const setTheme = usePrefs((s) => s.setTheme);
  const density = usePrefs((s) => s.density);
  const setDensity = usePrefs((s) => s.setDensity);
  const confirmDelete = usePrefs((s) => s.confirmDelete);
  const setConfirmDelete = usePrefs((s) => s.setConfirmDelete);

  const open = openProp ?? storeOpen;
  const onClose = onCloseProp ?? closeSettings;
  const activeId: SettingsCategoryId = isSettingsCategoryId(storeCategory) ? storeCategory : "general";

  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [draftValues, setDraftValues] = useState<Record<string, SettingValue>>({});
  const [dirtyRestartIds, setDirtyRestartIds] = useState<Record<string, boolean>>({});
  const [connectOpen, setConnectOpen] = useState(false);
  const [newAppName, setNewAppName] = useState("");
  const [newWebhookUrl, setNewWebhookUrl] = useState("");
  const [editingWebhookId, setEditingWebhookId] = useState<string | null>(null);
  const [editingWebhookUrl, setEditingWebhookUrl] = useState("");
  const [revealedKey, setRevealedKey] = useState<ApiKeyCreated | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [pendingRevokeKey, setPendingRevokeKey] = useState<{ id: string; name: string } | null>(null);
  const [desktopCfg, setDesktopCfg] = useState<DesktopConfig | null>(null);
  const [remoteKeyDraft, setRemoteKeyDraft] = useState("");
  const [remoteKeyStored, setRemoteKeyStored] = useState(false);
  const [restartingDesktop, setRestartingDesktop] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!open || !isDesktop()) return;
    let alive = true;
    void Promise.all([getDesktopConfig(), getServerApiKey()]).then(([cfg, key]) => {
      if (!alive) return;
      if (cfg) setDesktopCfg(cfg);
      setRemoteKeyStored(Boolean(key));
    });
    return () => {
      alive = false;
    };
  }, [open]);

  const { data: appSettings } = useAppSettings();
  const updateAppSettings = useUpdateAppSettings();
  const { data: rawApiKeys } = useApiKeys();
  const createApiKey = useCreateApiKey();
  const updateApiKey = useUpdateApiKey();
  const revokeApiKey = useRevokeApiKey();
  const { data: system } = useSystem();
  const { data: updates } = useUpdates();
  const refreshUpdates = useRefreshUpdates();
  const startSelfTest = useStartSelfTest();

  const apiKeys = Array.isArray(rawApiKeys) ? rawApiKeys : [];
  const gpu = gpuSummary(system);
  const resources = apiResources(system);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredCategories = useMemo(() => {
    const matchesRow = (row: SettingRow) =>
      !normalizedQuery || `${row.label} ${row.help}`.toLowerCase().includes(normalizedQuery);

    return SETTINGS_CATEGORIES.map((category) => {
      const groups = category.groups
        .map((group) => ({
          title: group.title,
          rows: group.rows.filter(matchesRow),
        }))
        .filter((group) => group.rows.length > 0);
      return { ...category, groups, hasMatches: groups.length > 0 };
    });
  }, [normalizedQuery]);

  const activeCategory =
    filteredCategories.find((cat) => cat.id === activeId) ??
    filteredCategories[0] ??
    getSettingsCategory("general");

  const backendByKey = useMemo(() => {
    const map = new Map<string, number | boolean>();
    for (const item of appSettings?.items ?? []) {
      map.set(item.key, item.value);
    }
    return map;
  }, [appSettings]);

  const restartPending =
    Boolean(appSettings?.pending_restart) || Object.values(dirtyRestartIds).some(Boolean);

  const readValue = (row: SettingRow): SettingValue => {
    if (row.id === "theme") return THEME_TO_LABEL[theme];
    if (row.id === "density") return DENSITY_TO_LABEL[density];
    if (row.id === "confirm") return confirmDelete;
    if (desktopCfg) {
      if (row.id === "login") return desktopCfg.start_at_login;
      if (row.id === "tray") return desktopCfg.keep_in_tray;
      if (row.id === "where") {
        return desktopCfg.server_mode === "remote" ? "Another server" : "This computer";
      }
      if (row.id === "remote") return desktopCfg.remote_url;
    }
    if (row.id in draftValues) {
      const draft = draftValues[row.id];
      if (draft !== undefined) return draft;
    }
    const backendKey = ROW_TO_BACKEND_KEY[row.id];
    if (backendKey && backendByKey.has(backendKey)) {
      const val = backendByKey.get(backendKey);
      if (val !== undefined) {
        if (row.id === "keep" && typeof val === "number") return daysToRetentionLabel(val);
        return val;
      }
    }
    return defaultRowValue(row);
  };

  const writeValue = (row: SettingRow, next: SettingValue) => {
    if (row.id === "theme" && typeof next === "string") {
      setTheme(LABEL_TO_THEME[next] ?? "dark");
      return;
    }
    if (row.id === "density" && typeof next === "string") {
      setDensity(LABEL_TO_DENSITY[next] ?? "roomy");
      return;
    }
    if (row.id === "confirm") {
      setConfirmDelete(Boolean(next));
      return;
    }
    if (
      desktopCfg &&
      (row.id === "login" || row.id === "tray" || row.id === "where" || row.id === "remote")
    ) {
      const updated: DesktopConfig = {
        ...desktopCfg,
        start_at_login: row.id === "login" ? Boolean(next) : desktopCfg.start_at_login,
        keep_in_tray: row.id === "tray" ? Boolean(next) : desktopCfg.keep_in_tray,
        server_mode:
          row.id === "where" ? (next === "Another server" ? "remote" : "builtin") : desktopCfg.server_mode,
        remote_url: row.id === "remote" ? String(next) : desktopCfg.remote_url,
      };
      setDesktopCfg(updated);
      void saveDesktopConfig(updated);
      return;
    }
    setDraftValues((prev) => ({ ...prev, [row.id]: next }));
    if (row.restart) {
      setDirtyRestartIds((prev) => ({ ...prev, [row.id]: true }));
    }
    const backendKey = ROW_TO_BACKEND_KEY[row.id];
    if (backendKey) {
      const mapped = row.id === "keep" && typeof next === "string" ? (RETENTION_TO_DAYS[next] ?? 7) : next;
      if (typeof mapped === "number" || typeof mapped === "boolean") {
        updateAppSettings.mutate({ [backendKey]: mapped });
      }
    }
  };

  const handleCreateKey = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newAppName.trim();
    if (!trimmed) return;
    const trimmedWebhook = newWebhookUrl.trim();
    createApiKey.mutate(trimmedWebhook ? { name: trimmed, webhook_url: trimmedWebhook } : trimmed, {
      onSuccess: (created) => {
        setRevealedKey(created);
        setCopiedSecret(false);
        setNewAppName("");
        setNewWebhookUrl("");
        setConnectOpen(false);
      },
    });
  };

  const toRowConfig = (row: SettingRow): SettingRowConfig => {
    const current = readValue(row);
    switch (row.type) {
      case "toggle":
        return {
          id: row.id,
          type: "toggle",
          label: row.label,
          help: row.help,
          restart: row.restart,
          value: Boolean(current),
          onChange: (val) => writeValue(row, val),
        };
      case "select": {
        if (row.id === "device" && gpu.devices.length > 0) {
          const opts = [
            ...gpu.devices.map((d) => `${d.name} · ${formatBytes(d.memory_total_bytes)}`),
            "CPU only",
          ];
          return {
            id: row.id,
            type: "select",
            label: row.label,
            help: `${gpu.devices.length} NVIDIA GPU detected`,
            restart: row.restart,
            options: opts,
            value: opts.includes(String(current)) ? String(current) : (opts[0] ?? "CPU only"),
            onChange: (val) => writeValue(row, val),
          };
        }
        return {
          id: row.id,
          type: "select",
          label: row.label,
          help: row.help,
          restart: row.restart,
          options: row.options,
          value: String(current),
          onChange: (val) => writeValue(row, val),
        };
      }
      case "seg":
        return {
          id: row.id,
          type: "seg",
          label: row.label,
          help: row.help,
          restart: row.restart,
          options: row.opts,
          value: String(current),
          onChange: (val) => writeValue(row, val),
        };
      case "slider":
        return {
          id: row.id,
          type: "slider",
          label: row.label,
          help: row.help,
          restart: row.restart,
          min: row.min,
          max: row.max,
          unit: row.unit,
          value: Number(current),
          onChange: (val) => writeValue(row, val),
        };
      case "step":
        return {
          id: row.id,
          type: "step",
          label: row.label,
          help: row.help,
          restart: row.restart,
          min: row.min,
          max: row.max,
          value: Number(current),
          onChange: (val) => writeValue(row, val),
        };
      case "path":
        return {
          id: row.id,
          type: "path",
          label: row.label,
          help: row.help,
          restart: row.restart,
          value: String(current),
          onChange: (val) => writeValue(row, val),
          onBrowse: () => {
            void pickFolder(row.label).then((selected) => {
              if (selected) writeValue(row, selected);
            });
          },
        };
      case "info": {
        let value = row.value;
        let help = row.help;
        if (row.id === "vram" && system) {
          const primaryGpu = gpu.devices[0];
          if (primaryGpu) {
            value = `${formatBytes(primaryGpu.memory_used_bytes)} of ${formatBytes(primaryGpu.memory_total_bytes)}`;
            help =
              resources?.cpu && resources?.memory
                ? `CPU load ${Math.round(resources.cpu.load_percent)}% · RAM ${formatBytes(resources.memory.total_bytes - resources.memory.available_bytes)} of ${formatBytes(resources.memory.total_bytes)}`
                : primaryGpu.name;
          } else if (resources?.cpu && resources?.memory) {
            value = `${Math.round(resources.cpu.load_percent)}% CPU`;
            help = `RAM ${formatBytes(resources.memory.total_bytes - resources.memory.available_bytes)} of ${formatBytes(resources.memory.total_bytes)}`;
          }
        } else if (row.id === "used" && typeof resources?.disk?.total_bytes === "number") {
          const disk = resources.disk;
          value = `${formatBytes(disk.total_bytes - disk.free_bytes)} used · ${formatBytes(disk.free_bytes)} free`;
        } else if (row.id === "ver" && typeof system?.version === "string" && system.version) {
          value = `${system.version} · API v1`;
        }
        return {
          id: row.id,
          type: "info",
          label: row.label,
          help,
          restart: row.restart,
          value,
          tone: row.tone,
        };
      }
      case "action": {
        if (row.id === "knew") {
          return {
            id: row.id,
            type: "action",
            label: row.label,
            help: row.help,
            restart: row.restart,
            buttonLabel: row.button,
            onAction: () => {
              setConnectOpen(true);
              setRevealedKey(null);
            },
          };
        }
        if (row.id === "self") {
          return {
            id: row.id,
            type: "action",
            label: row.label,
            help: startSelfTest.isError
              ? "Could not start self-test."
              : startSelfTest.isSuccess
                ? "Self-test queued — watch progress on Home."
                : row.help,
            restart: row.restart,
            buttonLabel: startSelfTest.isPending ? "Running…" : row.button,
            disabled: startSelfTest.isPending,
            onAction: () =>
              startSelfTest.mutate(undefined, {
                onSuccess: () =>
                  pushToast({ title: "Self-test queued", detail: "Watch progress on Home", tone: "good" }),
              }),
          };
        }
        return {
          id: row.id,
          type: "action",
          label: row.label,
          help: row.help,
          restart: row.restart,
          buttonLabel: row.button,
          onAction: () => {},
        };
      }
    }
  };

  const buildGroupRows = (groupTitle: string, rows: readonly SettingRow[]): SettingRowConfig[] => {
    if (groupTitle === "Apps with access") {
      const activeKeys = apiKeys.filter((k) => !k.revoked_at);
      const liveKeyRows: SettingRowConfig[] =
        activeKeys.length > 0
          ? activeKeys.map((k) => {
              const scopeText = (k.scopes ?? []).length > 0 ? k.scopes?.join(", ") : "all";
              const hookText = k.webhook_url ? `webhook ${k.webhook_url}` : "no webhook";
              return {
                id: `key-${k.id}`,
                type: "action" as const,
                label: k.name,
                help: `${k.prefix}… · scopes: ${scopeText} · ${k.last_used_at ? `used ${relativeTime(k.last_used_at)}` : "never used"} · ${hookText}`,
                buttonLabel: "Revoke",
                disabled: revokeApiKey.isPending,
                onAction: () => {
                  if (confirmDelete) {
                    setPendingRevokeKey({ id: k.id, name: k.name });
                    return;
                  }
                  revokeApiKey.mutate(k.id, {
                    onSuccess: () => pushToast({ title: "Key revoked", detail: k.name, tone: "neutral" }),
                  });
                },
              };
            })
          : [
              {
                id: "keys-empty",
                type: "info" as const,
                label: "No connected apps yet",
                help: "Create a key to integrate external apps with /api/v1.",
                value: "0 keys",
              },
            ];
      const connectRow = rows.find((r) => r.id === "knew");
      return connectRow ? [...liveKeyRows, toRowConfig(connectRow)] : liveKeyRows;
    }

    if (groupTitle === "Updates") {
      const updateStatusRow: SettingRowConfig = {
        id: "upd-live",
        type: "action",
        label: updates?.update_available ? `Update available: ${updates.latest_version}` : "Release check",
        help: updates?.checked_at
          ? `Last checked ${relativeTime(updates.checked_at)} · current ${updates.current_version}`
          : system?.version
            ? `Running ${system.version}`
            : "Checks GitHub releases",
        buttonLabel: refreshUpdates.isPending ? "Checking…" : "Check now",
        disabled: refreshUpdates.isPending,
        onAction: () => refreshUpdates.mutate(),
      };
      return [...rows.map(toRowConfig), updateStatusRow];
    }

    return rows.map(toRowConfig);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      initialFocusRef={searchRef}
      aria-labelledby="settings-dialog-title"
      className="w-[min(65rem,100%)] h-[min(43.75rem,100%)] grid grid-cols-[15rem_minmax(0,1fr)] max-md:grid-cols-1"
    >
      <nav
        aria-label="Settings categories"
        className="flex flex-col gap-0.5 px-3 py-4 bg-panel border-r border-line min-h-0 max-md:border-r-0 max-md:border-b"
      >
        <h2 id="settings-dialog-title" className="m-0 mx-2 mb-3 font-serif text-2xl font-normal text-fg">
          Settings
        </h2>

        <SearchField
          ref={searchRef}
          size="sm"
          variant="sidebar"
          placeholder="Find a setting"
          aria-label="Find a setting"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="mb-2.5"
        />

        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-0.5 max-md:flex-row max-md:overflow-x-auto">
          {filteredCategories.map((cat) => {
            const selected = cat.id === activeCategory.id;
            const dimmed = !cat.hasMatches && cat.id !== "about";
            return (
              <button
                key={cat.id}
                type="button"
                aria-current={selected ? "page" : undefined}
                onClick={() => setSettingsCategory(cat.id)}
                className={clsx(
                  "flex items-center gap-3 w-full px-2 py-1.5 border-0 rounded-[var(--radius-nav)] text-left text-sm text-fg cursor-pointer",
                  "transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)]",
                  selected
                    ? "bg-raised shadow-[inset_0_0_0_1px_var(--line-2)]"
                    : "bg-transparent hover:bg-hover",
                  dimmed && "opacity-40",
                )}
              >
                <span
                  className={clsx(
                    "flex-none grid place-items-center size-7 rounded-[var(--radius-tag)]",
                    selected ? "bg-gold-soft text-gold" : "bg-hover text-fg-2",
                  )}
                >
                  <Icon name={cat.icon} size={15} />
                </span>
                <span className="truncate">{cat.label}</span>
              </button>
            );
          })}
        </div>

        <span className="mt-2 mx-2 text-xs text-fg-3 max-md:hidden">Esc to close</span>
      </nav>

      <section aria-label={activeCategory.label} className="flex flex-col min-w-0 min-h-0">
        <div className="flex-none flex items-center justify-between gap-3 px-6 pt-4 pb-2">
          <div className="min-w-0">
            <h3 className="m-0 text-base font-semibold text-fg">{activeCategory.label}</h3>
            <p className="m-0 mt-0.5 text-xs text-fg-3">{activeCategory.sub}</p>
          </div>
          <div className="flex items-center gap-2">
            {restartPending ? (
              <Button variant="warn" size="sm">
                Restart to apply
              </Button>
            ) : null}
            <IconButton variant="ghost" size="md" aria-label="Close settings" onClick={onClose}>
              <Icon name="close" size={15} strokeWidth={2} />
            </IconButton>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-6 pt-3 pb-6 flex flex-col gap-5">
          {activeCategory.id === "about" && !normalizedQuery ? (
            <div className="flex flex-col items-center text-center gap-2.5 pt-6 pb-3">
              <span className="grid place-items-center size-24 rounded-[var(--radius-big)] bg-panel border border-line-2 shadow-[var(--shadow-float)]">
                <BrandMark size={56} strokeWidth={1.3} />
              </span>

              <span className="mt-2.5 font-serif text-4xl text-fg">{BRAND.name}</span>
              <span className="text-sm text-fg-2">{BRAND.tagline}</span>

              <div className="flex flex-wrap justify-center gap-1.5 mt-1">
                {ABOUT_CHIPS.map((chip) => {
                  if (
                    chip.label.startsWith("Version ") &&
                    typeof system?.version === "string" &&
                    system.version
                  ) {
                    return (
                      <Tag key={chip.label} tone={chip.tone}>
                        {`Version ${system.version}`}
                      </Tag>
                    );
                  }
                  if (chip.label === "Up to date" && typeof updates?.update_available === "boolean") {
                    return (
                      <Tag key={chip.label} tone={updates.update_available ? "warn" : "good"}>
                        {updates.update_available && updates.latest_version
                          ? `Update ${updates.latest_version}`
                          : "Up to date"}
                      </Tag>
                    );
                  }
                  return (
                    <Tag key={chip.label} tone={chip.tone}>
                      {chip.label}
                    </Tag>
                  );
                })}
              </div>

              <div className="flex flex-wrap justify-center gap-5 mt-2.5">
                {ABOUT_LINKS.map((link) => (
                  <a
                    key={link.label}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-gold no-underline text-sm hover:text-fg"
                  >
                    <Icon name={link.icon} size={14} />
                    <span>{link.label}</span>
                  </a>
                ))}
              </div>

              <div className="inline-flex items-center gap-3 mt-3.5 py-1.5 pr-2 pl-1.5 rounded-[var(--radius-pill)] bg-panel border border-line-2">
                <img
                  src="/developer-avatar.png"
                  alt={BRAND.developer.name}
                  className="size-11 rounded-[var(--radius-pill)] object-cover border border-[var(--gold-line)]"
                />
                <span className="flex flex-col text-left pr-1.5">
                  <span className="font-semibold text-sm text-fg">{BRAND.developer.name}</span>
                  <span className="text-xs text-fg-3">{BRAND.developer.role}</span>
                </span>
                <span aria-hidden="true" className="w-px h-6 bg-line-2" />
                {DEVELOPER_LINKS.map((link) => (
                  <a
                    key={link.label}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2 text-gold no-underline text-sm hover:text-fg"
                  >
                    {link.label}
                  </a>
                ))}
              </div>

              <div className="w-full max-w-2xl grid grid-cols-4 max-md:grid-cols-2 gap-2 mt-6">
                {ABOUT_CAPABILITIES.map((cap) => (
                  <div
                    key={cap.title}
                    className="flex flex-col items-center gap-1.5 px-2 py-3 rounded-[var(--radius-tile)] bg-panel border border-line"
                  >
                    <Icon name={cap.icon} size={16} className="text-gold" />
                    <span className="font-semibold text-xs text-fg">{cap.title}</span>
                    <span className="text-fg-3 text-xs leading-tight">{cap.line}</span>
                  </div>
                ))}
              </div>

              <span className="flex items-center gap-2 mt-2 text-fg-3 text-xs">
                <Icon name="privacy" size={13} strokeWidth={2} className="text-good" />
                <span>{BRAND.privacyLine}</span>
              </span>
            </div>
          ) : null}

          {activeCategory.groups.length > 0 ? (
            activeCategory.groups.map((group) => (
              <SettingsGroup
                key={group.title}
                title={group.title}
                rows={buildGroupRows(group.title, group.rows)}
              />
            ))
          ) : activeCategory.id !== "about" ? (
            <p className="m-0 py-8 text-center text-sm text-fg-3">
              No settings match &ldquo;{query.trim()}&rdquo;.
            </p>
          ) : null}

          {activeCategory.id === "apps" && connectOpen ? (
            <form
              onSubmit={handleCreateKey}
              className="flex flex-col gap-2.5 p-3.5 rounded-[var(--radius-tile)] border border-line-2 bg-panel"
            >
              <label htmlFor="connect-app-name" className="text-xs font-medium text-fg">
                App name
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="connect-app-name"
                  type="text"
                  value={newAppName}
                  onChange={(e) => setNewAppName(e.target.value)}
                  placeholder="Connected app name"
                  required
                  className="flex-1 h-[var(--control-h-sm)] px-2.5 rounded-[var(--radius-nav)] border border-line-2 bg-sunk text-fg text-xs box-border"
                />
                <Button type="submit" size="sm" variant="primary" loading={createApiKey.isPending}>
                  Create key
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setConnectOpen(false)}>
                  Cancel
                </Button>
              </div>
              <label htmlFor="connect-app-webhook" className="text-xs text-fg-2">
                Finish webhook URL (optional)
              </label>
              <input
                id="connect-app-webhook"
                type="url"
                value={newWebhookUrl}
                onChange={(e) => setNewWebhookUrl(e.target.value)}
                placeholder="https://… (signed with X-SIQE-Signature)"
                className="h-[var(--control-h-sm)] px-2.5 rounded-[var(--radius-nav)] border border-line-2 bg-sunk text-fg text-xs box-border"
              />
            </form>
          ) : null}

          {activeCategory.id === "apps" && apiKeys.some((k) => !k.revoked_at)
            ? (() => {
                const activeKeys = apiKeys.filter((k) => !k.revoked_at);
                const selectedKey = activeKeys.find((k) => k.id === editingWebhookId) ?? activeKeys[0];
                if (!selectedKey) return null;
                return (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      updateApiKey.mutate({
                        id: selectedKey.id,
                        webhook_url: editingWebhookUrl.trim() || null,
                      });
                    }}
                    className="flex flex-col gap-2 p-3.5 rounded-[var(--radius-tile)] border border-line bg-panel text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="eyebrow">Finish webhook</span>
                      <span className="text-fg-3">Signed POST (`X-SIQE-Signature`) on job end</span>
                    </div>
                    <div className="flex items-center gap-2 max-md:flex-col max-md:items-stretch">
                      <Select
                        aria-label="Webhook app"
                        value={selectedKey.id}
                        onChange={(e) => {
                          const chosen = activeKeys.find((k) => k.id === e.target.value);
                          setEditingWebhookId(e.target.value);
                          setEditingWebhookUrl(chosen?.webhook_url ?? "");
                        }}
                        options={activeKeys.map((k) => ({ value: k.id, label: `${k.name} (${k.prefix}…)` }))}
                      />
                      <input
                        type="url"
                        aria-label="Finish webhook URL"
                        value={
                          editingWebhookId === null ? (selectedKey.webhook_url ?? "") : editingWebhookUrl
                        }
                        onChange={(e) => {
                          if (editingWebhookId === null) setEditingWebhookId(selectedKey.id);
                          setEditingWebhookUrl(e.target.value);
                        }}
                        placeholder="https://… or leave blank to clear"
                        className="flex-1 h-[var(--control-h-sm)] px-2.5 rounded-[var(--radius-nav)] border border-line-2 bg-sunk text-fg text-xs"
                      />
                      <Button type="submit" size="sm" variant="secondary" loading={updateApiKey.isPending}>
                        Save webhook
                      </Button>
                    </div>
                  </form>
                );
              })()
            : null}

          {activeCategory.id === "apps" && revealedKey ? (
            <div className="flex flex-col gap-2 p-3.5 rounded-[var(--radius-tile)] border border-gold bg-gold-soft">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-fg">Key created for {revealedKey.name}</span>
                <span className="text-xs text-gold">Shown only once — copy it now</span>
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-2.5 py-1.5 rounded-[var(--radius-nav)] bg-sunk border border-line font-mono text-xs text-fg overflow-x-auto">
                  {revealedKey.secret}
                </code>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    void navigator.clipboard?.writeText(revealedKey.secret);
                    setCopiedSecret(true);
                    pushToast({ title: "API key copied", detail: revealedKey.name, tone: "good" });
                  }}
                >
                  {copiedSecret ? "Copied" : "Copy key"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setRevealedKey(null)}>
                  Dismiss
                </Button>
              </div>
            </div>
          ) : null}

          {activeCategory.id === "desktop" && isDesktop() ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = remoteKeyDraft.trim();
                if (!trimmed) return;
                void storeServerApiKey(trimmed).then(() => {
                  setRemoteKeyStored(true);
                  setRemoteKeyDraft("");
                  pushToast({ title: "Remote key saved in keyring", tone: "good" });
                });
              }}
              className="flex flex-col gap-2.5 p-3.5 rounded-[var(--radius-tile)] border border-line bg-panel text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow">Desktop server connection</span>
                <span className="text-fg-3">
                  {remoteKeyStored ? "Remote API key stored in OS keyring" : "No remote API key stored"}
                </span>
              </div>
              <div className="flex items-center gap-2 max-md:flex-col max-md:items-stretch">
                <input
                  type="password"
                  aria-label="Remote server API key"
                  value={remoteKeyDraft}
                  onChange={(e) => setRemoteKeyDraft(e.target.value)}
                  placeholder={
                    remoteKeyStored ? "Replace stored API key…" : "Paste siqe_… key for remote server"
                  }
                  className="flex-1 h-[var(--control-h-sm)] px-2.5 rounded-[var(--radius-nav)] border border-line-2 bg-sunk text-fg text-xs"
                />
                <Button type="submit" size="sm" variant="secondary" disabled={!remoteKeyDraft.trim()}>
                  Save key
                </Button>
                {remoteKeyStored ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      void clearServerApiKey().then(() => {
                        setRemoteKeyStored(false);
                        pushToast({ title: "Remote key cleared", tone: "neutral" });
                      });
                    }}
                  >
                    Clear
                  </Button>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  loading={restartingDesktop}
                  onClick={() => {
                    setRestartingDesktop(true);
                    void restartServer()
                      .then((conn) => {
                        if (conn) {
                          setApiConnection(conn.url, conn.api_key);
                          void queryClient.invalidateQueries();
                          pushToast({
                            title: conn.running ? "Server connected" : "Server configuration updated",
                            detail: conn.url,
                            tone: conn.running ? "good" : "warn",
                          });
                        }
                      })
                      .finally(() => setRestartingDesktop(false));
                  }}
                >
                  Apply &amp; reconnect
                </Button>
              </div>
            </form>
          ) : null}
        </div>
      </section>

      <ConfirmDialog
        open={pendingRevokeKey !== null}
        title={pendingRevokeKey ? `Revoke "${pendingRevokeKey.name}"?` : "Revoke API key?"}
        description="Any connected app using this key will immediately stop authenticating."
        confirmLabel="Revoke key"
        loading={revokeApiKey.isPending}
        onClose={() => setPendingRevokeKey(null)}
        onConfirm={() => {
          if (!pendingRevokeKey) return;
          const target = pendingRevokeKey;
          setPendingRevokeKey(null);
          revokeApiKey.mutate(target.id, {
            onSuccess: () => pushToast({ title: "Key revoked", detail: target.name, tone: "neutral" }),
          });
        }}
      />
    </Modal>
  );
}
