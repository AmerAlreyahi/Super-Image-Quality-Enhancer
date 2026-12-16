import { clsx } from "clsx";
import { forwardRef, type InputHTMLAttributes } from "react";
import { Icon } from "../icons";

export interface SearchFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  shortcut?: string;
  variant?: "sidebar" | "sunk";
  size?: "sm" | "md";
}

/** Search input with leading icon and optional keyboard shortcut badge. */
export const SearchField = forwardRef<HTMLInputElement, SearchFieldProps>(function SearchField(
  {
    shortcut,
    variant = "sunk",
    size = "md",
    className,
    placeholder = "Search…",
    "aria-label": ariaLabel,
    ...rest
  },
  ref,
) {
  const heightClass = size === "sm" ? "h-[var(--control-h-sm)]" : "h-[var(--control-h)]";
  const surfaceClass =
    variant === "sidebar" ? "bg-hover border border-transparent" : "bg-sunk border border-line";

  return (
    <label
      className={clsx(
        "flex items-center gap-2 px-2.5 rounded-[var(--radius-nav)] text-fg-3 box-border cursor-text",
        "focus-within:shadow-[inset_0_0_0_1px_var(--gold)] focus-within:bg-gold-soft",
        heightClass,
        surfaceClass,
        className,
      )}
    >
      <Icon name="search" size={14} strokeWidth={2} />
      <input
        ref={ref}
        type="search"
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        className="flex-1 min-w-0 border-0 bg-transparent text-fg placeholder:text-fg-3 text-[12.5px] leading-none outline-none focus-visible:bg-transparent focus-visible:shadow-none focus-visible:rounded-none"
        {...rest}
      />
      {shortcut ? (
        <kbd className="flex-none font-mono text-[10px] leading-[16px] px-[5px] rounded-[5px] border border-line-2 text-fg-3">
          {shortcut}
        </kbd>
      ) : null}
    </label>
  );
});
