import { clsx } from "clsx";
import type { ReactNode } from "react";

export interface GridCardProps {
  thumbnail?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  footer?: ReactNode;
  selected?: boolean;
  onClick?: () => void;
  className?: string;
}

/** Collection grid card with thumbnail slot, title, footer, and gold border when selected. */
export function GridCard({
  thumbnail,
  title,
  subtitle,
  footer,
  selected = false,
  onClick,
  className,
}: GridCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={onClick ? selected : undefined}
      className={clsx(
        "flex flex-col gap-[7px] w-full p-2 rounded-[var(--radius-tile)] border text-left text-fg cursor-pointer",
        "transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)]",
        selected ? "bg-gold-soft border-gold" : "bg-raised border-line hover:border-line-2",
        className,
      )}
    >
      {thumbnail}
      <span className="font-medium text-[12.5px] text-fg truncate w-full">{title}</span>
      {subtitle || footer ? (
        <span className="flex items-center justify-between gap-1.5 w-full min-w-0">
          <span className="text-[11.5px] text-fg-3 truncate">{subtitle}</span>
          {footer ? <span className="flex-none">{footer}</span> : null}
        </span>
      ) : null}
    </button>
  );
}
