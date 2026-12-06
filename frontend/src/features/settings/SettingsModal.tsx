import { X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { useUi } from "@/lib/ui-store";
import { SettingsContent } from "./SettingsPage";

/** Floating Settings modal with a soft-blurred backdrop. Esc or backdrop click closes it. */
export function SettingsModal() {
  const open = useUi((s) => s.settingsOpen);
  const setOpen = useUi((s) => s.setSettingsOpen);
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
        className="animate-modal-in relative flex max-h-[86vh] w-full max-w-[780px] flex-col overflow-hidden rounded-2xl border border-line/80 bg-panel/95 shadow-float backdrop-blur-xl outline-none"
      >
        <header className="flex items-center justify-between gap-3 border-b border-line/80 px-5 py-3.5">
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
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          <SettingsContent />
        </div>
      </div>
    </div>
  );
}
