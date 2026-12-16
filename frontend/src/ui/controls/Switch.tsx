import { clsx } from "clsx";

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  "aria-label": string;
  disabled?: boolean;
  className?: string;
}

/** Accessible toggle switch that highlights in gold when enabled. */
export function Switch({
  checked,
  onChange,
  "aria-label": ariaLabel,
  disabled = false,
  className,
}: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={clsx(
        "relative flex-none w-[40px] h-[24px] p-0 rounded-[var(--radius-pill)] border cursor-pointer",
        "transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)]",
        "disabled:opacity-50 disabled:cursor-not-allowed",
        checked ? "border-gold bg-gold-soft" : "border-line-2 bg-sunk",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={clsx(
          "absolute top-[3px] w-[16px] h-[16px] rounded-[var(--radius-pill)] transition-all duration-[var(--dur-fast)] ease-[var(--ease-out)]",
          checked ? "left-[19px] bg-gold" : "left-[3px] bg-fg-3",
        )}
      />
    </button>
  );
}
