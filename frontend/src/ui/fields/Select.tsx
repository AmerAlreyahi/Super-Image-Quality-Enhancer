import { clsx } from "clsx";
import type { SelectHTMLAttributes } from "react";

export type SelectOption = string | { value: string; label: string; disabled?: boolean };

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  options?: ReadonlyArray<SelectOption>;
  size?: "sm" | "md";
}

/** Shared native select styled with Ground Station raised surface and hairlines. */
export function Select({ options, size = "md", className, children, ...rest }: SelectProps) {
  const heightClass = size === "sm" ? "h-[var(--control-h-sm)]" : "h-[var(--control-h)]";
  return (
    <select
      className={clsx(
        "px-2.5 rounded-[var(--radius-nav)] border border-line-2 bg-raised text-fg text-[12.5px] box-border max-w-[240px] cursor-pointer",
        "disabled:opacity-50 disabled:cursor-not-allowed",
        heightClass,
        className,
      )}
      {...rest}
    >
      {options
        ? options.map((opt) => {
            const item = typeof opt === "string" ? { value: opt, label: opt, disabled: false } : opt;
            return (
              <option key={item.value} value={item.value} disabled={item.disabled}>
                {item.label}
              </option>
            );
          })
        : children}
    </select>
  );
}
