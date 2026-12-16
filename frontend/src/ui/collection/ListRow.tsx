import { clsx } from "clsx";
import type { ReactNode } from "react";

export interface ListRowProps {
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  meta?: ReactNode;
  trailing?: ReactNode;
  selected?: boolean;
  onClick?: () => void;
  className?: string;
}

/** Compact full-width list item row with leading media, text stack, metadata, and trailing status. */
export function ListRow({
  leading,
  title,
  subtitle,
  meta,
  trailing,
  selected = false,
  onClick,
  className,
}: ListRowProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={onClick ? selected : undefined}
      className={clsx(
        "flex items-center gap-3.5 w-full px-2.5 py-2 border-0 rounded-[var(--radius-control)] text-fg text-left cursor-pointer",
        "transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)]",
        selected ? "bg-gold-soft" : "bg-transparent hover:bg-hover",
        className,
      )}
    >
      {leading ? <div className="flex-none">{leading}</div> : null}
      <span className="flex-1 min-w-0 flex flex-col text-left">
        <span className="font-medium text-[13px] text-fg truncate">{title}</span>
        {subtitle ? <span className="text-[12px] text-fg-2 truncate">{subtitle}</span> : null}
      </span>
      {meta ? (
        <span className="flex-none text-[12px] text-fg-3 text-right whitespace-nowrap tabular-nums">
          {meta}
        </span>
      ) : null}
      {trailing ? <div className="flex-none">{trailing}</div> : null}
    </button>
  );
}
