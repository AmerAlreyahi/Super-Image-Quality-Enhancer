import { useNavigate } from "@tanstack/react-router";
import { Command } from "cmdk";
import {
  ArrowUpCircle,
  BookOpen,
  Boxes,
  ListChecks,
  Monitor,
  Moon,
  PanelLeft,
  Play,
  Settings,
  Sparkles,
  Sun,
  Workflow,
} from "lucide-react";
import { type ReactNode, useEffect } from "react";
import { useFlows } from "@/features/flows/api";
import { useProjects } from "@/features/forge/api";
import { useStartSelfTest, useSystem } from "@/lib/api/queries";
import { useUi } from "@/lib/ui-store";
import { isAvailable, OVERVIEW, visibleWorkspaces } from "../workspaces";

function Item({
  onSelect,
  icon,
  children,
  hint,
}: {
  onSelect: () => void;
  icon: ReactNode;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <Command.Item
      onSelect={onSelect}
      className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-[13px] text-fg-2 transition-colors duration-150 data-[selected=true]:bg-panel-2/85 data-[selected=true]:text-fg [&_svg]:size-4 [&_svg]:text-muted"
    >
      {icon}
      <span className="flex-1">{children}</span>
      {hint && <span className="text-[11px] text-muted">{hint}</span>}
    </Command.Item>
  );
}

const groupClass =
  "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[10.5px] [&_[cmdk-group-heading]]:tracking-[0.12em] [&_[cmdk-group-heading]]:text-muted [&_[cmdk-group-heading]]:uppercase";

export function CommandPalette() {
  const open = useUi((s) => s.paletteOpen);
  const setOpen = useUi((s) => s.setPaletteOpen);
  const setTheme = useUi((s) => s.setTheme);
  const setUpdatesOpen = useUi((s) => s.setUpdatesOpen);
  const setSettingsOpen = useUi((s) => s.setSettingsOpen);
  const toggleSidebar = useUi((s) => s.toggleSidebar);
  const navigate = useNavigate();
  const selfTest = useStartSelfTest();
  const { data: system } = useSystem();
  const { data: flows } = useFlows();
  const { data: projects } = useProjects();
  const workspaces = visibleWorkspaces(system?.legacy_workspaces ?? true);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(!useUi.getState().paletteOpen);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);

  const run = (action: () => void) => {
    setOpen(false);
    action();
  };

  return (
    <Command.Dialog
      open={open}
      onOpenChange={setOpen}
      label="Command palette"
      overlayClassName="animate-fade-in fixed inset-0 z-50 bg-[var(--overlay)] backdrop-blur-md"
      contentClassName="animate-palette-in liquid-glass-strong fixed top-[14vh] left-1/2 z-50 w-[min(560px,calc(100vw-32px))] -translate-x-1/2 overflow-hidden rounded-3xl border"
    >
      <Command.Input
        placeholder="Go to a page or run an action…"
        className="w-full border-b border-line bg-transparent px-4 py-3.5 text-[14px] text-fg outline-none placeholder:text-muted"
      />
      <Command.List className="max-h-[360px] overflow-y-auto p-2">
        <Command.Empty className="px-3 py-6 text-center text-[13px] text-muted">
          Nothing matches that.
        </Command.Empty>
        <Command.Group heading="Go to" className={groupClass}>
          <Item icon={<OVERVIEW.icon />} onSelect={() => run(() => navigate({ to: "/" }))}>
            {OVERVIEW.label}
          </Item>
          {workspaces.map((w) => (
            <Item
              key={w.id}
              icon={<w.icon />}
              onSelect={() => run(() => navigate({ to: w.path }))}
              hint={isAvailable(w) ? undefined : `Phase ${w.phase}`}
            >
              {w.label}
            </Item>
          ))}
          <Item icon={<ListChecks />} onSelect={() => run(() => navigate({ to: "/jobs" }))}>
            Jobs
          </Item>
          <Item icon={<Settings />} onSelect={() => run(() => setSettingsOpen(true))}>
            Settings
          </Item>
        </Command.Group>
        {(flows?.length ?? 0) > 0 && (
          <Command.Group heading="Flows" className={groupClass}>
            {(flows ?? []).map((flow) => (
              <Item
                key={flow.id}
                icon={<Workflow className={flow.ai ? "text-gold" : undefined} />}
                hint={flow.ai ? "AI flow" : "Flow"}
                onSelect={() => run(() => navigate({ to: "/flows", search: { flow: flow.id } }))}
              >
                {flow.name}
              </Item>
            ))}
          </Command.Group>
        )}
        {(projects?.length ?? 0) > 0 && (
          <Command.Group heading="Forge models" className={groupClass}>
            {(projects ?? []).map((proj) => (
              <Item
                key={proj.id}
                icon={<Boxes />}
                hint={(proj.analysis.stats.scale ?? 1) > 1 ? `×${proj.analysis.stats.scale}` : "denoise"}
                onSelect={() => run(() => navigate({ to: "/forge", search: { project: proj.id } }))}
              >
                {proj.name}
              </Item>
            ))}
          </Command.Group>
        )}
        <Command.Group heading="Actions" className={groupClass}>
          <Item icon={<PanelLeft />} hint="Ctrl+B" onSelect={() => run(toggleSidebar)}>
            Toggle navigation sidebar
          </Item>
          <Item icon={<Play />} onSelect={() => run(() => selfTest.mutate())}>
            Run system self-test
          </Item>
          <Item icon={<ArrowUpCircle />} onSelect={() => run(() => setUpdatesOpen(true))}>
            Check for updates and release notes
          </Item>
          <Item
            icon={<BookOpen />}
            onSelect={() => run(() => window.open("/api/docs", "_blank", "noopener"))}
          >
            Open API reference
          </Item>
        </Command.Group>
        <Command.Group heading="Theme" className={groupClass}>
          <Item icon={<Monitor />} onSelect={() => run(() => setTheme("system"))}>
            Match system
          </Item>
          <Item icon={<Moon />} onSelect={() => run(() => setTheme("dark"))}>
            Midnight Dark
          </Item>
          <Item icon={<Sun />} onSelect={() => run(() => setTheme("light"))}>
            Daylight
          </Item>
          <Item icon={<Sparkles />} onSelect={() => run(() => setTheme("aurora"))}>
            Aurora Glass
          </Item>
          <Item icon={<Moon />} onSelect={() => run(() => setTheme("nord"))}>
            Nordic Frost
          </Item>
          <Item icon={<Sun />} onSelect={() => run(() => setTheme("rose"))}>
            Rose Quartz
          </Item>
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}
