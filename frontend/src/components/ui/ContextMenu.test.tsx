import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ContextMenuHost, openContextMenu, useContextMenu } from "./ContextMenu";

describe("ContextMenu", () => {
  afterEach(() => {
    useContextMenu.getState().close();
  });

  it("opens on right click, triggers enabled actions, skips disabled ones, and closes on Escape", () => {
    const onInspect = vi.fn();
    const onDelete = vi.fn();
    render(
      <>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: test trigger surface for contextmenu */}
        <div
          data-testid="target"
          onContextMenu={(e) =>
            openContextMenu(e, [
              { id: "inspect", label: "Inspect block", onSelect: onInspect },
              { id: "del", label: "Delete block", disabled: true, danger: true, onSelect: onDelete },
            ])
          }
        />
        <ContextMenuHost />
      </>,
    );

    const target = screen.getByTestId("target");
    const notCancelled = fireEvent.contextMenu(target, { clientX: 120, clientY: 80 });
    expect(notCancelled).toBe(false);

    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete block" }));
    expect(onDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("menuitem", { name: "Inspect block" }));
    expect(onInspect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.contextMenu(target, { clientX: 40, clientY: 40 });
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
