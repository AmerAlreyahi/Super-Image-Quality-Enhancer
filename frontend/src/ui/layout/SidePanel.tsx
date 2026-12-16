import { clsx } from "clsx";
import type { ReactNode } from "react";
import { IconButton } from "../IconButton";
import { Icon } from "../icons";
import { Panel } from "./Panel";

export interface SidePanelProps {
  open: boolean;
  onClose: () => void;
  closeLabel?: string;
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  scrollable?: boolean;
  padding?: "none" | "sm" | "md";
  "aria-label"?: string;
  "aria-labelledby"?: string;
  bodyClassName?: string;
  className?: string;
  children: ReactNode;
}

/** Closable right-hand detail panel that yields all space when closed. */
export function SidePanel({
  open,
  onClose,
  closeLabel = "Close the side panel",
  title,
  subtitle,
  actions,
  footer,
  scrollable = true,
  padding = "md",
  "aria-label": ariaLabel = "Details",
  "aria-labelledby": ariaLabelledBy,
  bodyClassName,
  className,
  children,
}: SidePanelProps) {
  if (!open) return null;

  return (
    <div className={clsx("relative flex flex-col min-h-0 min-w-0", className)}>
      <IconButton
        size="sm"
        variant="ghost"
        aria-label={closeLabel}
        title={closeLabel}
        onClick={onClose}
        className="absolute top-[9px] right-[9px] z-10 bg-hover"
      >
        <Icon name="close" size={14} strokeWidth={2} />
      </IconButton>

      <Panel
        as="aside"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        title={title}
        subtitle={subtitle}
        actions={actions}
        footer={footer}
        scrollable={scrollable}
        padding={padding}
        headerClassName="pr-12"
        bodyClassName={bodyClassName}
        className="flex-1"
      >
        {children}
      </Panel>
    </div>
  );
}
