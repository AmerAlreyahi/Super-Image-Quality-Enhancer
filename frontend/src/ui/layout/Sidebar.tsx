import { clsx } from "clsx";
import type { CSSProperties, ReactNode } from "react";
import { Meter } from "../data/Meter";
import { SearchField } from "../fields/SearchField";
import { IconButton } from "../IconButton";
import { BrandMark, Icon, type IconName } from "../icons";
import { STATUS_MAP, type StatusKey } from "../status";

export interface SidebarItem {
  id: string;
  label: string;
  href: string;
  icon: IconName;
  badge?: string | number;
}

export interface SidebarGroup {
  label: string;
  items: ReadonlyArray<SidebarItem>;
}

export interface SidebarLinkRenderProps {
  className: string;
  style?: CSSProperties;
  "aria-current"?: "page";
  "aria-label": string;
  title: string;
  children: ReactNode;
}

export interface SidebarPrimaryAction {
  label: string;
  href?: string;
  onClick?: () => void;
  icon?: IconName;
}

export interface SidebarSystemStatus {
  label: string;
  status: StatusKey;
  statusLabel?: string;
  memoryText: string;
  memoryPercent: number;
  queueText: string;
  queueCompactText?: string;
  appsText?: string;
  href?: string;
  onClick?: () => void;
}

export interface SidebarProps {
  brandName?: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  groups: ReadonlyArray<SidebarGroup>;
  activeId: string;
  renderLink?: (item: SidebarItem, props: SidebarLinkRenderProps) => ReactNode;
  onNavigate?: (item: SidebarItem) => void;
  onSearchClick?: () => void;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  searchShortcut?: string;
  primaryAction?: SidebarPrimaryAction;
  systemStatus?: SidebarSystemStatus;
  onOpenSettings?: () => void;
  settingsActive?: boolean;
  className?: string;
}

const STATUS_DOT_BG: Record<StatusKey, string> = {
  running: "bg-gold",
  waiting: "bg-fg-3",
  finished: "bg-good",
  paused: "bg-warn",
  failed: "bg-bad",
  ready: "bg-good",
};

const STATUS_TEXT_COLOR: Record<StatusKey, string> = {
  running: "text-gold",
  waiting: "text-fg-2",
  finished: "text-good",
  paused: "text-warn",
  failed: "text-bad",
  ready: "text-good",
};

