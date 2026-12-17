import { clsx } from "clsx";
import type { ReactNode } from "react";
import { Checkbox } from "../controls/Checkbox";

export interface DataTableColumn<T> {
  key: string;
  header: ReactNode;
  align?: "left" | "right";
  widthClass?: string;
  render: (item: T) => ReactNode;
}

export interface DataTableProps<T> {
  items: ReadonlyArray<T>;
  columns: ReadonlyArray<DataTableColumn<T>>;
  getKey: (item: T) => string;
  selectedKey?: string | null;
  onSelect?: (item: T) => void;
  onDoubleClick?: (item: T) => void;
  selectable?: boolean;
  checkedKeys?: ReadonlySet<string>;
  onToggleCheck?: (key: string) => void;
  onToggleAll?: () => void;
  empty?: ReactNode;
  "aria-label"?: string;
  className?: string;
}

/** Sticky-header data table with row selection (--gold-soft) and optional multi-row checkboxes. */
export function DataTable<T>({
  items,
  columns,
  getKey,
  selectedKey,
  onSelect,
  onDoubleClick,
  selectable = false,
  checkedKeys,
  onToggleCheck,
  onToggleAll,
  empty,
  "aria-label": ariaLabel = "Items",
  className,
}: DataTableProps<T>) {
  if (items.length === 0 && empty) {
    return <>{empty}</>;
  }

  const allChecked = selectable && items.length > 0 && items.every((item) => checkedKeys?.has(getKey(item)));
  const someChecked = selectable && !allChecked && items.some((item) => checkedKeys?.has(getKey(item)));

  return (
    <table aria-label={ariaLabel} className={clsx("w-full border-separate border-spacing-0", className)}>
      <thead>
        <tr>
          {selectable ? (
            <th
              scope="col"
              className="sticky top-0 z-[1] bg-panel w-10 px-3 h-[36px] border-b border-line text-left"
            >
              <Checkbox
                checked={allChecked}
                indeterminate={someChecked}
                onChange={() => onToggleAll?.()}
                aria-label="Select all rows"
              />
            </th>
          ) : null}
          {columns.map((col) => (
            <th
              key={col.key}
              scope="col"
              className={clsx(
                "sticky top-0 z-[1] bg-panel font-mono text-[10.5px] font-medium tracking-[0.1em] uppercase text-fg-3 px-3 h-[36px] border-b border-line whitespace-nowrap",
                col.align === "right" ? "text-right" : "text-left",
                col.widthClass,
              )}
            >
              {col.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {items.map((item) => {
          const key = getKey(item);
          const selected = selectedKey === key;
          const checked = checkedKeys?.has(key) ?? false;
          return (
            <tr
              key={key}
              aria-selected={selected}
              onClick={onSelect ? () => onSelect(item) : undefined}
              onDoubleClick={onDoubleClick ? () => onDoubleClick(item) : undefined}
              className={clsx(
                "transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)]",
                onSelect && "cursor-pointer",
                selected ? "bg-gold-soft" : "hover:bg-hover",
              )}
            >
              {selectable ? (
                <td
                  className="px-3 h-[50px] border-b border-line"
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <Checkbox
                    checked={checked}
                    onChange={() => onToggleCheck?.(key)}
                    aria-label={`Select row ${key}`}
                  />
                </td>
              ) : null}
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={clsx(
                    "px-3 h-[50px] border-b border-line text-[13px] text-fg",
                    col.align === "right" ? "text-right tabular-nums" : "text-left",
                  )}
                >
                  {col.render(item)}
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
