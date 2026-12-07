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
import {
  AlertTriangle,
  Copy,
  LayoutGrid,
  Maximize2,
  Plus,
  SlidersHorizontal,
  Trash2,
  Unlink,
} from "lucide-react";
import {
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { CanvasToolbar } from "@/components/CanvasToolbar";
import { openContextMenu } from "@/components/ui/ContextMenu";
import type { ForgeAnalysis, ForgeBlockType, ForgeGraph } from "@/lib/api/client";
import { autoLayoutNodes } from "@/lib/autoLayout";
import { useUi } from "@/lib/ui-store";
import { Block } from "./Block";
import {
  type BlockNode,
  COLUMN,
  connectionProblem,
  DRAG_TYPE,
  edgeId,
  fromCanvas,
  newBlockId,
  toCanvas,
} from "./graph";

const FORGE_QUICK_ADD = ["conv", "res", "rdb", "attention", "add", "concat", "d2s"];

const NODE_TYPES = { block: Block };
const SNAP_GRID: [number, number] = [16, 16];

interface CanvasProps {
  graph: ForgeGraph;
  specs: Map<string, ForgeBlockType>;
  analysis: ForgeAnalysis | undefined;
  selected: string | null;
  onChange: (graph: ForgeGraph) => void;
  onSelect: (id: string | null) => void;
  onDropBlock: (type: string, position: { x: number; y: number }) => void;
}

function CanvasInner({ graph, specs, analysis, selected, onChange, onSelect, onDropBlock }: CanvasProps) {
  const flow = useReactFlow();
  const [notice, setNotice] = useState<string | null>(null);
  const [snap, setSnap] = useState(() => useUi.getState().defaultSnap);
  const [minimap, setMinimap] = useState(() => useUi.getState().defaultMinimap);

  const { nodes: derivedNodes, edges } = useMemo(
    () => toCanvas(graph, specs, analysis, selected),
    [graph, specs, analysis, selected],
  );
  const [localNodes, setLocalNodes] = useState<BlockNode[]>(derivedNodes);
  const localNodesRef = useRef<BlockNode[]>(derivedNodes);
  localNodesRef.current = localNodes;
  const draggingRef = useRef(false);

  useEffect(() => {
    setLocalNodes((prev) => {
      const prevById = new Map(prev.map((n) => [n.id, n]));
      return derivedNodes.map((n) => {
        const cur = prevById.get(n.id);
        if (!cur) return n;
        return {
          ...n,
          measured: cur.measured,
          position: draggingRef.current ? cur.position : n.position,
          dragging: draggingRef.current ? cur.dragging : undefined,
        };
      });
    });
  }, [derivedNodes]);

  const styledEdges = useMemo<Edge[]>(
    () =>
      edges.map((e) => ({
        ...e,
        labelBgPadding: [6, 3] as [number, number],
        labelBgBorderRadius: 6,
      })),
    [edges],
  );

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  const onNodesChange = useCallback(
    (changes: NodeChange<BlockNode>[]) => {
      const wasDragging = draggingRef.current;
      let removedIds: Set<string> | null = null;
      let keyboardMove = false;
      for (const change of changes) {
        if (change.type === "select") {
          if (change.selected) onSelect(change.id);
          else if (change.id === selected) onSelect(null);
        } else if (change.type === "position") {
          if (change.dragging) draggingRef.current = true;
          else if (!wasDragging) keyboardMove = true;
        } else if (change.type === "remove") {
          removedIds ??= new Set();
          removedIds.add(change.id);
        }
      }

      const next = applyNodeChanges(changes, localNodesRef.current);
      localNodesRef.current = next;
      setLocalNodes(next);

      if (removedIds || keyboardMove) {
        onChange(fromCanvas(graph, next));
        if (selected && removedIds?.has(selected)) onSelect(null);
      }
    },
    [graph, onChange, onSelect, selected],
  );

  const onNodeDragStart = useCallback(() => {
    draggingRef.current = true;
  }, []);

  const onNodeDragStop = useCallback(
    (_event: unknown, _node: BlockNode, draggedNodes: BlockNode[]) => {
      draggingRef.current = false;
      const byId = new Map(draggedNodes.map((n) => [n.id, n]));
      const merged = localNodesRef.current.map((n) => byId.get(n.id) ?? n);
      localNodesRef.current = merged;
      setLocalNodes(merged);
      onChange(fromCanvas(graph, merged));
    },
    [graph, onChange],
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      const removed = new Set(changes.filter((c) => c.type === "remove").map((c) => c.id));
      if (removed.size === 0) return;
      onChange({ ...graph, links: (graph.links ?? []).filter((l) => !removed.has(edgeId(l))) });
    },
    [graph, onChange],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      const problem = connectionProblem(connection, graph, specs);
      if (problem) {
        setNotice(problem);
        return;
      }
      onChange({
        ...graph,
        links: [...(graph.links ?? []), { source: connection.source, target: connection.target }],
      });
    },
    [graph, specs, onChange],
  );

  const handleAutoLayout = useCallback(() => {
    const blocks = graph.blocks ?? [];
    const layout = autoLayoutNodes(blocks, graph.links ?? [], { columnGap: COLUMN, rowGap: 128 });
    onChange({
      ...graph,
      blocks: blocks.map((b) => ({ ...b, position: layout.get(b.id) ?? b.position ?? { x: 48, y: 192 } })),
    });
  }, [graph, onChange]);

  const onDrop = (event: DragEvent) => {
    const type = event.dataTransfer.getData(DRAG_TYPE);
    if (!type) return;
    event.preventDefault();
    const position = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
    onDropBlock(type, {
      x: Math.round((position.x - 108) / 16) * 16,
      y: Math.round((position.y - 24) / 16) * 16,
    });
  };

  const onNodeContextMenu = useCallback(
    (event: ReactMouseEvent, node: BlockNode) => {
      const blocks = graph.blocks ?? [];
      const links = graph.links ?? [];
      const isInput = node.data.block.type === "input";
      const hasLinks = links.some((l) => l.source === node.id || l.target === node.id);
      onSelect(node.id);
      openContextMenu(event, [
        {
          id: "inspect",
          label: "Inspect block",
          icon: <SlidersHorizontal />,
          onSelect: () => onSelect(node.id),
        },
        {
          id: "duplicate",
          label: "Duplicate block",
          icon: <Copy />,
          disabled: isInput,
          onSelect: () => {
            const id = newBlockId(
              node.data.block.type,
              blocks.map((b) => b.id),
            );
            const pos = { x: (node.position?.x ?? 0) + 32, y: (node.position?.y ?? 0) + 32 };
            onChange({
              ...graph,
              blocks: [...blocks, { ...structuredClone(node.data.block), id, position: pos }],
            });
            onSelect(id);
          },
        },
        {
          id: "disconnect",
          label: "Disconnect links",
          icon: <Unlink />,
          disabled: !hasLinks,
          onSelect: () => {
            onChange({ ...graph, links: links.filter((l) => l.source !== node.id && l.target !== node.id) });
          },
        },
        { type: "separator" },
        {
          id: "delete",
          label: "Delete block",
          icon: <Trash2 />,
          shortcut: "Del",
          danger: true,
          disabled: isInput,
          onSelect: () => {
            onChange({
              ...graph,
              blocks: blocks.filter((b) => b.id !== node.id),
              links: links.filter((l) => l.source !== node.id && l.target !== node.id),
            });
            if (selected === node.id) onSelect(null);
          },
        },
      ]);
    },
    [graph, onChange, onSelect, selected],
  );

  const onEdgeContextMenu = useCallback(
    (event: ReactMouseEvent, edge: Edge) => {
      openContextMenu(event, [
        {
          id: "delete-edge",
          label: "Delete link",
          icon: <Trash2 />,
          shortcut: "Del",
          danger: true,
          onSelect: () => {
            onChange({ ...graph, links: (graph.links ?? []).filter((l) => edgeId(l) !== edge.id) });
          },
        },
      ]);
    },
    [graph, onChange],
  );

  const onPaneContextMenu = useCallback(
    (event: MouseEvent | ReactMouseEvent) => {
      const pos = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
      const snapped = { x: Math.round((pos.x - 108) / 16) * 16, y: Math.round((pos.y - 24) / 16) * 16 };
      const quickBlocks = FORGE_QUICK_ADD.map((t) => specs.get(t)).filter((s): s is ForgeBlockType =>
        Boolean(s),
      );
      openContextMenu(event, [
        { type: "label", label: "Add block here" },
        ...quickBlocks.map((spec) => ({
          id: `add-${spec.type}`,
          label: spec.label,
          icon: <Plus />,
          onSelect: () => onDropBlock(spec.type, snapped),
        })),
        { type: "separator" },
        {
          id: "tidy",
          label: "Tidy layout",
          icon: <LayoutGrid />,
          onSelect: () => {
            handleAutoLayout();
            requestAnimationFrame(() => void flow.fitView({ padding: 0.16, maxZoom: 1.05, duration: 220 }));
          },
        },
        {
          id: "fit",
          label: "Fit view",
          icon: <Maximize2 />,
          onSelect: () => void flow.fitView({ padding: 0.16, maxZoom: 1.05, duration: 220 }),
        },
        {
          id: "snap",
          label: "Snap to grid",
          checked: snap,
          onSelect: () => setSnap((v) => !v),
        },
        {
          id: "minimap",
          label: "Show minimap",
          checked: minimap,
          onSelect: () => setMinimap((v) => !v),
        },
      ]);
    },
    [flow, specs, onDropBlock, handleAutoLayout, snap, minimap],
  );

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
        nodes={localNodes}
        edges={styledEdges}
        nodeTypes={NODE_TYPES}
        onNodesChange={onNodesChange}
        onNodeDragStart={onNodeDragStart}
        onNodeDragStop={onNodeDragStop}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeContextMenu={onNodeContextMenu}
        onEdgeContextMenu={onEdgeContextMenu}
        onPaneContextMenu={onPaneContextMenu}
        onPaneClick={() => onSelect(null)}
        zoomOnDoubleClick={false}
        deleteKeyCode={["Delete", "Backspace"]}
        connectionLineType={ConnectionLineType.SmoothStep}
        snapToGrid={snap}
        snapGrid={SNAP_GRID}
        elevateEdgesOnSelect
        fitView
        fitViewOptions={{ padding: 0.16, maxZoom: 1.05 }}
        minZoom={0.2}
        maxZoom={1.75}
        proOptions={{ hideAttribution: true }}
        aria-label="Model canvas"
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
              if (data?.spec?.category === "io") return "var(--fg-2)";
              return "var(--cyan)";
            }}
          />
        )}
      </ReactFlow>
      {notice && (
        <div
          role="status"
          className="pointer-events-none absolute top-3 left-1/2 flex max-w-[90%] -translate-x-1/2 items-center gap-1.5 rounded-xl border border-warn/45 bg-panel/95 px-3 py-1.5 text-[12px] text-warn shadow-float backdrop-blur-md"
        >
          <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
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
