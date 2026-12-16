import { clsx } from "clsx";

export interface StepperProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  "aria-label": string;
  decreaseLabel?: string;
  increaseLabel?: string;
  disabled?: boolean;
  className?: string;
}

/** Bounded numeric stepper with distinct accessible labels on decrement and increment controls. */
export function Stepper({
  value,
  onChange,
  min = Number.NEGATIVE_INFINITY,
  max = Number.POSITIVE_INFINITY,
  step = 1,
  unit,
  "aria-label": ariaLabel,
  decreaseLabel,
  increaseLabel,
  disabled = false,
  className,
}: StepperProps) {
  const canDec = !disabled && value > min;
  const canInc = !disabled && value < max;

  const decrement = () => {
    if (!canDec) return;
    onChange(Math.max(min, value - step));
  };

  const increment = () => {
    if (!canInc) return;
    onChange(Math.min(max, value + step));
  };

  return (
    <fieldset
      aria-label={ariaLabel}
      className={clsx(
        "m-0 p-0 inline-flex items-center border border-line-2 rounded-[var(--radius-nav)] overflow-hidden bg-panel",
        className,
      )}
    >
      <button
        type="button"
        onClick={decrement}
        disabled={!canDec}
        aria-label={decreaseLabel ?? `Decrease ${ariaLabel}`}
        className="w-[32px] h-[30px] border-0 bg-raised text-fg cursor-pointer hover:bg-hover disabled:opacity-40 disabled:cursor-not-allowed"
      >
        −
      </button>
      <span className="min-w-[36px] px-1.5 text-center text-[12.5px] text-fg tabular-nums select-none">
        {unit ? `${value} ${unit}` : value}
      </span>
      <button
        type="button"
        onClick={increment}
        disabled={!canInc}
        aria-label={increaseLabel ?? `Increase ${ariaLabel}`}
        className="w-[32px] h-[30px] border-0 bg-raised text-fg cursor-pointer hover:bg-hover disabled:opacity-40 disabled:cursor-not-allowed"
      >
        +
      </button>
    </fieldset>
  );
}
