import { clsx } from "clsx";
import { useState } from "react";
import { SearchField } from "../fields/SearchField";
import { IconButton } from "../IconButton";
import { Icon, type IconName } from "../icons";
import { FloatingPanel, FloatingSeparator } from "../layout/Floating";

export interface PaletteItem {
  id: string;
  label: string;
  note?: string;
  icon?: IconName;
  ai?: boolean;
  data?: unknown;
}

export interface PaletteGroup {
  id: string;
  label: string;
  icon: IconName;
  ai?: boolean;
  items: ReadonlyArray<PaletteItem>;
}

export interface PaletteProps {
  open: boolean;
  onToggle: () => void;
  groups: ReadonlyArray<PaletteGroup>;
  onAddItem?: (item: PaletteItem) => void;
  search?: string;
  onSearchChange?: (query: string) => void;
  title?: string;
  className?: string;
}

/** Collapsible floating block palette (44 px icon rail <-> 236 px searchable panel). */
export function Palette({
  open,
  onToggle,
  groups,
  onAddItem,
  search: controlledSearch,
  onSearchChange,
  title = "Blocks",
  className,
}: PaletteProps) {
  const [internalSearch, setInternalSearch] = useState("");
  const query = controlledSearch ?? internalSearch;

  const setQuery = (next: string) => {
    if (controlledSearch === undefined) setInternalSearch(next);
    onSearchChange?.(next);
  };

  if (!open) {
    return (
      <FloatingPanel
        as="nav"
        aria-label={title}
        className={clsx("w-[44px] p-1.5 flex flex-col items-center gap-1", className)}
      >
        <IconButton
          size="sm"
          variant="ghost"
          aria-label="Open the blocks panel"
          title={title}
          onClick={onToggle}
          className="text-fg"
        >
          <Icon name="plus" size={16} strokeWidth={2} />
        </IconButton>
        <FloatingSeparator orientation="horizontal" />
        {groups.map((group) => (
          <IconButton
            key={group.id}
            size="sm"
            variant="ghost"
            aria-label={`${group.label} blocks`}
            title={group.label}
            onClick={onToggle}
            className={group.ai ? "text-gold" : undefined}
          >
            <Icon name={group.icon} size={16} strokeWidth={1.8} />
          </IconButton>
        ))}
      </FloatingPanel>
    );
  }

  const trimmed = query.trim().toLowerCase();
  const filteredGroups = groups
    .map((group) => {
      if (!trimmed || group.label.toLowerCase().includes(trimmed)) {
        return group;
      }
      const items = group.items.filter(
        (item) =>
          item.label.toLowerCase().includes(trimmed) || (item.note?.toLowerCase().includes(trimmed) ?? false),
      );
      return { ...group, items };
    })
    .filter((group) => group.items.length > 0);

  return (
    <FloatingPanel
      as="aside"
      aria-label={title}
      className={clsx("w-[236px] flex flex-col overflow-hidden", className)}
    >
      <div className="flex-none flex items-center gap-2 pt-2.5 pb-2 pl-3.5 pr-2.5">
        <span className="eyebrow flex-1">{title}</span>
        <IconButton size="sm" variant="ghost" aria-label="Collapse the blocks panel" onClick={onToggle}>
          <Icon name="chevron-left" size={15} strokeWidth={2} />
        </IconButton>
      </div>

      <div className="flex-none px-2.5 pb-2">
        <SearchField
          size="sm"
          variant="sunk"
          aria-label="Find a block"
          placeholder="Find a block"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-2.5 pt-1 pb-3 flex flex-col gap-3">
        {filteredGroups.map((group) => (
          <div key={group.id} className="flex flex-col gap-1">
            <span className={clsx("eyebrow", group.ai && "text-gold")}>{group.label}</span>
            {group.items.map((item) => {
              const isAi = item.ai ?? group.ai;
              return (
                <button
                  key={item.id}
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData("application/siqe-block", JSON.stringify(item));
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onClick={() => onAddItem?.(item)}
                  className={clsx(
                    "flex flex-col items-start w-full px-2.5 py-1.5 rounded-[var(--radius-nav)] border border-line bg-raised text-fg text-left cursor-grab",
                    "hover:border-line-2 transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)]",
                  )}
                >
                  <span className="flex items-center gap-2 w-full text-[12.5px] font-medium">
                    <span
                      aria-hidden="true"
                      className={clsx("w-2 h-2 rounded-[2px] flex-none", isAi ? "bg-gold" : "bg-fg-3")}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.note ? (
                    <span className="pl-4 text-[11px] leading-[15px] text-fg-3 truncate w-full">
                      {item.note}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </FloatingPanel>
  );
}
