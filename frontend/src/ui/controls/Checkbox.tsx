import { clsx } from "clsx";
import { type ReactNode, useEffect, useId, useRef } from "react";

export interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  "aria-label"?: string;
  indeterminate?: boolean;
  disabled?: boolean;
  className?: string;
}

/** Accessible checkbox accented with Ground Station gold. */
export function Checkbox({
  checked,
  onChange,
  label,
  "aria-label": ariaLabel,
  indeterminate = false,
  disabled = false,
  className,
}: CheckboxProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  if (label === undefined) {
    return (
      <span className={clsx("inline-flex items-center", className)}>
        <input
          ref={inputRef}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-label={ariaLabel}
          onChange={(e) => onChange(e.target.checked)}
          style={{ accentColor: "var(--gold)" }}
          className="w-[16px] h-[16px] m-0 rounded-[4px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        />
      </span>
    );
  }

  return (
    <label
      htmlFor={id}
      className={clsx(
        "inline-flex items-center justify-between gap-2.5 text-[12.5px] text-fg cursor-pointer select-none",
        disabled && "opacity-50 cursor-not-allowed",
        className,
      )}
    >
      <span>{label}</span>
      <input
        id={id}
        ref={inputRef}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        style={{ accentColor: "var(--gold)" }}
        className="w-[16px] h-[16px] m-0 rounded-[4px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      />
    </label>
  );
}
