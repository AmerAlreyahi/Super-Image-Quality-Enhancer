import { clsx } from "clsx";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Icon } from "./icons";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "ai" | "warn";
export type ButtonSize = "sm" | "md";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "bg-primary text-on-primary border-primary font-semibold hover:opacity-90",
  secondary: "bg-raised text-fg border-line-2 font-medium hover:bg-hover",
  ghost: "bg-transparent text-fg-2 border-transparent font-medium hover:bg-hover hover:text-fg",
  ai: "bg-gold-soft text-gold border-[var(--gold-line)] font-medium hover:brightness-110",
  warn: "bg-transparent text-warn border-[var(--warn-line)] font-medium hover:bg-[var(--warn-soft)]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-[var(--control-h-sm)] px-[10px] rounded-[var(--radius-nav)] text-[12px] gap-1.5",
  md: "h-[var(--control-h)] px-[13px] rounded-[var(--radius-control)] text-[12.5px] gap-2",
};

/** Shared button control with primary, secondary, ghost, AI (gold), and warn variants. */
export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  disabled = false,
  icon,
  type = "button",
  className,
  children,
  ...rest
}: ButtonProps) {
  const isDisabled = disabled || loading;
  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={clsx(
        "inline-flex items-center justify-center border whitespace-nowrap select-none cursor-pointer transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)]",
        "disabled:opacity-50 disabled:cursor-not-allowed",
        SIZE_CLASSES[size],
        VARIANT_CLASSES[variant],
        className,
      )}
      {...rest}
    >
      {loading ? <Icon name="loader" size={14} /> : icon}
      {children}
    </button>
  );
}
