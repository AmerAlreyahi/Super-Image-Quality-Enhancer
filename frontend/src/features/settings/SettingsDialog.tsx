import { clsx } from "clsx";
import { useMemo, useRef, useState } from "react";
import { BRAND } from "@/lib/brand";
import { type PrefsDensity, type PrefsTheme, usePrefs } from "@/lib/prefs";
import {
  BrandMark,
  Button,
  Icon,
  IconButton,
  Modal,
  SearchField,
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

  const open = openProp ?? storeOpen;
  const onClose = onCloseProp ?? closeSettings;
  const activeId: SettingsCategoryId = isSettingsCategoryId(storeCategory) ? storeCategory : "general";

  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [draftValues, setDraftValues] = useState<Record<string, SettingValue>>({});
  const [dirtyRestartIds, setDirtyRestartIds] = useState<Record<string, boolean>>({});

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

  const restartPending = Object.values(dirtyRestartIds).some(Boolean);

  const readValue = (row: SettingRow): SettingValue => {
    if (row.id === "theme") return THEME_TO_LABEL[theme];
    if (row.id === "density") return DENSITY_TO_LABEL[density];
    if (row.id in draftValues) {
      const draft = draftValues[row.id];
      if (draft !== undefined) return draft;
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
    setDraftValues((prev) => ({ ...prev, [row.id]: next }));
    if (row.restart) {
      setDirtyRestartIds((prev) => ({ ...prev, [row.id]: true }));
    }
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
      case "select":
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
          onBrowse: () => {},
        };
      case "info":
        return {
          id: row.id,
          type: "info",
          label: row.label,
          help: row.help,
          restart: row.restart,
          value: row.value,
          tone: row.tone,
        };
      case "action":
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
                {ABOUT_CHIPS.map((chip) => (
                  <Tag key={chip.label} tone={chip.tone}>
                    {chip.label}
                  </Tag>
                ))}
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
                <span className="grid place-items-center size-11 rounded-[var(--radius-pill)] bg-sunk border border-[var(--gold-line)]">
                  <BrandMark size={28} strokeWidth={1.5} />
                </span>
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
              <SettingsGroup key={group.title} title={group.title} rows={group.rows.map(toRowConfig)} />
            ))
          ) : activeCategory.id !== "about" ? (
            <p className="m-0 py-8 text-center text-sm text-fg-3">
              No settings match &ldquo;{query.trim()}&rdquo;.
            </p>
          ) : null}
        </div>
      </section>
    </Modal>
  );
}
