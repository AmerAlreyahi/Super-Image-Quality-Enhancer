import { clsx } from "clsx";
import { Button } from "../Button";

export interface PathFieldProps {
  value: string;
  onChange?: (value: string) => void;
  onBrowse?: () => void;
  browseLabel?: string;
  "aria-label": string;
  placeholder?: string;
  readOnly?: boolean;
  disabled?: boolean;
  browseDisabled?: boolean;
  className?: string;
}

/** Monospace filesystem/server path input paired with a Browse button (rule UI-04). */
export function PathField({
  value,
  onChange,
  onBrowse,
  browseLabel = "Browse",
  "aria-label": ariaLabel,
  placeholder,
  readOnly = false,
  disabled = false,
  browseDisabled = false,
  className,
}: PathFieldProps) {
  return (
    <div className={clsx("flex items-center gap-1.5 min-w-0", className)}>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        aria-label={ariaLabel}
        placeholder={placeholder}
        readOnly={readOnly || !onChange}
        disabled={disabled}
        className={clsx(
          "h-[var(--control-h)] min-w-0 w-[200px] flex-1 px-2.5 rounded-[var(--radius-nav)] border border-line-2 bg-raised text-fg font-mono text-[12px] box-border",
          "disabled:opacity-50 disabled:cursor-not-allowed",
        )}
      />
      <Button variant="secondary" size="md" onClick={onBrowse} disabled={disabled || browseDisabled}>
        {browseLabel}
      </Button>
    </div>
  );
}
