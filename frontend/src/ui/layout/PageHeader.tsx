import { clsx } from "clsx";
import type { ReactNode } from "react";
import { IconButton } from "../IconButton";
import { Icon } from "../icons";

export interface PageHeaderProps {
  title: string;
  subtitle?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
  sidePanelOpen?: boolean;
  onToggleSidePanel?: () => void;
  sidePanelToggleLabel?: string;
  onOpenMobileNav?: () => void;
  className?: string;
}

/** 56 px top bar with serif page title, optional leading/trailing slots, mobile nav trigger, and side panel toggle. */
export function PageHeader({
  title,
  subtitle,
  leading,
  trailing,
  sidePanelOpen,
  onToggleSidePanel,
  sidePanelToggleLabel = "Show or hide the side panel",
  onOpenMobileNav,
  className,
}: PageHeaderProps) {
  return (
    <header
      className={clsx(
        "h-[var(--topbar-h)] flex-none flex items-center gap-3 px-5 border-b border-line box-border",
        className,
      )}
    >
      {onOpenMobileNav ? (
        <IconButton
          variant="ghost"
          size="md"
          aria-label="Open navigation"
          onClick={onOpenMobileNav}
          className="hidden max-[760px]:grid"
        >
          <Icon name="menu" size={16} />
        </IconButton>
      ) : null}

      {leading}

      <div className="min-w-0 flex items-baseline gap-3">
        <h1 className="m-0 font-serif text-[24px] leading-[28px] font-normal text-fg truncate">{title}</h1>
        {subtitle ? (
          <span className="text-[12.5px] text-fg-3 truncate max-[900px]:hidden">{subtitle}</span>
        ) : null}
      </div>

      <div className="ml-auto flex items-center gap-2">
        {trailing}
        {onToggleSidePanel ? (
          <IconButton
            variant="raised"
            size="md"
            pressed={sidePanelOpen}
            aria-label={sidePanelToggleLabel}
            title="Side panel"
            onClick={onToggleSidePanel}
          >
            <Icon name="side-panel" size={16} />
          </IconButton>
        ) : null}
      </div>
    </header>
  );
}
