import { clsx } from "clsx";
import { forwardRef, type InputHTMLAttributes, useId } from "react";

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  label?: string;
  type?: "text" | "password" | "email" | "url";
  error?: string;
  help?: string;
  mono?: boolean;
  variant?: "raised" | "sunk";
  size?: "sm" | "md";
}

/** Accessible single-line text/password input with optional label, error message, and monospace mode. */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  {
    label,
    type = "text",
    error,
    help,
    mono = false,
    variant = "raised",
    size = "md",
    id: providedId,
    className,
    ...rest
  },
  ref,
) {
  const generatedId = useId();
  const inputId = providedId ?? generatedId;
  const descId = error || help ? `${inputId}-desc` : undefined;

  const heightClass = size === "sm" ? "h-[var(--control-h-sm)]" : "h-[var(--control-h)]";
  const surfaceClass = variant === "sunk" ? "bg-sunk" : "bg-raised";

  const input = (
    <input
      ref={ref}
      id={inputId}
      type={type}
      aria-invalid={error ? true : undefined}
      aria-describedby={descId}
      className={clsx(
        "w-full px-3 rounded-[var(--radius-control)] border text-fg placeholder:text-fg-3 box-border",
        "disabled:opacity-50 disabled:cursor-not-allowed",
        heightClass,
        surfaceClass,
        error ? "border-bad" : "border-line-2",
        mono ? "font-mono text-[12px]" : "text-[13px]",
        !label && className,
      )}
      {...rest}
    />
  );

  if (!label && !error && !help) {
    return input;
  }

  return (
    <div className={clsx("flex flex-col gap-1.5 min-w-0", className)}>
      {label ? (
        <label htmlFor={inputId} className="text-[12px] font-medium text-fg-2">
          {label}
        </label>
      ) : null}
      {input}
      {error ? (
        <span id={descId} className="text-[11.5px] text-bad">
          {error}
        </span>
      ) : help ? (
        <span id={descId} className="text-[11.5px] text-fg-3">
          {help}
        </span>
      ) : null}
    </div>
  );
});
