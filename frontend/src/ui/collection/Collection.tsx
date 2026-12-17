import { clsx } from "clsx";
import type { ReactNode } from "react";
import type { StatusKey } from "../status";
import type { CollectionViewMode } from "../ViewSwitcher";
import { BoardColumn } from "./BoardColumn";
import { DataTable, type DataTableColumn } from "./DataTable";

export interface CollectionBoardColumn {
  key: string;
  status: StatusKey;
  label?: string;
  emptyText?: string;
}

export interface CollectionProps<T> {
  view: CollectionViewMode;
  items: ReadonlyArray<T>;
  getKey: (item: T) => string;
  selectedKey?: string | null;
  onSelect?: (item: T) => void;
  onDoubleClick?: (item: T) => void;
  columns?: ReadonlyArray<DataTableColumn<T>>;
  renderListRow?: (item: T, selected: boolean) => ReactNode;
  renderGridCard?: (item: T, selected: boolean) => ReactNode;
  boardColumns?: ReadonlyArray<CollectionBoardColumn>;
  getBoardGroup?: (item: T) => string;
  renderBoardCard?: (item: T, selected: boolean) => ReactNode;
  selectable?: boolean;
  checkedKeys?: ReadonlySet<string>;
  onToggleCheck?: (key: string) => void;
  onToggleAll?: () => void;
  empty?: ReactNode;
  "aria-label"?: string;
  className?: string;
}

/** Unified collection renderer switching cleanly across table, list, grid, and board views. */
export function Collection<T>({
  view,
  items,
  getKey,
  selectedKey,
  onSelect,
  onDoubleClick,
  columns,
  renderListRow,
  renderGridCard,
  boardColumns,
  getBoardGroup,
  renderBoardCard,
  selectable = false,
  checkedKeys,
  onToggleCheck,
  onToggleAll,
  empty,
  "aria-label": ariaLabel = "Collection",
  className,
}: CollectionProps<T>) {
  if (view !== "board" && items.length === 0 && empty) {
    return <>{empty}</>;
  }

  if (view === "table" && columns) {
    return (
      <DataTable
        items={items}
        columns={columns}
        getKey={getKey}
        selectedKey={selectedKey}
        onSelect={onSelect}
        onDoubleClick={onDoubleClick}
        selectable={selectable}
        checkedKeys={checkedKeys}
        onToggleCheck={onToggleCheck}
        onToggleAll={onToggleAll}
        empty={empty}
        aria-label={ariaLabel}
        className={className}
      />
    );
  }

  if (view === "list" && renderListRow) {
    return (
      <div className={clsx("p-1.5 flex flex-col gap-0.5", className)}>
        {items.map((item) => {
          const key = getKey(item);
          return <div key={key}>{renderListRow(item, selectedKey === key)}</div>;
        })}
      </div>
    );
  }

  if (view === "grid" && renderGridCard) {
    return (
      <div
        className={clsx(
          "p-3.5 grid grid-cols-4 max-[1100px]:grid-cols-3 max-[820px]:grid-cols-2 gap-3",
          className,
        )}
      >
        {items.map((item) => {
          const key = getKey(item);
          return <div key={key}>{renderGridCard(item, selectedKey === key)}</div>;
        })}
      </div>
    );
  }

  if (view === "board" && boardColumns && getBoardGroup) {
    const cardRenderer = renderBoardCard ?? renderGridCard;
    if (!cardRenderer) return null;

    return (
      <div
        className={clsx("h-full box-border p-3.5 grid gap-3.5 overflow-x-auto", className)}
        style={{
          gridTemplateColumns: `repeat(${boardColumns.length}, minmax(220px, 1fr))`,
        }}
      >
        {boardColumns.map((col) => {
          const groupItems = items.filter((item) => getBoardGroup(item) === col.key);
          return (
            <BoardColumn
              key={col.key}
              status={col.status}
              label={col.label}
              count={groupItems.length}
              emptyText={col.emptyText}
            >
              {groupItems.map((item) => {
                const key = getKey(item);
                return <div key={key}>{cardRenderer(item, selectedKey === key)}</div>;
              })}
            </BoardColumn>
          );
        })}
      </div>
    );
  }

  return null;
}
