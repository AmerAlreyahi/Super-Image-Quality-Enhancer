import { clsx } from "clsx";
import type { ReactNode } from "react";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface SegmentedProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  "aria-label": string;
  size?: "sm" | "md";
  className?: string;
}

/** Mutually exclusive radio-group pill control. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  "aria-label": ariaLabel,
  size = "md",
  className,
}: SegmentedProps<T>) {
  const itemHeight = size === "sm" ? "h-[24px] px-2.5 text-[11.5px]" : "h-[28px] px-3 text-[12px]";
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={clsx(
        "inline-flex items-center gap-0.5 p-0.5 rounded-[var(--radius-nav)] bg-sunk border border-line",
        className,
      )}
    >
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          /* biome-ignore lint/a11y/useSemanticElements: segmented control renders button-styled radios inside a radiogroup */
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={opt.disabled}
            onClick={() => onChange(opt.value)}
            className={clsx(
              "inline-flex items-center gap-1.5 border-0 rounded-[7px] font-medium whitespace-nowrap cursor-pointer",
              "transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)]",
              "disabled:opacity-50 disabled:cursor-not-allowed",
              itemHeight,
              selected
                ? "bg-raised text-fg shadow-[inset_0_0_0_1px_var(--line-2)]"
                : "bg-transparent text-fg-2 hover:text-fg",
            )}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
