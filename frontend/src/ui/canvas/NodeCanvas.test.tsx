import { fireEvent, render, screen } from "@testing-library/react";
import { ReactFlowProvider } from "@xyflow/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { Inspector } from "./Inspector";
import { NodeCanvas } from "./NodeCanvas";
import { type FlowCanvasNode, FlowNode } from "./nodes/FlowNode";
import { type ModelCanvasNode, ModelNode } from "./nodes/ModelNode";
import { Palette, type PaletteGroup } from "./Palette";

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

const PALETTE_GROUPS: PaletteGroup[] = [
  {
    id: "ai",
    label: "AI",
    icon: "sparkles",
    ai: true,
    items: [{ id: "upscale", label: "Upscale", note: "More pixels, more detail" }],
  },
  {
    id: "edit",
    label: "Edit",
    icon: "edit",
    items: [{ id: "resize", label: "Resize", note: "Scale longest edge" }],
  },
];

describe("Canvas kit (Palette, Inspector, FlowNode, ModelNode, NodeCanvas)", () => {
  it("toggles Palette between collapsed rail and searchable expanded panel", () => {
    const onToggle = vi.fn();
    const onAdd = vi.fn();
    const { rerender } = render(
      <Palette open={false} onToggle={onToggle} groups={PALETTE_GROUPS} onAddItem={onAdd} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Open the blocks panel" }));
    expect(onToggle).toHaveBeenCalledTimes(1);

    rerender(<Palette open onToggle={onToggle} groups={PALETTE_GROUPS} onAddItem={onAdd} />);
    const search = screen.getByRole("searchbox", { name: "Find a block" });
    fireEvent.change(search, { target: { value: "resize" } });
    expect(screen.queryByText("Upscale")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Resize/ }));
    expect(onAdd).toHaveBeenCalledWith(PALETTE_GROUPS[1]?.items[0]);
  });

  it("renders Inspector with tabs and closes via close button", () => {
    const onClose = vi.fn();
    const onTabChange = vi.fn();
    render(
      <Inspector
        open
        onClose={onClose}
        tabs={[
          { id: "block", label: "Block" },
          { id: "runs", label: "Runs" },
        ]}
        activeTab="block"
        onTabChange={onTabChange}
      >
        <div>Body content</div>
      </Inspector>,
    );

    expect(screen.getByRole("tab", { name: "Block" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("tab", { name: "Runs" }));
    expect(onTabChange).toHaveBeenCalledWith("runs");
    fireEvent.click(screen.getByRole("button", { name: "Close the inspector" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders FlowNode and ModelNode inside ReactFlowProvider", () => {
    const flowNodeProps = {
      id: "n1",
      type: "flow" as const,
      data: {
        kind: "AI · Upscale",
        title: "Real-ESRGAN x4plus",
        ai: true,
        status: "ready" as const,
        rows: [{ label: "Scale", value: "×4" }],
        outputs: [
          { id: "yes", label: "yes" },
          { id: "no", label: "no" },
        ],
      },
      selected: true,
      dragging: false,
      zIndex: 0,
      isConnectable: true,
      positionAbsoluteX: 0,
      positionAbsoluteY: 0,
      draggable: true,
      deletable: true,
      selectable: true,
    } satisfies Parameters<typeof FlowNode>[0];

    const modelNodeProps = {
      id: "m1",
      type: "model" as const,
      data: {
        category: "block" as const,
        title: "Residual blocks",
        detail: "8 blocks · residual scale 0.1",
        outputShape: "64 × H × W",
      },
      selected: false,
      dragging: false,
      zIndex: 0,
      isConnectable: true,
      positionAbsoluteX: 0,
      positionAbsoluteY: 0,
      draggable: true,
      deletable: true,
      selectable: true,
    } satisfies Parameters<typeof ModelNode>[0];

    render(
      <ReactFlowProvider>
        <FlowNode {...flowNodeProps} />
        <ModelNode {...modelNodeProps} />
      </ReactFlowProvider>,
    );

    expect(screen.getByText("Real-ESRGAN x4plus")).toBeInTheDocument();
    expect(screen.getByText("yes")).toBeInTheDocument();
    expect(screen.getByText("no")).toBeInTheDocument();
    expect(screen.getByText("Residual blocks")).toBeInTheDocument();
    expect(screen.getByText("64 × H × W")).toBeInTheDocument();
  });

  it("renders NodeCanvas toolbar, zoom controls, and slots", () => {
    const nodes: FlowCanvasNode[] = [];
    const modelNodes: ModelCanvasNode[] = [];
    void modelNodes;
    render(
      <NodeCanvas
        nodes={nodes}
        edges={[]}
        onUndo={vi.fn()}
        onRedo={vi.fn()}
        onTidy={vi.fn()}
        onToggleInspector={vi.fn()}
        checkStatus={{ ok: true, label: "Check passed" }}
        palette={<Palette open={false} onToggle={vi.fn()} groups={PALETTE_GROUPS} />}
        inspector={
          <Inspector open onClose={vi.fn()} eyebrow="Selected block" meta="64 × H × W">
            <div>Inspector body</div>
          </Inspector>
        }
        inspectorOpen
      />,
    );

    expect(screen.getByRole("toolbar", { name: "Canvas tools" })).toBeInTheDocument();
    expect(screen.getByText("Check passed")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Zoom" })).toBeInTheDocument();
    expect(screen.getByText("Inspector body")).toBeInTheDocument();
  });
});
