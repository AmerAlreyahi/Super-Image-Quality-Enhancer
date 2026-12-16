import { clsx } from "clsx";
import { Icon, type IconName } from "./icons";

export type CollectionViewMode = "table" | "list" | "grid" | "board";

const VIEW_META: Record<CollectionViewMode, { label: string; icon: IconName }> = {
  table: { label: "Table", icon: "table" },
  list: { label: "List", icon: "list" },
  grid: { label: "Grid", icon: "grid" },
  board: { label: "Board", icon: "board" },
};

const DEFAULT_VIEWS: ReadonlyArray<CollectionViewMode> = ["table", "list", "grid", "board"];

export interface ViewSwitcherProps {
  value: CollectionViewMode;
  onChange: (view: CollectionViewMode) => void;
  views?: ReadonlyArray<CollectionViewMode>;
  "aria-label"?: string;
  className?: string;
}

/** Collection view mode toggle (Table, List, Grid, Board) matching Results and Models headers. */
export function ViewSwitcher({
  value,
  onChange,
  views = DEFAULT_VIEWS,
  "aria-label": ariaLabel = "View",
  className,
}: ViewSwitcherProps) {
  return (
    <fieldset
      aria-label={ariaLabel}
      className={clsx(
        "m-0 inline-flex items-center gap-0.5 p-0.5 rounded-[var(--radius-nav)] bg-sunk border border-line",
        className,
      )}
    >
      {views.map((view) => {
        const meta = VIEW_META[view];
        const active = value === view;
        return (
          <button
            key={view}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(view)}
            className={clsx(
              "inline-flex items-center gap-1.5 h-[28px] px-2.5 border-0 rounded-[7px] text-[12px] font-medium whitespace-nowrap cursor-pointer",
              "transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)]",
              active
                ? "bg-raised text-fg shadow-[inset_0_0_0_1px_var(--line-2)]"
                : "bg-transparent text-fg-2 hover:text-fg",
            )}
          >
            <Icon name={meta.icon} size={13} strokeWidth={1.8} />
            <span>{meta.label}</span>
          </button>
        );
      })}
    </fieldset>
  );
}
