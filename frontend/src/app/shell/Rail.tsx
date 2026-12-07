import { Link } from "@tanstack/react-router";
import { clsx } from "clsx";
import { ListChecks, PanelLeftClose, PanelLeftOpen, Settings } from "lucide-react";
import type { ComponentType } from "react";
import { Logo } from "@/components/ui/Logo";
import { useSystem } from "@/lib/api/queries";
import { useUi } from "@/lib/ui-store";
import { OVERVIEW, visibleWorkspaces } from "../workspaces";

function RailLink({
  to,
  label,
  icon: Icon,
  collapsed,
  ai = false,
}: {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  collapsed: boolean;
  ai?: boolean;
}) {
  return (
    <Link
      to={to}
      title={collapsed ? label : undefined}
      aria-label={label}
      activeOptions={{ exact: to === "/" }}
      className={clsx(
        "group relative flex items-center rounded-xl text-muted transition-all duration-200 hover:bg-panel-2 hover:text-fg active:scale-[0.98]",
        collapsed
          ? "size-10 justify-center"
          : "h-10 w-full gap-2.5 px-2.5 max-md:size-10 max-md:justify-center max-md:px-0",
      )}
      activeProps={{ className: "!text-fg bg-panel-2", "aria-current": "page" }}
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <span
              className={clsx(
                "animate-fade-in absolute top-2.5 bottom-2.5 -left-[11px] w-0.5 rounded-full max-md:hidden",
                ai ? "bg-gold" : "bg-cyan",
              )}
            />
          )}
          <Icon
            className={clsx(
              "size-[19px] shrink-0 transition-transform duration-200 group-hover:scale-105",
              isActive && ai && "text-gold",
            )}
          />
          {!collapsed && (
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium max-md:hidden">{label}</span>
          )}
        </>
      )}
    </Link>
  );
}

export function Rail() {
  const { data: system } = useSystem();
  const workspaces = visibleWorkspaces(system?.legacy_workspaces ?? true);
  const settingsOpen = useUi((s) => s.settingsOpen);
  const setSettingsOpen = useUi((s) => s.setSettingsOpen);
  const collapsed = useUi((s) => s.sidebarCollapsed);
  const toggleSidebar = useUi((s) => s.toggleSidebar);

  return (
    <nav
      aria-label="Workspaces"
      className={clsx(
        "flex border border-line/80 bg-panel/95 backdrop-blur-md",
        "md:h-full md:flex-col md:gap-1.5 md:rounded-2xl md:py-3 md:shadow-widget md:transition-[width] md:duration-200 md:ease-out",
        collapsed ? "md:w-[60px] md:items-center" : "md:w-[208px] md:px-2.5",
        "max-md:fixed max-md:inset-x-2 max-md:bottom-2 max-md:z-40 max-md:justify-around max-md:rounded-2xl max-md:px-2 max-md:py-1.5 max-md:pb-[max(6px,env(safe-area-inset-bottom))] max-md:shadow-float",
      )}
    >
      <Link
        to="/"
        className={clsx(
          "mb-2 flex items-center max-md:hidden",
          collapsed ? "justify-center" : "gap-2.5 px-1.5 py-0.5",
        )}
        aria-label="SIQE Studio home"
      >
        <Logo className="size-8 shrink-0" />
        {!collapsed && (
          <span className="truncate font-display text-[14px] font-medium tracking-tight text-fg">
            SIQE Studio
          </span>
        )}
      </Link>
      <RailLink to={OVERVIEW.path} label={OVERVIEW.label} icon={OVERVIEW.icon} collapsed={collapsed} />
      {workspaces.map((w) => (
        <RailLink key={w.id} to={w.path} label={w.label} icon={w.icon} collapsed={collapsed} ai={w.ai} />
      ))}
      <span className="flex-1 max-md:hidden" />
      <div className={clsx("max-md:hidden", !collapsed && "w-full")}>
        <RailLink to="/jobs" label="Jobs" icon={ListChecks} collapsed={collapsed} />
      </div>
      <button
        type="button"
        onClick={() => setSettingsOpen(true)}
        title={collapsed ? "Settings" : undefined}
        aria-label="Settings"
        aria-expanded={settingsOpen}
        className={clsx(
          "group relative flex items-center rounded-xl transition-all duration-200 hover:bg-panel-2 hover:text-fg active:scale-[0.98]",
          collapsed
            ? "size-10 justify-center"
            : "h-10 w-full gap-2.5 px-2.5 max-md:size-10 max-md:justify-center max-md:px-0",
          settingsOpen ? "bg-panel-2 text-fg" : "text-muted",
        )}
      >
        {settingsOpen && (
          <span className="animate-fade-in absolute top-2.5 bottom-2.5 -left-[11px] w-0.5 rounded-full bg-cyan max-md:hidden" />
        )}
        <Settings className="size-[19px] shrink-0 transition-transform duration-200 group-hover:rotate-45" />
        {!collapsed && (
          <span className="min-w-0 flex-1 truncate text-left text-[13px] font-medium max-md:hidden">
            Settings
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={toggleSidebar}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-expanded={!collapsed}
        className={clsx(
          "group flex items-center rounded-xl text-muted transition-all duration-200 hover:bg-panel-2 hover:text-fg active:scale-[0.98] max-md:hidden",
          collapsed ? "size-10 justify-center" : "h-9 w-full gap-2.5 px-2.5",
        )}
      >
        {collapsed ? (
          <PanelLeftOpen className="size-[18px] shrink-0" />
        ) : (
          <>
            <PanelLeftClose className="size-[18px] shrink-0" />
            <span className="min-w-0 flex-1 truncate text-left text-[12.5px]">Collapse</span>
          </>
        )}
      </button>
    </nav>
  );
}
