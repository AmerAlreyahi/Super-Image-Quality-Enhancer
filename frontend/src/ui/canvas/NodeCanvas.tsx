import "@xyflow/react/dist/base.css";
import {
  Background,
  BackgroundVariant,
  type Connection,
  type Edge,
  type EdgeTypes,
  MiniMap,
  type Node,
  type NodeTypes,
  type OnEdgesChange,
  type OnNodesChange,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewport,
} from "@xyflow/react";
import { clsx } from "clsx";
import type { DragEvent, MouseEvent, ReactNode } from "react";
import { IconButton } from "../IconButton";
import { Icon } from "../icons";
import { FloatingSeparator, FloatingToolbar } from "../layout/Floating";
import { ZoomControl } from "./ZoomControl";

export interface NodeCanvasCheckStatus {
  ok: boolean;
  label: string;
  detail?: string;
}

export interface NodeCanvasProps<N extends Node = Node, E extends Edge = Edge> {
  nodes: N[];
  edges: E[];
  onNodesChange?: OnNodesChange<N>;
  onEdgesChange?: OnEdgesChange<E>;
  onConnect?: (connection: Connection) => void;
  onNodeClick?: (event: MouseEvent, node: N) => void;
  onPaneClick?: (event: MouseEvent) => void;
  onDrop?: (event: DragEvent<HTMLDivElement>) => void;
  onDragOver?: (event: DragEvent<HTMLDivElement>) => void;
  nodeTypes?: NodeTypes;
  edgeTypes?: EdgeTypes;
  palette?: ReactNode;
  paletteOpen?: boolean;
  inspector?: ReactNode;
  inspectorOpen?: boolean;
  onToggleInspector?: () => void;
  onUndo?: () => void;
  canUndo?: boolean;
  onRedo?: () => void;
  canRedo?: boolean;
  onTidy?: () => void;
  checkStatus?: NodeCanvasCheckStatus;
  toolbarExtra?: ReactNode;
  showMinimap?: boolean;
  "aria-label"?: string;
  className?: string;
}

function NodeCanvasInner<N extends Node, E extends Edge>({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onNodeClick,
  onPaneClick,
  onDrop,
  onDragOver,
  nodeTypes,
  edgeTypes,
  palette,
  paletteOpen = false,
  inspector,
  inspectorOpen = false,
  onToggleInspector,
  onUndo,
  canUndo = false,
  onRedo,
  canRedo = false,
  onTidy,
  checkStatus,
  toolbarExtra,
  showMinimap = true,
  "aria-label": ariaLabel = "Canvas",
  className,
}: NodeCanvasProps<N, E>) {
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  const { zoom } = useViewport();

  return (
    <section
      aria-label={ariaLabel}
      className={clsx("flow-canvas relative flex-1 min-h-0 min-w-0 overflow-hidden bg-sunk", className)}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeClick={onNodeClick}
        onPaneClick={onPaneClick}
        onDrop={onDrop}
        onDragOver={onDragOver}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        fitView
        minZoom={0.25}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="var(--line-2)" />

        {showMinimap ? (
          <MiniMap
            pannable
            zoomable
            bgColor="var(--panel)"
            maskColor="var(--scrim)"
            nodeColor="var(--fg-3)"
            style={{
              right: inspectorOpen ? 324 : 12,
              bottom: 12,
              width: 160,
              height: 108,
            }}
          />
        ) : null}
      </ReactFlow>

      {/* Top-center floating toolbar */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10">
        <FloatingToolbar>
          {onUndo ? (
            <IconButton
              size="sm"
              variant="ghost"
              aria-label="Undo"
              title="Undo"
              disabled={!canUndo}
              onClick={onUndo}
            >
              <Icon name="undo" size={16} />
            </IconButton>
          ) : null}
          {onRedo ? (
            <IconButton
              size="sm"
              variant="ghost"
              aria-label="Redo"
              title="Redo"
              disabled={!canRedo}
              onClick={onRedo}
            >
              <Icon name="redo" size={16} />
            </IconButton>
          ) : null}
          {onUndo || onRedo ? <FloatingSeparator /> : null}

          {onTidy ? (
            <IconButton
              size="sm"
              variant="ghost"
              aria-label="Tidy the layout"
              title="Tidy the layout"
              onClick={onTidy}
            >
              <Icon name="tidy" size={16} />
            </IconButton>
          ) : null}
          <IconButton
            size="sm"
            variant="ghost"
            aria-label="Fit to screen"
            title="Fit to screen"
            onClick={() => void fitView({ duration: 200 })}
          >
            <Icon name="fit" size={16} />
          </IconButton>

          {checkStatus ? (
            <>
              <FloatingSeparator />
              <span
                className={clsx(
                  "flex items-center gap-1.5 px-2 text-[12px] whitespace-nowrap",
                  checkStatus.ok ? "text-good" : "text-bad",
                )}
              >
                <Icon name={checkStatus.ok ? "check" : "warning"} size={12} strokeWidth={2.5} />
                <span>{checkStatus.label}</span>
              </span>
              {checkStatus.detail ? (
                <span className="px-2 font-mono text-[11px] text-fg-3 whitespace-nowrap">
                  {checkStatus.detail}
                </span>
              ) : null}
            </>
          ) : null}

          {toolbarExtra}

          {onToggleInspector ? (
            <>
              <FloatingSeparator />
              <IconButton
                size="sm"
                variant="ghost"
                pressed={inspectorOpen}
                aria-label="Show the inspector"
                title="Inspector"
                onClick={onToggleInspector}
              >
                <Icon name="side-panel" size={16} />
              </IconButton>
            </>
          ) : null}
        </FloatingToolbar>
      </div>

      {/* Left floating palette slot */}
      {palette ? (
        <div className={clsx("absolute left-3 top-3 z-10 flex flex-col", paletteOpen && "bottom-3")}>
          {palette}
        </div>
      ) : null}

      {/* Bottom-left floating zoom control */}
      <ZoomControl
        zoom={zoom}
        onZoomIn={() => void zoomIn({ duration: 150 })}
        onZoomOut={() => void zoomOut({ duration: 150 })}
        onReset={() => void fitView({ duration: 200 })}
        paletteOpen={paletteOpen}
      />

      {/* Right floating inspector slot */}
      {inspector && inspectorOpen ? (
        <div className="absolute right-3 top-3 bottom-3 z-10 flex flex-col">{inspector}</div>
      ) : null}
    </section>
  );
}

/** Shared full-bleed React Flow canvas shell for Flows and the Forge Model designer. */
export function NodeCanvas<N extends Node = Node, E extends Edge = Edge>(props: NodeCanvasProps<N, E>) {
  return (
    <ReactFlowProvider>
      <NodeCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
