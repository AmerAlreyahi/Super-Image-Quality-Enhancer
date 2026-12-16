import { clsx } from "clsx";
import type { ReactNode } from "react";

export interface PanelProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  scrollable?: boolean;
  padding?: "none" | "sm" | "md";
  as?: "section" | "div" | "aside";
  "aria-label"?: string;
  "aria-labelledby"?: string;
  headerClassName?: string;
  bodyClassName?: string;
  className?: string;
  children: ReactNode;
}

const BODY_PADDING = {
  none: "",
  sm: "p-[var(--space-3)]",
  md: "p-[var(--space-4)]",
} as const;

/** Surface panel framed by a 1 px hairline (never a shadow) with optional header, scroll body, and footer. */
export function Panel({
  title,
  subtitle,
  actions,
  footer,
  scrollable = true,
  padding = "md",
  as: Tag = "section",
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  headerClassName,
  bodyClassName,
  className,
  children,
}: PanelProps) {
  const hasHeader = title !== undefined || subtitle !== undefined || actions !== undefined;
  return (
    <Tag
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      className={clsx(
        "bg-panel border border-line rounded-[var(--radius-card)] flex flex-col min-h-0 min-w-0 overflow-hidden box-border",
        className,
      )}
    >
      {hasHeader ? (
        <div
          className={clsx(
            "flex-none flex items-center justify-between gap-2.5 px-4 py-3 border-b border-line",
            headerClassName,
          )}
        >
          <div className="min-w-0 flex items-baseline gap-2.5">
            {typeof title === "string" ? (
              <h2 className="m-0 font-serif text-[20px] leading-[24px] font-normal text-fg truncate">
                {title}
              </h2>
            ) : (
              title
            )}
            {subtitle ? <span className="text-[12px] text-fg-3 truncate">{subtitle}</span> : null}
          </div>
          {actions ? <div className="flex-none flex items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}

      <div
        className={clsx(
          "flex-1 min-h-0",
          scrollable ? "overflow-y-auto overflow-x-hidden" : "overflow-hidden",
          BODY_PADDING[padding],
          bodyClassName,
        )}
      >
        {children}
      </div>

      {footer ? <div className="flex-none px-4 py-3 border-t border-line">{footer}</div> : null}
    </Tag>
  );
}
