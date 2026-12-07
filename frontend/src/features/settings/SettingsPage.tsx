import { clsx } from "clsx";
import {
  ArrowUpCircle,
  Check,
  ExternalLink,
  Info,
  KeyRound,
  LayoutGrid,
  Monitor,
  Moon,
  Palette,
  Sparkles,
  Sun,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Kbd } from "@/components/ui/Kbd";
import { Panel } from "@/components/ui/Panel";
import { AccessPanel } from "@/features/access/AccessPanel";
import { useUpdates } from "@/lib/api/queries";
import { relativeTime } from "@/lib/format";
import { type FontStyle, type GlassMode, type RadiusStyle, type Theme, useUi } from "@/lib/ui-store";

export type SettingsTab = "appearance" | "workspace" | "access" | "updates" | "about";

export const SETTINGS_TABS: { id: SettingsTab; label: string; icon: typeof Palette }[] = [
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "workspace", label: "Workspace", icon: LayoutGrid },
  { id: "access", label: "Access", icon: KeyRound },
  { id: "updates", label: "Updates", icon: ArrowUpCircle },
  { id: "about", label: "About", icon: Info },
];

export const THEMES: { value: Theme; label: string; note: string; icon: typeof Sun }[] = [
  { value: "system", label: "Match system", note: "Follows OS setting", icon: Monitor },
  { value: "dark", label: "Midnight Dark", note: "Deep navy studio", icon: Moon },
  { value: "light", label: "Daylight", note: "Crisp cool white", icon: Sun },
  { value: "aurora", label: "Aurora Glass", note: "Indigo & luminous cyan", icon: Sparkles },
  { value: "nord", label: "Nordic Frost", note: "Calm slate studio", icon: Moon },
  { value: "rose", label: "Rose Quartz", note: "Warm pearl daylight", icon: Sun },
];

const GLASS_MODES: { value: GlassMode; label: string; summary: string }[] = [
  { value: "liquid", label: "Liquid Glass", summary: "Translucent blur with specular rim" },
  { value: "frosted", label: "Frosted", summary: "Subtle blur with higher contrast" },
  { value: "solid", label: "Solid", summary: "Opaque panels without transparency" },
];

const FONT_STYLES: { value: FontStyle; label: string; sample: string; family: string }[] = [
  {
    value: "modern",
    label: "Modern Sans",
    sample: "Instrument Sans · Clean",
    family: '"Instrument Sans Variable", system-ui, sans-serif',
  },
  {
    value: "geometric",
    label: "Geometric",
    sample: "Unbounded · Expressive",
    family: '"Unbounded Variable", system-ui, sans-serif',
  },
  {
    value: "technical",
    label: "Technical Mono",
    sample: "JetBrains Mono · Sharp",
    family: '"JetBrains Mono Variable", ui-monospace, monospace',
  },
];

const RADIUS_STYLES: { value: RadiusStyle; label: string; summary: string }[] = [
  { value: "soft", label: "Soft", summary: "Balanced floating corners" },
  { value: "pill", label: "Extra rounded", summary: "Lush capsule geometry" },
];

function WorkspaceToggle({
  label,
  summary,
  checked,
  onToggle,
}: {
  label: string;
  summary: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className={clsx(
        "flex w-full items-center justify-between gap-4 rounded-2xl border px-4 py-3 text-left transition",
        checked
          ? "border-cyan/50 bg-cyan-soft/60 text-fg"
          : "border-line bg-panel-2/60 text-fg-2 hover:border-line-2 hover:text-fg",
      )}
    >
      <span className="min-w-0">
        <span className="block text-[13px] font-medium text-fg">{label}</span>
        <span className="block text-[11.5px] text-muted">{summary}</span>
      </span>
      <span
        aria-hidden="true"
        className={clsx(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors",
          checked ? "bg-cyan" : "bg-line-2",
        )}
      >
        <span
          className={clsx(
            "size-5 rounded-full bg-panel shadow-sm transition-transform",
            checked ? "translate-x-5" : "translate-x-0",
          )}
        />
      </span>
    </button>
  );
}

