import { clsx } from "clsx";
import type { ReactNode } from "react";

export type TagTone = "neutral" | "good" | "warn" | "bad" | "gold";

export interface TagProps {
  tone?: TagTone;
  children: ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<TagTone, string> = {
  neutral: "border-line-2 text-fg-2 bg-transparent",
  good: "border-[var(--good-line)] text-good bg-[var(--good-soft)]",
  warn: "border-[var(--warn-line)] text-warn bg-[var(--warn-soft)]",
  bad: "border-[var(--bad-line)] text-bad bg-[var(--bad-soft)]",
  gold: "border-[var(--gold-line)] text-gold bg-gold-soft",
};

/** Compact pill tag for metadata, restart badges, and category labels. */
export function Tag({ tone = "neutral", children, className }: TagProps) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 h-[var(--chip-h)] px-[9px] rounded-[var(--radius-pill)] border text-[11px] leading-none font-normal whitespace-nowrap",
        TONE_CLASSES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
