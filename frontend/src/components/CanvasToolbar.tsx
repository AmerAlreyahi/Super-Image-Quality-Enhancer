import { Panel, useReactFlow, useViewport } from "@xyflow/react";
import { clsx } from "clsx";
import { Grid2x2, LayoutGrid, Map as MapIcon, Maximize2, Minus, Plus } from "lucide-react";
import { toast } from "@/components/ui/Toast";

interface CanvasToolbarProps {
  snap: boolean;
  onToggleSnap: () => void;
  minimap: boolean;
  onToggleMinimap: () => void;
  onAutoLayout: () => void;
}

const BTN =
  "grid size-7 place-items-center rounded-lg text-fg-2 transition hover:bg-panel-2 hover:text-fg active:scale-95 [&_svg]:size-3.5";

/** Floating bottom-center control bar for zoom, fit, topological tidy-up, snap grid, and minimap. */
export function CanvasToolbar({
  snap,
  onToggleSnap,
  minimap,
  onToggleMinimap,
  onAutoLayout,
}: CanvasToolbarProps) {
  const flow = useReactFlow();
  const { zoom } = useViewport();

  const handleTidy = () => {
    onAutoLayout();
    requestAnimationFrame(() => {
      void flow.fitView({ padding: 0.16, maxZoom: 1.05, duration: 220 });
    });
    toast("Layout tidied", "ok");
  };

  return (
    <Panel position="bottom-center" className="!mb-3">
      <div
        role="toolbar"
        aria-label="Canvas controls"
        className="flex items-center gap-0.5 rounded-xl border border-line/80 bg-panel/92 p-1 shadow-float backdrop-blur-md"
      >
        <button
          type="button"
          className={BTN}
          onClick={() => void flow.zoomOut({ duration: 150 })}
          aria-label="Zoom out"
          title="Zoom out"
        >
          <Minus />
        </button>
        <button
          type="button"
          className="h-7 min-w-[46px] rounded-lg px-1.5 font-mono text-[11px] text-fg-2 tabular-nums transition hover:bg-panel-2 hover:text-fg"
          onClick={() => void flow.zoomTo(1, { duration: 180 })}
          title="Reset zoom to 100%"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          className={BTN}
          onClick={() => void flow.zoomIn({ duration: 150 })}
          aria-label="Zoom in"
          title="Zoom in"
        >
          <Plus />
        </button>
        <span aria-hidden="true" className="mx-1 h-4 w-px bg-line" />
        <button
          type="button"
          className={BTN}
          onClick={() => void flow.fitView({ padding: 0.16, maxZoom: 1.05, duration: 220 })}
          aria-label="Fit view"
          title="Fit all blocks in view"
        >
          <Maximize2 />
        </button>
        <button
          type="button"
          className={clsx(
            "flex h-7 items-center gap-1.5 rounded-lg px-2 text-[11.5px] font-medium text-fg-2 transition hover:bg-panel-2 hover:text-fg active:scale-95 [&_svg]:size-3.5",
          )}
          onClick={handleTidy}
          aria-label="Tidy layout"
          title="Auto-arrange blocks left to right"
        >
          <LayoutGrid />
          <span className="max-sm:hidden">Tidy</span>
        </button>
        <span aria-hidden="true" className="mx-1 h-4 w-px bg-line" />
        <button
          type="button"
          className={clsx(
            "grid size-7 place-items-center rounded-lg transition active:scale-95 [&_svg]:size-3.5",
            snap ? "bg-cyan-soft text-cyan" : "text-fg-2 hover:bg-panel-2 hover:text-fg",
          )}
          onClick={onToggleSnap}
          aria-pressed={snap}
          aria-label="Snap to grid"
          title="Snap blocks to 16 px grid"
        >
          <Grid2x2 />
        </button>
        <button
          type="button"
          className={clsx(
            "grid size-7 place-items-center rounded-lg transition active:scale-95 max-sm:hidden [&_svg]:size-3.5",
            minimap ? "bg-cyan-soft text-cyan" : "text-fg-2 hover:bg-panel-2 hover:text-fg",
          )}
          onClick={onToggleMinimap}
          aria-pressed={minimap}
          aria-label="Toggle minimap"
          title="Show or hide overview minimap"
        >
          <MapIcon />
        </button>
      </div>
    </Panel>
  );
}
