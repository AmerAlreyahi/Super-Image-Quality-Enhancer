import { clsx } from "clsx";
import type { ReactNode } from "react";
import { StatusChip } from "../StatusChip";
import type { StatusKey } from "../status";

export interface BoardColumnProps {
  status: StatusKey;
  label?: string;
  count: number;
  emptyText?: string;
  children?: ReactNode;
  className?: string;
}

/** Kanban status column with StatusChip header, count badge, scrollable stack, and dashed empty state. */
export function BoardColumn({
  status,
  label,
  count,
  emptyText = "Nothing here",
  children,
  className,
}: BoardColumnProps) {
  return (
    <div
      className={clsx(
        "min-h-0 flex flex-col rounded-[var(--radius-tile)] bg-sunk border border-line overflow-hidden",
        className,
      )}
    >
      <div className="flex-none flex items-center justify-between px-3 py-2.5">
        <StatusChip status={status} label={label} />
        <span className="font-mono text-[11px] text-fg-3 tabular-nums">{count}</span>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2 flex flex-col gap-2">
        {count > 0 ? (
          children
        ) : (
          <span className="py-[18px] px-2 border border-dashed border-line-2 rounded-[var(--radius-control)] text-center text-[12px] text-fg-3">
            {emptyText}
          </span>
        )}
      </div>
    </div>
  );
}
