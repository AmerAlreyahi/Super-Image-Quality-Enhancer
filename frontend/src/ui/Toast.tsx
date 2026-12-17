import { clsx } from "clsx";
import { IconButton } from "./IconButton";
import { Icon, type IconName } from "./icons";

export type ToastTone = "good" | "warn" | "bad" | "neutral";

export interface ToastItem {
  id: string;
  title: string;
  detail?: string;
  tone: ToastTone;
}

export interface ToastProps {
  toasts: ReadonlyArray<ToastItem>;
  onDismiss: (id: string) => void;
}

const TONE_ICON: Record<ToastTone, IconName> = {
  good: "check",
  warn: "warning",
  bad: "warning",
  neutral: "sparkles",
};

const TONE_CLASS: Record<ToastTone, string> = {
  good: "border-[var(--good-line)] text-good",
  warn: "border-[var(--warn-line)] text-warn",
  bad: "border-[var(--bad-line)] text-bad",
  neutral: "border-line-2 text-gold",
};

/** Bottom-right toast host anchored cleanly inside the viewport using Ground Station tokens. */
export function Toast({ toasts, onDismiss }: ToastProps) {
  if (toasts.length === 0) return null;

  return (
    <section
      aria-live="polite"
      aria-label="Notifications"
      className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm pointer-events-none"
    >
      {toasts.map((toast) => (
        <output
          key={toast.id}
          className={clsx(
            "pointer-events-auto flex items-start gap-2.5 px-3 py-2.5 rounded-[var(--radius-tile)] bg-panel border shadow-[var(--shadow-float)] text-xs",
            TONE_CLASS[toast.tone],
          )}
        >
          <span className="flex-none pt-0.5">
            <Icon name={TONE_ICON[toast.tone]} size={14} strokeWidth={2} />
          </span>
          <div className="flex-1 min-w-0 flex flex-col gap-0.5">
            <span className="font-medium text-fg">{toast.title}</span>
            {toast.detail ? <span className="text-fg-2 break-words">{toast.detail}</span> : null}
          </div>
          <IconButton
            size="sm"
            variant="ghost"
            aria-label="Dismiss notification"
            onClick={() => onDismiss(toast.id)}
          >
            <Icon name="close" size={12} strokeWidth={2} />
          </IconButton>
        </output>
      ))}
    </section>
  );
}
