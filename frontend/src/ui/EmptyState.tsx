import { clsx } from "clsx";
import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons";

export interface EmptyStateProps {
  icon?: IconName;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

/** Centered empty placeholder with icon, title, explanatory copy, and optional action. */
export function EmptyState({ icon = "sparkles", title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={clsx(
        "flex flex-col items-center justify-center text-center gap-2.5 p-8 min-h-[200px]",
        className,
      )}
    >
      <span className="grid place-items-center w-10 h-10 rounded-[var(--radius-tile)] bg-sunk border border-line text-fg-3">
        <Icon name={icon} size={18} strokeWidth={1.7} />
      </span>
      <div className="flex flex-col gap-1 max-w-[340px]">
        <h3 className="m-0 text-[14px] font-medium text-fg">{title}</h3>
        {description ? <p className="m-0 text-[12.5px] leading-[18px] text-fg-3">{description}</p> : null}
      </div>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
