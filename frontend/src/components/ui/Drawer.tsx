import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";

/** Right-hand side panel. Esc or the backdrop closes it; focus moves in and returns on close. */
export function Drawer({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end p-2.5 sm:p-3">
      <button
        type="button"
        aria-label="Close panel"
        className="animate-fade-in absolute inset-0 bg-[var(--overlay)] backdrop-blur-sm"
        onClick={onClose}
        tabIndex={-1}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="animate-drawer-in liquid-glass-strong relative flex h-full w-full max-w-[520px] flex-col overflow-hidden rounded-3xl border outline-none"
      >
        <header className="flex items-center justify-between gap-3 px-5 pt-5 pb-2">
          <h2 id={titleId} className="min-w-0 font-display text-[15px] font-semibold">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-2xl text-muted transition hover:bg-panel-2/80 hover:text-fg"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-2 pb-5">{children}</div>
        {footer && <footer className="px-5 py-3.5">{footer}</footer>}
      </div>
    </div>
  );
}
