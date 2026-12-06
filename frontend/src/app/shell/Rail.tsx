import { Link } from "@tanstack/react-router";
import { clsx } from "clsx";
import { ListChecks, Settings } from "lucide-react";
import type { ComponentType } from "react";
import { Logo } from "@/components/ui/Logo";
import { useSystem } from "@/lib/api/queries";
import { useUi } from "@/lib/ui-store";
import { OVERVIEW, visibleWorkspaces } from "../workspaces";

function RailLink({
  to,
  label,
  icon: Icon,
  ai = false,
}: {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  ai?: boolean;
}) {
  return (
    <Link
      to={to}
      title={label}
      aria-label={label}
      activeOptions={{ exact: to === "/" }}
      className="group relative grid size-10 place-items-center rounded-xl text-muted transition-all duration-200 hover:bg-panel-2 hover:text-fg active:scale-95"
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
              "size-[19px] transition-transform duration-200 group-hover:scale-105",
              isActive && ai && "text-gold",
            )}
          />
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
  return (
    <nav
      aria-label="Workspaces"
      className={clsx(
        "flex border border-line/80 bg-panel/95 backdrop-blur-md",
        "md:h-full md:w-[60px] md:flex-col md:items-center md:gap-1.5 md:rounded-2xl md:py-3 md:shadow-widget",
        "max-md:fixed max-md:inset-x-2 max-md:bottom-2 max-md:z-40 max-md:justify-around max-md:rounded-2xl max-md:px-2 max-md:py-1.5 max-md:pb-[max(6px,env(safe-area-inset-bottom))] max-md:shadow-float",
      )}
    >
      <Link to="/" className="mb-3 max-md:hidden" aria-label="SIQE Studio home">
        <Logo className="size-8" />
      </Link>
      <RailLink to={OVERVIEW.path} label={OVERVIEW.label} icon={OVERVIEW.icon} />
      {workspaces.map((w) => (
        <RailLink key={w.id} to={w.path} label={w.label} icon={w.icon} ai={w.ai} />
      ))}
      <span className="flex-1 max-md:hidden" />
      <div className="max-md:hidden">
        <RailLink to="/jobs" label="Jobs" icon={ListChecks} />
      </div>
      <button
        type="button"
        onClick={() => setSettingsOpen(true)}
        title="Settings"
        aria-label="Settings"
        aria-expanded={settingsOpen}
        className={clsx(
          "group relative grid size-10 place-items-center rounded-xl transition-all duration-200 hover:bg-panel-2 hover:text-fg active:scale-95",
          settingsOpen ? "bg-panel-2 text-fg" : "text-muted",
        )}
      >
        {settingsOpen && (
          <span className="animate-fade-in absolute top-2.5 bottom-2.5 -left-[11px] w-0.5 rounded-full bg-cyan max-md:hidden" />
        )}
        <Settings className="size-[19px] transition-transform duration-200 group-hover:rotate-45" />
      </button>
    </nav>
  );
}
