import { clsx } from "clsx";
import { Icon } from "./icons";
import { STATUS_MAP, type StatusKey, type StatusTone } from "./status";

export interface StatusChipProps {
  status: StatusKey;
  label?: string;
  className?: string;
}

const TONE_CLASSES: Record<StatusTone, string> = {
  gold: "border-[var(--gold-line)] text-gold",
  neutral: "border-line-2 text-fg-2",
  good: "border-[var(--good-line)] text-good",
  warn: "border-[var(--warn-line)] text-warn",
  bad: "border-[var(--bad-line)] text-bad",
};

/** Status pill combining colour, icon, and text label (never colour alone). */
export function StatusChip({ status, label, className }: StatusChipProps) {
  const meta = STATUS_MAP[status];
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-[5px] h-[var(--chip-h)] px-[9px] rounded-[var(--radius-pill)] border text-[11.5px] leading-none whitespace-nowrap",
        TONE_CLASSES[meta.tone],
        className,
      )}
    >
      <Icon name={meta.icon} size={10} strokeWidth={2.6} />
      <span>{label ?? meta.label}</span>
    </span>
  );
}
