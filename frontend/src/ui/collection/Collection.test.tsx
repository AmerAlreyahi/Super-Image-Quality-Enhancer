import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EmptyState } from "../EmptyState";
import type { StatusKey } from "../status";
import type { CollectionViewMode } from "../ViewSwitcher";
import { Collection, type CollectionBoardColumn } from "./Collection";
import type { DataTableColumn } from "./DataTable";
import { GridCard } from "./GridCard";
import { ListRow } from "./ListRow";

interface SampleItem {
  id: string;
  name: string;
  status: StatusKey;
  group: "waiting" | "running" | "done" | "failed";
}

const ITEMS: SampleItem[] = [
  { id: "1", name: "harbour-dusk_x4.png", status: "running", group: "running" },
  { id: "2", name: "lake-morning_x4.png", status: "finished", group: "done" },
];

const COLUMNS: DataTableColumn<SampleItem>[] = [
  { key: "name", header: "Result", render: (item) => item.name },
  { key: "status", header: "Status", render: (item) => item.status },
];

const BOARD_COLS: CollectionBoardColumn[] = [
  { key: "waiting", status: "waiting" },
  { key: "running", status: "running" },
  { key: "done", status: "finished" },
  { key: "failed", status: "failed" },
];

function renderCollection(view: CollectionViewMode, onSelect = vi.fn(), items = ITEMS) {
  return render(
    <Collection
      view={view}
      items={items}
      getKey={(item) => item.id}
      selectedKey="1"
      onSelect={onSelect}
      columns={COLUMNS}
      renderListRow={(item, selected) => (
        <ListRow title={item.name} selected={selected} onClick={() => onSelect(item)} />
      )}
      renderGridCard={(item, selected) => (
        <GridCard title={item.name} selected={selected} onClick={() => onSelect(item)} />
      )}
      boardColumns={BOARD_COLS}
      getBoardGroup={(item) => item.group}
      empty={<EmptyState title="No results" description="Run an enhancement to see results." />}
    />,
  );
}

describe("Collection", () => {
  it("renders table, list, grid, and board views from the same dataset", () => {
    const onSelect = vi.fn();
    const { rerender } = renderCollection("table", onSelect);
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByText("harbour-dusk_x4.png")).toBeInTheDocument();
    fireEvent.click(screen.getByText("lake-morning_x4.png"));
    expect(onSelect).toHaveBeenCalledWith(ITEMS[1]);

    rerender(
      <Collection
        view="list"
        items={ITEMS}
        getKey={(item) => item.id}
        selectedKey="1"
        onSelect={onSelect}
        columns={COLUMNS}
        renderListRow={(item, selected) => (
          <ListRow title={item.name} selected={selected} onClick={() => onSelect(item)} />
        )}
      />,
    );
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("button", { name: "harbour-dusk_x4.png" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    rerender(
      <Collection
        view="grid"
        items={ITEMS}
        getKey={(item) => item.id}
        selectedKey="2"
        onSelect={onSelect}
        renderGridCard={(item, selected) => (
          <GridCard title={item.name} selected={selected} onClick={() => onSelect(item)} />
        )}
      />,
    );
    expect(screen.getByRole("button", { name: "lake-morning_x4.png" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    rerender(
      <Collection
        view="board"
        items={ITEMS}
        getKey={(item) => item.id}
        selectedKey="1"
        onSelect={onSelect}
        renderGridCard={(item, selected) => (
          <GridCard title={item.name} selected={selected} onClick={() => onSelect(item)} />
        )}
        boardColumns={BOARD_COLS}
        getBoardGroup={(item) => item.group}
      />,
    );
    expect(screen.getAllByText("Nothing here")).toHaveLength(2);
    expect(screen.getByText("harbour-dusk_x4.png")).toBeInTheDocument();
  });

  it("renders empty state for non-board views when items is empty", () => {
    renderCollection("table", vi.fn(), []);
    expect(screen.getByText("No results")).toBeInTheDocument();
  });
});
