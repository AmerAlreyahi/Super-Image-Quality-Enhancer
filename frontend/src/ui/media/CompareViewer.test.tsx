import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CompareViewer } from "./CompareViewer";
import { EraseOverlay } from "./EraseOverlay";

describe("CompareViewer", () => {
  it("switches between Split, Side by side, and What changed modes", () => {
    render(<CompareViewer beforeUrl="/before.png" afterUrl="/after.png" afterLabel="Result ×4" />);

    // Default split mode shows divider slider and both corner labels
    expect(screen.getByRole("slider", { name: "Move the divider" })).toBeInTheDocument();
    expect(screen.getByText("Original")).toBeInTheDocument();
    expect(screen.getByText("Result ×4")).toBeInTheDocument();

    // Switch to Side by side: slider hides
    fireEvent.click(screen.getByRole("radio", { name: "Side by side" }));
    expect(screen.queryByRole("slider", { name: "Move the divider" })).toBeNull();
    expect(screen.getByText("Result ×4")).toBeInTheDocument();

    // Switch to What changed
    fireEvent.click(screen.getByRole("radio", { name: "What changed" }));
    expect(screen.getByText("Bright = changed most.")).toBeInTheDocument();
  });

  it("handles zoom controls and filmstrip selection/add", () => {
    const onSelect = vi.fn();
    const onAdd = vi.fn();
    render(
      <CompareViewer
        beforeUrl="/before.png"
        filmstrip={[
          { id: "a", name: "harbour.jpg", src: "/a.jpg", selected: true },
          { id: "b", name: "lake.jpg", src: "/b.jpg" },
        ]}
        onSelectFilmstrip={onSelect}
        onAddImage={onAdd}
      />,
    );

    expect(screen.getByText("100%")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(screen.getByText("125%")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    expect(screen.getByText("100%")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "lake.jpg" }));
    expect(onSelect).toHaveBeenCalledWith("b");
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it("renders empty state when no image is loaded", () => {
    render(<CompareViewer />);
    expect(screen.getByText("No image loaded")).toBeInTheDocument();
  });
});

describe("EraseOverlay", () => {
  it("records pointer strokes and invokes undo/clear", () => {
    const onAddStroke = vi.fn();
    const onUndo = vi.fn();
    const onClear = vi.fn();
    render(
      <EraseOverlay
        aspectWidth={800}
        aspectHeight={600}
        strokes={[{ radius: 0.03, points: [[0.1, 0.1]] }]}
        brushRadius={0.04}
        onAddStroke={onAddStroke}
        onUndo={onUndo}
        onClear={onClear}
      />,
    );

    const canvas = screen.getByLabelText("Erase mask canvas");
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 20, clientY: 20 });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 40, clientY: 40 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 40, clientY: 40 });
    expect(onAddStroke).toHaveBeenCalledTimes(1);
    expect(onAddStroke.mock.calls[0]?.[0].radius).toBe(0.04);

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});