export function SettingsContent({ section }: { section?: SettingsTab }) {
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  const glass = useUi((s) => s.glass);
  const setGlass = useUi((s) => s.setGlass);
  const fontStyle = useUi((s) => s.fontStyle);
  const setFontStyle = useUi((s) => s.setFontStyle);
  const radius = useUi((s) => s.radius);
  const setRadius = useUi((s) => s.setRadius);
  const sidebarCollapsed = useUi((s) => s.sidebarCollapsed);
  const setSidebarCollapsed = useUi((s) => s.setSidebarCollapsed);
  const defaultSnap = useUi((s) => s.defaultSnap);
  const setDefaultSnap = useUi((s) => s.setDefaultSnap);
  const defaultMinimap = useUi((s) => s.defaultMinimap);
  const setDefaultMinimap = useUi((s) => s.setDefaultMinimap);
  const openUpdates = useUi((s) => s.setUpdatesOpen);
  const setSettingsOpen = useUi((s) => s.setSettingsOpen);
  const { data: updates } = useUpdates();

  const show = (tab: SettingsTab) => !section || section === tab;

  return (
    <div className="grid gap-4">
      {show("appearance") && (
        <>
          <Panel title="Theme" eyebrow="Palette">
            <fieldset className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              <legend className="sr-only">Theme</legend>
              {THEMES.map(({ value, label, note, icon: Icon }) => {
                const selected = theme === value;
                return (
                  <label
                    key={value}
                    className={clsx(
                      "relative flex cursor-pointer items-center gap-3 rounded-2xl border p-3 transition",
                      "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-cyan",
                      selected
                        ? "border-cyan bg-cyan-soft/70 text-fg shadow-widget"
                        : "border-line bg-panel-2/50 text-fg-2 hover:border-line-2 hover:bg-panel-2/80",
                    )}
                  >
                    <input
                      type="radio"
                      name="theme"
                      value={value}
                      checked={selected}
                      onChange={() => setTheme(value)}
                      className="sr-only"
                    />
                    <span
                      data-theme={value === "system" ? undefined : value}
                      aria-hidden="true"
                      className="flex shrink-0 items-center gap-1 rounded-xl border border-line bg-bg px-2 py-1.5"
                    >
                      <span className="size-2.5 rounded-full bg-panel ring-1 ring-line-2" />
                      <span className="size-2.5 rounded-full bg-cyan" />
                      <span className="size-2.5 rounded-full bg-gold" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-fg">
                        <Icon className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                        <span className="truncate">{label}</span>
                      </span>
                      <span className="block truncate text-[11px] text-muted">{note}</span>
                    </span>
                    {selected && <Check className="size-4 shrink-0 text-cyan" aria-hidden="true" />}
                  </label>
                );
              })}
            </fieldset>
          </Panel>

          <Panel title="Liquid Glass & Surfaces" eyebrow="Material">
            <fieldset className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <legend className="sr-only">Glass material</legend>
              {GLASS_MODES.map((m) => (
                <label
                  key={m.value}
                  className={clsx(
                    "cursor-pointer rounded-2xl border px-3.5 py-2.5 transition",
                    "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-cyan",
                    glass === m.value
                      ? "border-cyan bg-cyan-soft/70 text-fg"
                      : "border-line bg-panel-2/50 text-fg-2 hover:border-line-2",
                  )}
                >
                  <input
                    type="radio"
                    name="glass"
                    value={m.value}
                    checked={glass === m.value}
                    onChange={() => setGlass(m.value)}
                    className="sr-only"
                  />
                  <span className="block text-[12.5px] font-semibold text-fg">{m.label}</span>
                  <span className="block text-[11px] text-muted">{m.summary}</span>
                </label>
              ))}
            </fieldset>
          </Panel>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Panel title="Typography" eyebrow="Heading font">
              <fieldset className="grid gap-2">
                <legend className="sr-only">Typography</legend>
                {FONT_STYLES.map((f) => (
                  <label
                    key={f.value}
                    className={clsx(
                      "flex cursor-pointer items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 transition",
                      "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-cyan",
                      fontStyle === f.value
                        ? "border-cyan bg-cyan-soft/70 text-fg"
                        : "border-line bg-panel-2/50 text-fg-2 hover:border-line-2",
                    )}
                  >
                    <input
                      type="radio"
                      name="fontStyle"
                      value={f.value}
                      checked={fontStyle === f.value}
                      onChange={() => setFontStyle(f.value)}
                      className="sr-only"
                    />
                    <span className="min-w-0">
                      <span
                        className="block text-[12.5px] font-semibold text-fg"
                        style={{ fontFamily: f.family }}
                      >
                        {f.label}
                      </span>
                      <span className="block text-[11px] text-muted">{f.sample}</span>
                    </span>
                    {fontStyle === f.value && (
                      <Check className="size-4 shrink-0 text-cyan" aria-hidden="true" />
                    )}
                  </label>
                ))}
              </fieldset>
            </Panel>

            <Panel title="Corner Geometry" eyebrow="Roundness">
              <fieldset className="grid gap-2">
                <legend className="sr-only">Corner roundness</legend>
                {RADIUS_STYLES.map((r) => (
                  <label
                    key={r.value}
                    className={clsx(
                      "flex cursor-pointer items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 transition",
                      "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-cyan",
                      radius === r.value
                        ? "border-cyan bg-cyan-soft/70 text-fg"
                        : "border-line bg-panel-2/50 text-fg-2 hover:border-line-2",
                    )}
                  >
                    <input
                      type="radio"
                      name="radius"
                      value={r.value}
                      checked={radius === r.value}
                      onChange={() => setRadius(r.value)}
                      className="sr-only"
                    />
                    <span>
                      <span className="block text-[12.5px] font-semibold text-fg">{r.label}</span>
                      <span className="block text-[11px] text-muted">{r.summary}</span>
                    </span>
                    {radius === r.value && <Check className="size-4 shrink-0 text-cyan" aria-hidden="true" />}
                  </label>
                ))}
              </fieldset>
            </Panel>
          </div>
        </>
      )}

      {show("workspace") && (
        <>
          <Panel title="Defaults" eyebrow="Behavior">
            <div className="grid gap-2.5">
              <WorkspaceToggle
                label="Compact navigation rail"
                summary="Keep the left sidebar collapsed to icons by default (toggle anytime with Ctrl+B)"
                checked={sidebarCollapsed}
                onToggle={() => setSidebarCollapsed(!sidebarCollapsed)}
              />
              <WorkspaceToggle
                label="Snap blocks to grid"
                summary="Align Flows and Forge blocks to a 16 px grid when dragging on canvas"
                checked={defaultSnap}
                onToggle={() => setDefaultSnap(!defaultSnap)}
              />
              <WorkspaceToggle
                label="Show canvas minimap by default"
                summary="Open the floating overview map in the bottom corner of graph editors"
                checked={defaultMinimap}
                onToggle={() => setDefaultMinimap(!defaultMinimap)}
              />
            </div>
          </Panel>

          <Panel title="Keyboard Shortcuts">
            <ul className="grid gap-2 text-[13px] text-fg-2">
              <li className="flex items-center justify-between rounded-xl bg-panel-2/45 px-3 py-2">
                Open the command palette <Kbd>Ctrl K</Kbd>
              </li>
              <li className="flex items-center justify-between rounded-xl bg-panel-2/45 px-3 py-2">
                Collapse or expand sidebar <Kbd>Ctrl B</Kbd>
              </li>
              <li className="flex items-center justify-between rounded-xl bg-panel-2/45 px-3 py-2">
                Undo / redo on canvas <Kbd>Ctrl Z / ⇧ Z</Kbd>
              </li>
              <li className="flex items-center justify-between rounded-xl bg-panel-2/45 px-3 py-2">
                Close a panel or dialog <Kbd>Esc</Kbd>
              </li>
            </ul>
          </Panel>
        </>
      )}

      {show("updates") && (
        <Panel
          title="Updates"
          actions={
            <Button
              size="sm"
              icon={<ArrowUpCircle />}
              onClick={() => {
                setSettingsOpen(false);
                openUpdates(true);
              }}
            >
              Release notes
            </Button>
          }
        >
          <dl className="grid grid-cols-[160px_1fr] gap-y-2 text-[13px]">
            <dt className="text-muted">Installed version</dt>
            <dd className="font-mono text-fg">v{updates?.current_version ?? "…"}</dd>
            <dt className="text-muted">Latest release</dt>
            <dd className="font-mono text-fg">
              {updates?.latest_version ? `v${updates.latest_version}` : "None published yet"}
            </dd>
            <dt className="text-muted">Last checked</dt>
            <dd className="text-fg-2">{relativeTime(updates?.checked_at)}</dd>
            <dt className="text-muted">Source</dt>
            <dd>
              <a
                href={updates?.releases_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-cyan hover:underline"
              >
                GitHub releases <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            </dd>
          </dl>
          <p className="mt-3 text-[12px] text-muted">
            SIQE Studio checks GitHub every 6 hours. Change the repository or include pre-releases with
            SIQE_UPDATE_REPO and SIQE_UPDATE_INCLUDE_PRERELEASES in your .env file.
          </p>
        </Panel>
      )}

      {show("access") && <AccessPanel />}

      {show("about") && (
        <Panel title="About">
          <div className="grid gap-2 text-[13px] text-fg-2">
            <p>
              SIQE Studio is the successor to the Super Image Quality Enhancer research project by Amer Zuher
              ALriahy and Hisham Maher Sunjaq. MIT licensed.
            </p>
            <div className="flex flex-wrap gap-4">
              <a
                href="/api/docs"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-cyan hover:underline"
              >
                API reference <ExternalLink className="size-3" aria-hidden="true" />
              </a>
              {updates?.repo_url && (
                <a
                  href={updates.repo_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-cyan hover:underline"
                >
                  Source code <ExternalLink className="size-3" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}

export function SettingsPage() {
  return (
    <div className="h-full min-h-0 overflow-y-auto max-md:h-auto max-md:overflow-visible">
      <div className="mx-auto grid max-w-[920px] gap-4 p-4 md:p-6">
        <h2 className="font-display text-[22px] font-semibold">Settings</h2>
        <SettingsContent />
      </div>
    </div>
  );
}
