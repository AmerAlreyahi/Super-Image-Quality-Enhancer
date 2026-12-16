import { clsx } from "clsx";

export interface SliderProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  formatValue?: (value: number) => string;
  "aria-label": string;
  disabled?: boolean;
  className?: string;
}

/** Range slider accented in gold with a tabular numeric readout. */
export function Slider({
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  unit,
  formatValue,
  "aria-label": ariaLabel,
  disabled = false,
  className,
}: SliderProps) {
  const displayText = formatValue ? formatValue(value) : unit ? `${value} ${unit}` : String(value);
  return (
    <span className={clsx("inline-flex items-center gap-2.5", className)}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ accentColor: "var(--gold)" }}
        className="w-[160px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      />
      <span className="min-w-[52px] text-right text-[12.5px] text-fg-2 tabular-nums whitespace-nowrap">
        {displayText}
      </span>
    </span>
  );
}
