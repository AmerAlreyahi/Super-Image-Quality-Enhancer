import { clsx } from "clsx";

export type MeterTone = "gold" | "good" | "warn" | "bad";
export type MeterOrientation = "horizontal" | "vertical";

export interface MeterProps {
  value: number;
  min?: number;
  max?: number;
  orientation?: MeterOrientation;
  tone?: MeterTone;
  height?: number;
  "aria-label": string;
  className?: string;
}

const TONE_FILL: Record<MeterTone, string> = {
  gold: "bg-gold",
  good: "bg-good",
  warn: "bg-warn",
  bad: "bg-bad",
};

/** Horizontal or vertical progress meter rendered on a hairline track. */
export function Meter({
  value,
  min = 0,
  max = 100,
  orientation = "horizontal",
  tone = "gold",
  height = 26,
  "aria-label": ariaLabel,
  className,
}: MeterProps) {
  const span = max - min;
  const clamped = Math.min(max, Math.max(min, value));
  const pct = span > 0 ? ((clamped - min) / span) * 100 : 0;

  if (orientation === "vertical") {
    return (
      <div
        role="progressbar"
        aria-label={ariaLabel}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={clamped}
        style={{ height }}
        className={clsx(
          "w-[var(--meter-h)] rounded-[var(--radius-pill)] bg-line-2 flex items-end overflow-hidden",
          className,
        )}
      >
        <div
          style={{ height: `${pct}%` }}
          className={clsx(
            "w-full rounded-[var(--radius-pill)] transition-[height] duration-[var(--dur-base)] ease-[var(--ease-out)]",
            TONE_FILL[tone],
          )}
        />
      </div>
    );
  }

  return (
    <div
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clamped}
      className={clsx(
        "w-full h-[var(--meter-h)] rounded-[var(--radius-pill)] bg-line-2 overflow-hidden",
        className,
      )}
    >
      <div
        style={{ width: `${pct}%` }}
        className={clsx(
          "h-full rounded-[var(--radius-pill)] transition-[width] duration-[var(--dur-base)] ease-[var(--ease-out)]",
          TONE_FILL[tone],
        )}
      />
    </div>
  );
}
