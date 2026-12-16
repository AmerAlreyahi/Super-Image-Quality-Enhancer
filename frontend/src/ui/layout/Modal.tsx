import { clsx } from "clsx";
import {
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
} from "react";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  initialFocusRef?: RefObject<HTMLElement | null>;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  className?: string;
  children: ReactNode;
}

const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "a[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute("inert") && el.getAttribute("aria-hidden") !== "true",
  );
}

interface ModalDialogProps extends Omit<ModalProps, "open"> {}

function ModalDialog({
  onClose,
  initialFocusRef,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  className,
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const dialog = dialogRef.current;
    if (dialog) {
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) {
          try {
            dialog.showModal();
          } catch {
            dialog.setAttribute("open", "");
          }
        }
      } else {
        dialog.setAttribute("open", "");
      }

      const target = initialFocusRef?.current ?? getFocusableElements(dialog)[0] ?? dialog;
      target.focus();
    }

    return () => {
      if (dialog) {
        if (typeof dialog.close === "function") {
          if (dialog.open) {
            try {
              dialog.close();
            } catch {
              dialog.removeAttribute("open");
            }
          }
        } else {
          dialog.removeAttribute("open");
        }
      }

      const prev = previousFocusRef.current;
      if (prev?.isConnected) {
        prev.focus();
      }
    };
  }, [initialFocusRef]);

  const handleKeyDown = (e: KeyboardEvent<HTMLDialogElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }

    if (e.key !== "Tab") return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    const focusable = getFocusableElements(dialog);
    if (focusable.length === 0) {
      e.preventDefault();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;

    const active = document.activeElement;
    if (e.shiftKey) {
      if (active === first || !dialog.contains(active) || active === dialog) {
        e.preventDefault();
        last.focus();
      }
    } else if (active === last || !dialog.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  };

  const handleClick = (e: MouseEvent<HTMLDialogElement>) => {
    if (e.target === dialogRef.current) {
      onClose();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={handleKeyDown}
      onClick={handleClick}
      className={clsx(
        "ui-modal m-auto p-0 border border-line-2 rounded-[var(--radius-big)] bg-bg text-fg shadow-[var(--shadow-float)] overflow-hidden max-w-[calc(100vw-32px)] max-h-[calc(100dvh-32px)]",
        "animate-modal-in",
        className,
      )}
    >
      {children}
    </dialog>
  );
}

/** Accessible modal dialog built on native <dialog> with focus management, trap, Esc/backdrop close, and focus restoration. */
export function Modal({ open, ...rest }: ModalProps) {
  if (!open) return null;
  return <ModalDialog {...rest} />;
}
