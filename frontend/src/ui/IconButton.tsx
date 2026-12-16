import { clsx } from "clsx";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export type IconButtonVariant = "ghost" | "raised";
export type IconButtonSize = "sm" | "md";

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> {
  "aria-label": string;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
  pressed?: boolean;
  children: ReactNode;
}

const SIZE_CLASSES: Record<IconButtonSize, string> = {
  sm: "w-[var(--control-h-sm)] h-[var(--control-h-sm)] rounded-[var(--radius-nav)]",
  md: "w-[var(--control-h)] h-[var(--control-h)] rounded-[var(--radius-control)]",
};

/** Square icon-only button requiring an accessible label. */
export function IconButton({
  variant = "ghost",
  size = "md",
  pressed,
  disabled = false,
  type = "button",
  className,
  children,
  ...rest
}: IconButtonProps) {
  const variantClass =
    variant === "raised"
      ? pressed
        ? "bg-gold-soft border border-[var(--gold-line)] text-gold"
        : "bg-raised border border-line-2 text-fg hover:bg-hover"
      : pressed
        ? "bg-raised border border-line-2 text-fg"
        : "bg-transparent border border-transparent text-fg-2 hover:bg-hover hover:text-fg";

  return (
    <button
      type={type}
      disabled={disabled}
      aria-pressed={pressed}
      className={clsx(
        "grid place-items-center shrink-0 cursor-pointer transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)]",
        "disabled:opacity-50 disabled:cursor-not-allowed",
        SIZE_CLASSES[size],
        variantClass,
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
