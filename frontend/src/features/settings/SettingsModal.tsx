import { clsx } from "clsx";
import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useUi } from "@/lib/ui-store";
import { SETTINGS_TABS, SettingsContent, type SettingsTab } from "./SettingsPage";

/** Floating tabbed Settings modal with a soft-blurred backdrop. Esc or backdrop click closes it. */
export function SettingsModal() {
  const open = useUi((s) => s.settingsOpen);
  const setOpen = useUi((s) => s.setSettingsOpen);
  const [tab, setTab] = useState<SettingsTab>("general");
  const dialog = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [open, setOpen]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-3 sm:p-6">
      <button
        type="button"
        aria-label="Close settings"
        className="animate-fade-in absolute inset-0 bg-[var(--overlay)] backdrop-blur-md"
        onClick={() => setOpen(false)}
        tabIndex={-1}
      />
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="animate-modal-in relative flex h-[min(560px,84vh)] w-full max-w-[820px] flex-col overflow-hidden rounded-2xl border border-line/80 bg-panel/95 shadow-float backdrop-blur-xl outline-none"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line/80 px-5 py-3.5">
          <h2 id={titleId} className="font-display text-[17px] font-medium text-fg">
            Settings
          </h2>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-xl p-1.5 text-muted transition hover:bg-panel-2 hover:text-fg"
            aria-label="Close settings"
          >
            <X className="size-4" />
          </button>
        </header>
        <div className="grid min-h-0 flex-1 grid-cols-[184px_minmax(0,1fr)] max-sm:grid-cols-1 max-sm:grid-rows-[auto_minmax(0,1fr)]">
          <nav
            aria-label="Settings sections"
            className="flex flex-col gap-1 border-r border-line/80 bg-panel-2/40 p-2.5 max-sm:flex-row max-sm:overflow-x-auto max-sm:border-r-0 max-sm:border-b"
          >
            {SETTINGS_TABS.map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => setTab(id)}
                  className={clsx(
                    "flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium whitespace-nowrap transition [&_svg]:size-4",
                    active ? "bg-cyan-soft text-fg" : "text-fg-2 hover:bg-panel-2 hover:text-fg",
                  )}
                >
                  <Icon className={clsx("shrink-0", active && "text-cyan")} aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </nav>
          <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
            <SettingsContent section={tab} />
          </div>
        </div>
      </div>
    </div>
  );
}