/** Collapsible main navigation rail (232 px <-> 64 px) with search, primary action, data-driven groups, system card, and Settings trigger. */
export function Sidebar({
  brandName = "SIQE Studio",
  collapsed,
  onToggleCollapse,
  groups,
  activeId,
  renderLink,
  onNavigate,
  onSearchClick,
  searchQuery,
  onSearchChange,
  searchShortcut = "Ctrl K",
  primaryAction,
  systemStatus,
  onOpenSettings,
  settingsActive = false,
  className,
}: SidebarProps) {
  const open = !collapsed;

  const renderPrimaryAction = () => {
    if (!primaryAction) return null;
    const iconName = primaryAction.icon ?? "plus";
    if (collapsed) {
      if (primaryAction.href && !primaryAction.onClick) {
        return (
          <a
            href={primaryAction.href}
            aria-label={primaryAction.label}
            title={primaryAction.label}
            className="flex-none grid place-items-center w-[40px] h-[34px] mx-auto rounded-[var(--radius-nav)] bg-gold-soft text-gold"
          >
            <Icon name={iconName} size={16} strokeWidth={2} />
          </a>
        );
      }
      return (
        <button
          type="button"
          onClick={primaryAction.onClick}
          aria-label={primaryAction.label}
          title={primaryAction.label}
          className="flex-none grid place-items-center w-[40px] h-[34px] mx-auto rounded-[var(--radius-nav)] border-0 bg-gold-soft text-gold cursor-pointer"
        >
          <Icon name={iconName} size={16} strokeWidth={2} />
        </button>
      );
    }

    const content = (
      <>
        <span className="grid place-items-center w-[20px] h-[20px] rounded-[var(--radius-tag)] bg-gold-soft text-gold">
          <Icon name={iconName} size={13} strokeWidth={2.2} />
        </span>
        <span className="truncate">{primaryAction.label}</span>
      </>
    );

    const sharedClass =
      "flex-none flex items-center gap-2.5 h-[var(--control-h)] px-2.5 rounded-[var(--radius-nav)] bg-raised shadow-[inset_0_0_0_1px_var(--line-2)] text-fg no-underline text-[13px] font-medium hover:bg-hover cursor-pointer border-0 w-full text-left box-border";

    if (primaryAction.href && !primaryAction.onClick) {
      return (
        <a href={primaryAction.href} className={sharedClass}>
          {content}
        </a>
      );
    }
    return (
      <button type="button" onClick={primaryAction.onClick} className={sharedClass}>
        {content}
      </button>
    );
  };

  const renderSystemCard = () => {
    if (!systemStatus) return null;
    const statusMeta = STATUS_MAP[systemStatus.status];
    const statusWord = systemStatus.statusLabel ?? statusMeta.label;
    const ariaSummary = `System: ${systemStatus.label} ${statusWord}, ${systemStatus.queueText}`;

    const expandedInner = (
      <>
        <span className="flex items-center justify-between gap-2">
          <span className="font-medium truncate">{systemStatus.label}</span>
          <span
            className={clsx(
              "inline-flex items-center gap-1 text-[11.5px] whitespace-nowrap",
              STATUS_TEXT_COLOR[systemStatus.status],
            )}
          >
            <Icon name={statusMeta.icon} size={10} strokeWidth={2.8} />
            <span>{statusWord}</span>
          </span>
        </span>
        <span className="flex items-center gap-2 text-fg-2">
          <Meter
            value={systemStatus.memoryPercent}
            tone="gold"
            aria-label={`GPU memory ${systemStatus.memoryText}`}
            className="flex-1"
          />
          <span className="tabular-nums text-[11.5px] whitespace-nowrap">{systemStatus.memoryText}</span>
        </span>
        <span className="flex items-center gap-1.5 text-fg-2 truncate">
          <span aria-hidden="true" className="w-[7px] h-[7px] rounded-full bg-gold flex-none" />
          <span className="truncate">{systemStatus.queueText}</span>
        </span>
        {systemStatus.appsText ? (
          <span className="flex items-center gap-1.5 text-fg-3 text-[11.5px] truncate">
            <Icon name="link" size={11} strokeWidth={2} />
            <span className="truncate">{systemStatus.appsText}</span>
          </span>
        ) : null}
      </>
    );

    const compactInner = (
      <>
        <span
          aria-hidden="true"
          className={clsx("w-2 h-2 rounded-full", STATUS_DOT_BG[systemStatus.status])}
        />
        <Meter
          orientation="vertical"
          value={systemStatus.memoryPercent}
          height={26}
          tone="gold"
          aria-label={`GPU memory ${systemStatus.memoryText}`}
        />
        {systemStatus.queueCompactText ? (
          <span className="text-gold font-mono text-[11px] leading-none">
            {systemStatus.queueCompactText}
          </span>
        ) : null}
      </>
    );

    const expandedClass =
      "flex-none flex flex-col gap-[7px] px-3 py-2.5 rounded-[11px] border border-line bg-sunk text-fg no-underline text-[12px] hover:border-line-2 text-left cursor-pointer";
    const compactClass =
      "flex-none flex flex-col items-center gap-1.5 py-2 mx-1.5 rounded-[var(--radius-control)] border border-line bg-sunk text-fg-2 no-underline text-[11px] font-mono hover:border-line-2 cursor-pointer";
    const compactTitle = [
      `${systemStatus.label} ${statusWord}`,
      systemStatus.memoryText,
      systemStatus.queueText,
      systemStatus.appsText,
    ]
      .filter(Boolean)
      .join(" · ");

    if (open) {
      if (systemStatus.href && !systemStatus.onClick) {
        return (
          <a href={systemStatus.href} aria-label={ariaSummary} className={expandedClass}>
            {expandedInner}
          </a>
        );
      }
      return (
        <button
          type="button"
          onClick={systemStatus.onClick}
          aria-label={ariaSummary}
          className={expandedClass}
        >
          {expandedInner}
        </button>
      );
    }

    if (systemStatus.href && !systemStatus.onClick) {
      return (
        <a href={systemStatus.href} aria-label={ariaSummary} title={compactTitle} className={compactClass}>
          {compactInner}
        </a>
      );
    }
    return (
      <button
        type="button"
        onClick={systemStatus.onClick}
        aria-label={ariaSummary}
        title={compactTitle}
        className={compactClass}
      >
        {compactInner}
      </button>
    );
  };

  return (
    <nav
      aria-label="Main"
      style={{
        width: collapsed ? "var(--sidebar-collapsed-w)" : "var(--sidebar-w)",
        transition: "width var(--dur-base) var(--ease-out)",
      }}
      className={clsx(
        "h-full box-border flex flex-col gap-3 bg-panel border-r border-line text-fg overflow-hidden select-none",
        collapsed ? "px-2 pt-3 pb-2.5" : "px-2.5 pt-3 pb-2.5",
        className,
      )}
    >
      {/* Header: Brand + Collapse toggle */}
      <div
        className={clsx(
          "flex-none flex items-center gap-2 h-[32px]",
          open ? "justify-between pl-1 pr-0 pb-1" : "justify-center",
        )}
      >
        {open ? (
          <span className="flex items-center gap-2.5 min-w-0">
            <BrandMark size={24} />
            <span className="font-serif text-[20px] leading-[24px] whitespace-nowrap truncate">
              {brandName}
            </span>
          </span>
        ) : null}

        <IconButton
          size="sm"
          variant="ghost"
          aria-label={collapsed ? "Expand the sidebar" : "Collapse the sidebar"}
          aria-expanded={!collapsed}
          onClick={onToggleCollapse}
          className="text-fg-3"
        >
          <Icon name={collapsed ? "sidebar-expand" : "sidebar-collapse"} size={16} />
        </IconButton>
      </div>

      {/* Search + Primary Action */}
      {open ? (
        <>
          {onSearchChange ? (
            <SearchField
              variant="sidebar"
              size="md"
              placeholder="Search or run…"
              aria-label="Search or run a command"
              shortcut={searchShortcut}
              value={searchQuery ?? ""}
              onChange={(e) => onSearchChange(e.target.value)}
            />
          ) : (
            <button
              type="button"
              onClick={onSearchClick}
              aria-label="Search or run a command"
              className="flex-none flex items-center gap-2 h-[var(--control-h)] px-2.5 rounded-[var(--radius-nav)] bg-hover border-0 text-fg-3 text-[12.5px] cursor-pointer hover:text-fg-2 box-border w-full text-left"
            >
              <Icon name="search" size={14} strokeWidth={2} />
              <span className="flex-1 truncate">Search or run…</span>
              {searchShortcut ? (
                <kbd className="flex-none font-mono text-[10px] leading-[16px] px-[5px] rounded-[5px] border border-line-2">
                  {searchShortcut}
                </kbd>
              ) : null}
            </button>
          )}
          {renderPrimaryAction()}
        </>
      ) : (
        <>
          <IconButton
            variant="ghost"
            size="md"
            aria-label="Search or run a command"
            title={`Search (${searchShortcut})`}
            onClick={onSearchClick}
            className="mx-auto w-[40px]"
          >
            <Icon name="search" size={15} strokeWidth={2} />
          </IconButton>
          {renderPrimaryAction()}
        </>
      )}

      {/* Data-driven navigation groups */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex flex-col gap-3">
        {groups.map((group) => (
          <div key={group.label} className="flex flex-col gap-px">
            {open ? (
              <span className="px-2.5 pb-1.5 font-mono text-[10.5px] leading-[14px] tracking-[0.12em] uppercase text-fg-3">
                {group.label}
              </span>
            ) : (
              <span aria-hidden="true" className="block h-px mx-2.5 mt-0.5 mb-1.5 bg-line" />
            )}

            {group.items.map((item) => {
              const isActive = item.id === activeId;
              const linkClass = clsx(
                "flex items-center h-[var(--control-h)] px-2.5 rounded-[var(--radius-nav)] no-underline text-[13px] transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)]",
                collapsed ? "justify-center" : "justify-between",
                isActive
                  ? "bg-raised text-fg font-medium shadow-[inset_3px_0_0_var(--gold),inset_0_0_0_1px_var(--line-2)]"
                  : "text-fg-2 hover:bg-hover hover:text-fg",
              );

              const inner = (
                <>
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon name={item.icon} size={16} strokeWidth={1.7} />
                    {open ? <span className="whitespace-nowrap truncate">{item.label}</span> : null}
                  </span>
                  {open && item.badge !== undefined && item.badge !== "" ? (
                    <span className="font-mono text-[10.5px] text-fg-3">{item.badge}</span>
                  ) : null}
                </>
              );

              const linkProps: SidebarLinkRenderProps = {
                className: linkClass,
                "aria-current": isActive ? "page" : undefined,
                "aria-label": item.label,
                title: item.label,
                children: inner,
              };

              if (renderLink) {
                return <div key={item.id}>{renderLink(item, linkProps)}</div>;
              }

              return (
                <a
                  key={item.id}
                  href={item.href}
                  aria-current={linkProps["aria-current"]}
                  aria-label={linkProps["aria-label"]}
                  title={linkProps.title}
                  className={linkProps.className}
                  onClick={(e) => {
                    if (onNavigate) {
                      e.preventDefault();
                      onNavigate(item);
                    }
                  }}
                >
                  {inner}
                </a>
              );
            })}
          </div>
        ))}
      </div>

      {renderSystemCard()}

      {/* Footer: Settings trigger */}
      <div className="flex-none border-t border-line pt-2">
        <button
          type="button"
          onClick={onOpenSettings}
          aria-haspopup="dialog"
          aria-label="Settings"
          title="Settings"
          className={clsx(
            "w-full border-0 flex items-center h-[var(--control-h)] px-2.5 rounded-[var(--radius-nav)] text-[13px] cursor-pointer",
            collapsed ? "justify-center" : "justify-between",
            settingsActive
              ? "bg-raised text-fg font-medium shadow-[inset_3px_0_0_var(--gold),inset_0_0_0_1px_var(--line-2)]"
              : "bg-transparent text-fg-2 hover:bg-hover hover:text-fg",
          )}
        >
          <span className="flex items-center gap-2.5">
            <Icon name="settings" size={16} strokeWidth={1.7} />
            {open ? <span>Settings</span> : null}
          </span>
        </button>
      </div>
    </nav>
  );
}
