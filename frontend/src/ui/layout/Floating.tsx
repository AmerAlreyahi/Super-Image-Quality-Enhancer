import { clsx } from "clsx";
import type { ReactNode } from "react";

export interface FloatingPanelProps {
  as?: "aside" | "div" | "nav";
  "aria-label"?: string;
  role?: string;
  className?: string;
  children: ReactNode;
}

/** Floating surface container for canvas palettes, inspectors, zoom bars, and popovers. */
export function FloatingPanel({
  as: Tag = "div",
  "aria-label": ariaLabel,
  role,
  className,
  children,
}: FloatingPanelProps) {
  return (
    <Tag
      aria-label={ariaLabel}
      role={role}
      className={clsx(
        "bg-panel border border-line-2 rounded-[var(--radius-tile)] shadow-[var(--shadow-float)] box-border",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

export interface FloatingToolbarProps {
  "aria-label"?: string;
  className?: string;
  children: ReactNode;
}

/** Centered horizontal floating toolbar pill for canvas controls. */
export function FloatingToolbar({
  "aria-label": ariaLabel = "Canvas tools",
  className,
  children,
}: FloatingToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label={ariaLabel}
      className={clsx(
        "inline-flex items-center gap-0.5 p-1 bg-panel border border-line-2 rounded-[var(--radius-tile)] shadow-[var(--shadow-float)] box-border",
        className,
      )}
    >
      {children}
    </div>
  );
}

export interface FloatingSeparatorProps {
  orientation?: "vertical" | "horizontal";
  className?: string;
}

/** Hairline divider inside a FloatingToolbar or collapsed Palette rail. */
export function FloatingSeparator({ orientation = "vertical", className }: FloatingSeparatorProps) {
  return (
    <span
      aria-hidden="true"
      className={clsx(
        "bg-line-2 flex-none",
        orientation === "vertical" ? "w-px h-5 mx-0.5" : "h-px w-5 my-0.5",
        className,
      )}
    />
  );
}
