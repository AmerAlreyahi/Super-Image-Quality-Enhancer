import "@xyflow/react/dist/base.css";
import {
  applyNodeChanges,
  type Connection,
  ConnectionLineType,
  type Edge,
  type EdgeChange,
  MiniMap,
  type NodeChange,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import { AlertTriangle } from "lucide-react";
import { type DragEvent, useCallback, useEffect, useMemo, useState } from "react";
import { CanvasToolbar } from "@/components/CanvasToolbar";
import type { FlowDocument, FlowNodeType } from "@/lib/api/client";
import { autoLayoutNodes } from "@/lib/autoLayout";
import { Block } from "./Block";
import {
  type BlockNode,
  connectionProblem,
  DRAG_TYPE,
  edgeId,
  fromCanvas,
  type SummaryContext,
  toCanvas,
} from "./graph";

const NODE_TYPES = { block: Block };
const SNAP_GRID: [number, number] = [16, 16];

interface CanvasProps {
  doc: FlowDocument;
  specs: Map<string, FlowNodeType>;
  problems: Map<string, string[]>;
  counts?: Map<string, number>;
  live: boolean;
  selected: string | null;
  ctx: SummaryContext;
  onChange: (doc: FlowDocument) => void;
  onSelect: (id: string | null) => void;
  onDropBlock: (type: string, position: { x: number; y: number }) => void;
}

function CanvasInner({
  doc,
  specs,
  problems,
  counts,
  live,
  selected,
  ctx,
  onChange,
  onSelect,
  onDropBlock,
}: CanvasProps) {
  const flow = useReactFlow();
  const [notice, setNotice] = useState<string | null>(null);
  const [snap, setSnap] = useState(true);
  const [minimap, setMinimap] = useState(false);

  const { nodes, edges } = useMemo(
    () => toCanvas(doc, specs, { problems, counts, selected, ctx }),
    [doc, specs, problems, counts, selected, ctx],
  );
  const styledEdges = useMemo<Edge[]>(
    () =>
      edges.map((e) => ({
        ...e,
        animated: live,
        className: live ? "flow-edge-live" : "flow-edge",
        labelBgPadding: [6, 3] as [number, number],
        labelBgBorderRadius: 6,
      })),
    [edges, live],
  );

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  const onNodesChange = useCallback(
    (changes: NodeChange<BlockNode>[]) => {
      let touched = false;
      for (const change of changes) {
        if (change.type === "select") {
          if (change.selected) onSelect(change.id);
          else if (change.id === selected) onSelect(null);
        }
        if (change.type === "position" || change.type === "remove") touched = true;
      }
      if (!touched) return;
      const removed = new Set(changes.filter((c) => c.type === "remove").map((c) => c.id));
      const next = applyNodeChanges(
        changes.filter((c) => c.type !== "select"),
        nodes,
      );
      const keptEdges = edges.filter((e) => !removed.has(e.source) && !removed.has(e.target));
      onChange(fromCanvas(next, keptEdges));
      if (selected && removed.has(selected)) onSelect(null);
    },
    [nodes, edges, onChange, onSelect, selected],
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      const removed = new Set(changes.filter((c) => c.type === "remove").map((c) => c.id));
      if (removed.size === 0) return;
      onChange({ ...doc, edges: (doc.edges ?? []).filter((e) => !removed.has(edgeId(e))) });
    },
    [doc, onChange],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      const problem = connectionProblem(connection, doc, specs);
      if (problem) {
        setNotice(problem);
        return;
      }
      onChange({
        ...doc,
        edges: [
          ...(doc.edges ?? []),
          { source: connection.source, target: connection.target, port: connection.sourceHandle ?? "out" },
        ],
      });
    },
    [doc, specs, onChange],
  );

  const isValidConnection = useCallback(
    (connection: Connection | Edge) => connectionProblem(connection, doc, specs) === null,
    [doc, specs],
  );

  const handleAutoLayout = useCallback(() => {
    const docNodes = doc.nodes ?? [];
    const layout = autoLayoutNodes(docNodes, doc.edges ?? [], { columnGap: 280, rowGap: 144 });
    onChange({
      ...doc,
      nodes: docNodes.map((n) => ({ ...n, position: layout.get(n.id) ?? n.position ?? { x: 48, y: 192 } })),
    });
  }, [doc, onChange]);

  const onDrop = (event: DragEvent) => {
    const type = event.dataTransfer.getData(DRAG_TYPE);
    if (!type) return;
    event.preventDefault();
    const position = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
    onDropBlock(type, {
      x: Math.round((position.x - 110) / 16) * 16,
      y: Math.round((position.y - 24) / 16) * 16,
    });
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a drop target only; the palette's buttons add blocks from the keyboard
    <div
      className="flow-canvas relative h-full min-h-0"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(DRAG_TYPE)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }
      }}
      onDrop={onDrop}
    >
      <ReactFlow<BlockNode>
        nodes={nodes}
        edges={styledEdges}
        nodeTypes={NODE_TYPES}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        isValidConnection={isValidConnection}
        onPaneClick={() => onSelect(null)}
        deleteKeyCode={["Delete", "Backspace"]}
        connectionLineType={ConnectionLineType.SmoothStep}
        snapToGrid={snap}
        snapGrid={SNAP_GRID}
        elevateEdgesOnSelect
        fitView
        fitViewOptions={{ padding: 0.14, maxZoom: 1.05 }}
        minZoom={0.25}
        maxZoom={1.75}
        proOptions={{ hideAttribution: true }}
        aria-label="Flow canvas"
      >
        <CanvasToolbar
          snap={snap}
          onToggleSnap={() => setSnap((v) => !v)}
          minimap={minimap}
          onToggleMinimap={() => setMinimap((v) => !v)}
          onAutoLayout={handleAutoLayout}
        />
        {minimap && (
          <MiniMap
            pannable
            zoomable
            position="bottom-right"
            bgColor="var(--panel)"
            maskColor="var(--overlay)"
            nodeColor={(n) => {
              const data = (n as BlockNode).data;
              if (data?.problems?.length) return "var(--err)";
              if (data?.spec?.ai) return "var(--gold)";
              return "var(--cyan)";
            }}
          />
        )}
      </ReactFlow>
      {notice && (
        <div
          role="status"
          className="pointer-events-none absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-xl border border-warn/45 bg-panel/95 px-3 py-1.5 text-[12px] text-warn shadow-float backdrop-blur-md"
        >
          <AlertTriangle className="size-3.5" aria-hidden="true" />
          {notice}
        </div>
      )}
    </div>
  );
}

export function Canvas(props: CanvasProps) {
  return (
    <ReactFlowProvider>
      <CanvasInner {...props} />
    </ReactFlowProvider>
  );
}
