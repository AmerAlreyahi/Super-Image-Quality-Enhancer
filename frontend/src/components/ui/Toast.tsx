import { clsx } from "clsx";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { create } from "zustand";

export type ToastTone = "info" | "ok" | "warn" | "err";

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

interface ToastState {
  items: ToastItem[];
  push: (message: string, tone?: ToastTone) => void;
  dismiss: (id: string) => void;
}

const ICONS: Record<ToastTone, ReactNode> = {
  info: <Info className="size-4 text-cyan" aria-hidden="true" />,
  ok: <CheckCircle2 className="size-4 text-ok" aria-hidden="true" />,
  warn: <AlertTriangle className="size-4 text-warn" aria-hidden="true" />,
  err: <XCircle className="size-4 text-err" aria-hidden="true" />,
};

let seq = 0;

export const useToast = create<ToastState>((set) => ({
  items: [],
  push: (message, tone = "info") => {
    const id = `t-${++seq}`;
    set((s) => ({ items: [...s.items.slice(-3), { id, message, tone }] }));
    if (typeof window !== "undefined") {
      window.setTimeout(() => {
        set((s) => ({ items: s.items.filter((i) => i.id !== id) }));
      }, 2600);
    }
  },
  dismiss: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
}));

/** Show a brief non-blocking desktop toast in the bottom-right corner. */
export function toast(message: string, tone: ToastTone = "info"): void {
  useToast.getState().push(message, tone);
}

/** Floating toast stack rendered once inside AppShell. */
export function ToastHost() {
  const { items, dismiss } = useToast();
  if (items.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-[65] flex max-w-[340px] flex-col gap-2 max-md:bottom-20"
    >
      {items.map((item) => (
        <div
          key={item.id}
          role="status"
          className={clsx(
            "animate-palette-in pointer-events-auto flex items-center gap-2.5 rounded-xl border bg-panel/95 px-3 py-2 text-[12.5px] text-fg shadow-float backdrop-blur-xl",
            item.tone === "err"
              ? "border-err/50"
              : item.tone === "warn"
                ? "border-warn/50"
                : item.tone === "ok"
                  ? "border-ok/40"
                  : "border-line/80",
          )}
        >
          {ICONS[item.tone]}
          <span className="min-w-0 flex-1 leading-snug">{item.message}</span>
          <button
            type="button"
            onClick={() => dismiss(item.id)}
            className="rounded-md p-0.5 text-muted transition hover:bg-panel-2 hover:text-fg"
            aria-label="Dismiss notification"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
