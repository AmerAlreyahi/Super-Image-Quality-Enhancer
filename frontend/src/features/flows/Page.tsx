import {
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type Edge,
  type NodeChange,
} from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FlowNode as ApiFlowNode, Flow, FlowDocument, FlowNodeType, FlowParam } from "@/lib/api/client";
import { useAssets } from "@/lib/api/shared";
import { autoLayoutNodes } from "@/lib/autoLayout";
import { relativeTime } from "@/lib/format";
import { useCanvasShortcuts } from "@/lib/keyboard";
import { usePrefs } from "@/lib/prefs";
import { useModels } from "@/lib/queries/ai";
import {
  useCreateFlow,
  useFlowCatalog,
  useFlowRuns,
  useFlows,
  useRunFlow,
  useUpdateFlow,
} from "@/lib/queries/flows";
import { pushToast } from "@/lib/toast";
import { useHistory } from "@/lib/useHistory";
import {
  Button,
  EmptyState,
  type FlowCanvasNode,
  FlowNode,
  type IconName,
  Inspector,
  Meter,
  NodeCanvas,
  PageHeader,
  Palette,
  type PaletteGroup,
  type PaletteItem,
  Select,
  StatusChip,
  Switch,
  SwitcherMenu,
} from "@/ui";
import {
  connectionProblem,
  defaultParams,
  edgeId,
  newNodeId,
  placeNew,
  problemsByNode,
  sameDocument,
  summarize,
} from "./graph";

const NODE_TYPES = { flow: FlowNode };

function iconForCategory(category: FlowNodeType["category"]): IconName {
  switch (category) {
    case "input":
      return "folder";
    case "condition":
      return "flows";
    case "ai":
      return "enhance";
    case "edit":
      return "designer";
    case "output":
      return "file";
  }
}

function nodeParamRows(
  node: ApiFlowNode,
  spec: FlowNodeType | undefined,
): Array<{ label: string; value: string }> {
  if (!spec) return [];
  const params = node.params ?? {};
  const rows: Array<{ label: string; value: string }> = [];
  for (const param of spec.params.slice(0, 2)) {
    const raw = params[param.name];
    if (raw === undefined || raw === null || raw === "") continue;
    if (typeof raw === "object") {
      rows.push({ label: param.label, value: summarize(node, spec) });
      continue;
    }
    const choice = param.choices?.find((c) => c.value === String(raw));
    const display = choice ? choice.label : typeof raw === "boolean" ? (raw ? "Yes" : "No") : String(raw);
    rows.push({ label: param.label, value: param.unit ? `${display} ${param.unit}` : display });
  }
  if (rows.length === 0) {
    rows.push({ label: "Mode", value: summarize(node, spec) });
  }
  return rows;
}

function toFlowCanvas(
  doc: FlowDocument,
  specs: Map<string, FlowNodeType>,
  problems: Map<string, string[]>,
  selectedId: string | null,
): { nodes: FlowCanvasNode[]; edges: Edge[] } {
  const nodes: FlowCanvasNode[] = (doc.nodes ?? []).map((node) => {
    const spec = specs.get(node.type);
    const nodeProblems = problems.get(node.id) ?? [];
    const outputs = (spec?.outputs ?? ["out"]).map((port) => ({
      id: port,
      label: port === "yes" || port === "no" ? port : undefined,
    }));
    return {
      id: node.id,
      type: "flow",
      position: { x: node.position?.x ?? 0, y: node.position?.y ?? 0 },
      selected: node.id === selectedId,
      deletable: node.type !== "input",
      data: {
        kind: spec?.ai ? `AI · ${spec.label}` : (spec?.category_label ?? node.type),
        title: node.label ?? spec?.label ?? node.type,
        icon: spec ? iconForCategory(spec.category) : "flows",
        ai: Boolean(spec?.ai),
        status: nodeProblems.length > 0 ? "failed" : "ready",
        rows: nodeParamRows(node, spec),
        hasInput: (spec?.inputs ?? 1) > 0,
        outputs,
      },
    };
  });

  const edges: Edge[] = (doc.edges ?? []).map((edge) => ({
    id: edgeId(edge),
    source: edge.source,
    target: edge.target,
    sourceHandle: edge.port,
    type: "smoothstep",
    className: edge.source === selectedId || edge.target === selectedId ? "flow-edge-live" : undefined,
    label: edge.port === "yes" ? "yes" : edge.port === "no" ? "no" : undefined,
  }));

  return { nodes, edges };
}

export function FlowsPage() {
  const setSidebarCollapsed = usePrefs((s) => s.setSidebarCollapsed);
  const setMobileNavOpen = usePrefs((s) => s.setMobileNavOpen);

  useEffect(() => {
    setSidebarCollapsed(true);
  }, [setSidebarCollapsed]);

  const { data: rawCatalog } = useFlowCatalog();
  const { data: rawFlows } = useFlows();
  const { data: rawModels } = useModels();
  const { data: rawAssets } = useAssets();
  const catalog = Array.isArray(rawCatalog) ? rawCatalog : undefined;
  const flows = Array.isArray(rawFlows) ? rawFlows : undefined;
  const models = Array.isArray(rawModels) ? rawModels : undefined;
  const assets = Array.isArray(rawAssets) ? rawAssets : undefined;
  const createFlow = useCreateFlow();
  const updateFlow = useUpdateFlow();
  const runFlow = useRunFlow();

  const [selectedFlowId, setSelectedFlowId] = useState<string>("");
  const activeFlow: Flow | undefined = (flows ?? []).find((f) => f.id === selectedFlowId) ?? (flows ?? [])[0];

  const [doc, setDoc] = useState<FlowDocument | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<"block" | "runs">("block");
  const [notice, setNotice] = useState<string | null>(null);
  const [measuredNodes, setMeasuredNodes] = useState<Record<string, { width?: number; height?: number }>>({});
  const loadedFlowIdRef = useRef<string | null>(null);

  const { data: rawRuns } = useFlowRuns(activeFlow?.id);
  const runs = Array.isArray(rawRuns) ? rawRuns : undefined;

  useEffect(() => {
    if (!activeFlow) {
      loadedFlowIdRef.current = null;
      setDoc(null);
      setSelectedNodeId(null);
      return;
    }
    if (loadedFlowIdRef.current === activeFlow.id) return;
    loadedFlowIdRef.current = activeFlow.id;
    setDoc(structuredClone(activeFlow.document));
    const firstId = activeFlow.document.nodes?.[0]?.id ?? null;
    setSelectedNodeId((prev) => (activeFlow.document.nodes?.some((n) => n.id === prev) ? prev : firstId));
  }, [activeFlow]);

  const applyDoc = useCallback((next: FlowDocument) => {
    setDoc(next);
  }, []);

  const history = useHistory<FlowDocument>(doc, applyDoc, activeFlow?.id);

  const specsMap = useMemo(() => {
    const map = new Map<string, FlowNodeType>();
    for (const spec of catalog ?? []) map.set(spec.type, spec);
    return map;
  }, [catalog]);

  const paletteGroups: PaletteGroup[] = useMemo(() => {
    const order: FlowNodeType["category"][] = ["input", "ai", "edit", "condition", "output"];
    const byCategory = new Map<FlowNodeType["category"], FlowNodeType[]>();
    for (const spec of catalog ?? []) {
      const list = byCategory.get(spec.category) ?? [];
      list.push(spec);
      byCategory.set(spec.category, list);
    }
    return order
      .filter((cat) => (byCategory.get(cat)?.length ?? 0) > 0)
      .map((cat) => {
        const items = byCategory.get(cat) ?? [];
        const label = items[0]?.category_label ?? cat;
        return {
          id: cat,
          label,
          icon: iconForCategory(cat),
          ai: cat === "ai",
          items: items.map((spec) => ({
            id: spec.type,
            label: spec.label,
            note: spec.summary,
            ai: spec.ai,
            data: spec,
          })),
        };
      });
  }, [catalog]);

  const problemList = activeFlow?.problems ?? [];
  const problemsMap = useMemo(() => problemsByNode(problemList), [problemList]);

  const currentDoc = doc ?? activeFlow?.document ?? { version: 1, nodes: [], edges: [] };
  const dirty = activeFlow ? !sameDocument(currentDoc, activeFlow.document) : false;

  const { nodes: flowNodes, edges: flowEdges } = useMemo(() => {
    const built = toFlowCanvas(currentDoc, specsMap, problemsMap, selectedNodeId);
    return {
      edges: built.edges,
      nodes: built.nodes.map((n) => (measuredNodes[n.id] ? { ...n, measured: measuredNodes[n.id] } : n)),
    };
  }, [currentDoc, measuredNodes, problemsMap, selectedNodeId, specsMap]);

  const handleNodesChange = useCallback(
    (changes: NodeChange<FlowCanvasNode>[]) => {
      const nextNodes = applyNodeChanges(changes, flowNodes);
      if (changes.some((c) => c.type === "dimensions")) {
        setMeasuredNodes((prev) => {
          const next = { ...prev };
          for (const n of nextNodes) {
            if (n.measured) next[n.id] = n.measured;
          }
          return next;
        });
      }
      if (!changes.some((c) => c.type === "position" || c.type === "remove")) return;
      const removedIds = new Set(changes.filter((c) => c.type === "remove").map((c) => c.id));
      const posById = new Map(nextNodes.map((n) => [n.id, n.position]));
      const nextDoc: FlowDocument = {
        ...currentDoc,
        nodes: (currentDoc.nodes ?? [])
          .filter((n) => !removedIds.has(n.id))
          .map((n) => {
            const p = posById.get(n.id);
            return p ? { ...n, position: { x: Math.round(p.x), y: Math.round(p.y) } } : n;
          }),
        edges: (currentDoc.edges ?? []).filter((e) => !removedIds.has(e.source) && !removedIds.has(e.target)),
      };
      if (removedIds.size > 0) {
        history.record(nextDoc);
      } else {
        setDoc(nextDoc);
      }
    },
    [currentDoc, flowNodes, history],
  );

  const handleEdgesChange = useCallback(
    (changes: Parameters<typeof applyEdgeChanges>[0]) => {
      const nextEdges = applyEdgeChanges(changes, flowEdges);
      const hasRemoval = changes.some((c) => c.type === "remove");
      const nextDoc: FlowDocument = {
        ...currentDoc,
        edges: nextEdges.map((e) => ({
          source: e.source,
          target: e.target,
          port: e.sourceHandle ?? "out",
        })),
      };
      if (hasRemoval) {
        history.record(nextDoc);
      } else {
        setDoc(nextDoc);
      }
    },
    [currentDoc, flowEdges, history],
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      const problem = connectionProblem(connection, currentDoc, specsMap);
      if (problem) {
        setNotice(problem);
        return;
      }
      setNotice(null);
      const nextDoc: FlowDocument = {
        ...currentDoc,
        edges: [
          ...(currentDoc.edges ?? []),
          {
            source: connection.source as string,
            target: connection.target as string,
            port: connection.sourceHandle ?? "out",
          },
        ],
      };
      history.record(nextDoc);
    },
    [currentDoc, history, specsMap],
  );

  const addBlockByType = useCallback(
    (type: string, position?: { x: number; y: number }) => {
      const spec = specsMap.get(type);
      if (!spec) return;
      const existingIds = (currentDoc.nodes ?? []).map((n) => n.id);
      const id = newNodeId(type, existingIds);
      const pos = position ?? placeNew(currentDoc, selectedNodeId);
      const nextNode: ApiFlowNode = {
        id,
        type,
        params: defaultParams(spec),
        position: pos,
      };
      const nextDoc: FlowDocument = {
        ...currentDoc,
        nodes: [...(currentDoc.nodes ?? []), nextNode],
      };
      history.record(nextDoc);
      setSelectedNodeId(id);
      setInspectorOpen(true);
      setInspectorTab("block");
    },
    [currentDoc, history, selectedNodeId, specsMap],
  );

  const handleAddPaletteItem = (item: PaletteItem) => {
    addBlockByType(item.id);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData("application/siqe-block");
    if (!raw) return;
    try {
      const item = JSON.parse(raw) as PaletteItem;
      addBlockByType(item.id);
    } catch {
      // Ignore invalid drag payload.
    }
  };

  const handleTidy = () => {
    const positions = autoLayoutNodes(
      (currentDoc.nodes ?? []).map((n) => ({ id: n.id })),
      (currentDoc.edges ?? []).map((e) => ({ source: e.source, target: e.target })),
    );
    const nextDoc: FlowDocument = {
      ...currentDoc,
      nodes: (currentDoc.nodes ?? []).map((n) => ({
        ...n,
        position: positions.get(n.id) ?? n.position,
      })),
    };
    history.record(nextDoc);
  };

  const updateSelectedParam = (name: string, value: unknown) => {
    if (!selectedNodeId) return;
    const nextDoc: FlowDocument = {
      ...currentDoc,
      nodes: (currentDoc.nodes ?? []).map((n) =>
        n.id === selectedNodeId ? { ...n, params: { ...(n.params ?? {}), [name]: value } } : n,
      ),
    };
    history.record(nextDoc);
  };

  const removeSelectedNode = () => {
    if (!selectedNodeId) return;
    const target = (currentDoc.nodes ?? []).find((n) => n.id === selectedNodeId);
    if (!target || target.type === "input") return;
    const nextDoc: FlowDocument = {
      ...currentDoc,
      nodes: (currentDoc.nodes ?? []).filter((n) => n.id !== selectedNodeId),
      edges: (currentDoc.edges ?? []).filter(
        (e) => e.source !== selectedNodeId && e.target !== selectedNodeId,
      ),
    };
    history.record(nextDoc);
    setSelectedNodeId(nextDoc.nodes?.[0]?.id ?? null);
  };

  const handleSave = () => {
    if (!activeFlow) return;
    updateFlow.mutate(
      { id: activeFlow.id, document: currentDoc },
      { onSuccess: () => pushToast({ title: "Flow saved", detail: activeFlow.name, tone: "good" }) },
    );
  };

  const handleRun = (dryRun: boolean) => {
    if (!activeFlow) return;
    const rootIds = (assets ?? []).filter((a) => !a.parent_id).map((a) => a.id);
    const source = activeFlow.watch_folder
      ? { kind: "folder" as const, folder: activeFlow.watch_folder }
      : { kind: "assets" as const, asset_ids: rootIds };
    runFlow.mutate(
      { id: activeFlow.id, dry_run: dryRun, source },
      {
        onSuccess: () =>
          pushToast({
            title: dryRun ? "Dry run queued" : "Flow queued",
            detail: activeFlow.name,
            tone: "good",
          }),
      },
    );
    setInspectorOpen(true);
    setInspectorTab("runs");
  };

  useCanvasShortcuts({
    onUndo: history.undo,
    onRedo: history.redo,
    onDelete: removeSelectedNode,
  });

  const selectedNode = (currentDoc.nodes ?? []).find((n) => n.id === selectedNodeId);
  const selectedSpec = selectedNode ? specsMap.get(selectedNode.type) : undefined;

  const renderParamControl = (param: FlowParam) => {
    if (!selectedNode) return null;
    const val = selectedNode.params?.[param.name] ?? param.default;
    const inputId = `flow-param-${selectedNode.id}-${param.name}`;

    if (param.kind === "boolean") {
      return (
        <div key={param.name} className="flex items-center justify-between gap-2">
          <span className="text-xs text-fg-2">{param.label}</span>
          <Switch
            aria-label={param.label}
            checked={Boolean(val)}
            onChange={(checked) => updateSelectedParam(param.name, checked)}
          />
        </div>
      );
    }

    if (param.kind === "choice" || param.kind === "model") {
      const options =
        param.kind === "model"
          ? (models ?? [])
              .filter(
                (m) => !param.task || (param.task === "onnx" ? m.arch === "onnx" : m.task === param.task),
              )
              .map((m) => ({ value: m.id, label: m.name }))
          : (param.choices ?? []).map((c) => ({ value: c.value, label: c.label }));
      return (
        <div key={param.name} className="flex flex-col gap-1.5 text-xs text-fg-2">
          <label htmlFor={inputId}>{param.label}</label>
          <Select
            id={inputId}
            aria-label={param.label}
            value={String(val ?? "")}
            onChange={(e) => updateSelectedParam(param.name, e.target.value)}
            options={
              options.length > 0 ? options : [{ value: String(val ?? ""), label: String(val ?? "Default") }]
            }
            className="max-w-none w-full"
          />
        </div>
      );
    }

    const isNumeric = param.kind === "number" || param.kind === "integer";
    return (
      <div key={param.name} className="flex flex-col gap-1.5 text-xs text-fg-2">
        <label htmlFor={inputId}>{param.label}</label>
        <input
          id={inputId}
          type={isNumeric ? "number" : "text"}
          value={String(val ?? "")}
          min={param.min ?? undefined}
          max={param.max ?? undefined}
          step={param.step ?? (param.kind === "integer" ? 1 : undefined)}
          onChange={(e) =>
            updateSelectedParam(param.name, isNumeric ? Number(e.target.value) : e.target.value)
          }
          className="h-[var(--control-h-sm)] px-2.5 rounded-[var(--radius-nav)] border border-line-2 bg-sunk text-fg text-xs w-full box-border"
        />
      </div>
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <PageHeader
        title="Flows"
        onOpenMobileNav={() => setMobileNavOpen(true)}
        leading={
          <SwitcherMenu
            aria-label="Flow"
            placeholder="No flows yet"
            value={activeFlow?.id ?? ""}
            onChange={(id) => setSelectedFlowId(id)}
            items={(flows ?? []).map((f) => ({
              id: f.id,
              label: f.name,
              subtitle: f.ai ? "AI flow" : "Batch flow",
            }))}
          />
        }
        subtitle={
          <span className="inline-flex items-center gap-2.5">
            {activeFlow?.watch_folder ? (
              <StatusChip status="ready" label={`Watching ${activeFlow.watch_folder}`} />
            ) : null}
            {activeFlow ? (
              <span>
                {updateFlow.isPending
                  ? "Saving…"
                  : dirty
                    ? "Unsaved changes"
                    : `Saved ${relativeTime(activeFlow.updated_at)}`}
              </span>
            ) : null}
          </span>
        }
        trailing={
          <div className="flex items-center gap-2">
            {dirty ? (
              <Button size="sm" variant="secondary" loading={updateFlow.isPending} onClick={handleSave}>
                Save
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="secondary"
              disabled={!activeFlow || runFlow.isPending}
              onClick={() => handleRun(true)}
            >
              Dry run
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!activeFlow || runFlow.isPending}
              loading={runFlow.isPending}
              onClick={() => handleRun(false)}
            >
              Run
            </Button>
          </div>
        }
      />

      {!activeFlow ? (
        <div className="flex-1 min-h-0 grid place-items-center bg-sunk p-6">
          <EmptyState
            icon="flows"
            title="No flows yet"
            description="Create a reusable image pipeline with edits, AI models, and conditional branches."
            action={
              <Button
                variant="primary"
                loading={createFlow.isPending}
                onClick={() =>
                  createFlow.mutate({ name: "New flow" }, { onSuccess: (f) => setSelectedFlowId(f.id) })
                }
              >
                New flow
              </Button>
            }
          />
        </div>
      ) : (
        <NodeCanvas
          aria-label="Flow canvas"
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={NODE_TYPES}
          onNodesChange={handleNodesChange}
          onEdgesChange={handleEdgesChange}
          onConnect={handleConnect}
          onNodeClick={(_, node) => {
            setSelectedNodeId(node.id);
            setInspectorOpen(true);
            setInspectorTab("block");
          }}
          onPaneClick={() => setSelectedNodeId(null)}
          onDrop={handleDrop}
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
          }}
          paletteOpen={paletteOpen}
          palette={
            <Palette
              open={paletteOpen}
              onToggle={() => setPaletteOpen((o) => !o)}
              groups={paletteGroups}
              onAddItem={handleAddPaletteItem}
            />
          }
          onUndo={history.undo}
          canUndo={history.canUndo}
          onRedo={history.redo}
          canRedo={history.canRedo}
          onTidy={handleTidy}
          checkStatus={{
            ok: problemList.length === 0 && !notice,
            label: notice
              ? notice
              : problemList.length === 0
                ? "Check passed"
                : `${problemList.length} issue${problemList.length === 1 ? "" : "s"}`,
          }}
          inspectorOpen={inspectorOpen}
          onToggleInspector={() => setInspectorOpen((o) => !o)}
          inspector={
            <Inspector
              open={inspectorOpen}
              onClose={() => setInspectorOpen(false)}
              eyebrow="Inspector"
              tabs={[
                { id: "block", label: "Block" },
                { id: "runs", label: "Runs" },
              ]}
              activeTab={inspectorTab}
              onTabChange={(id) => setInspectorTab(id as "block" | "runs")}
            >
              {inspectorTab === "block" ? (
                selectedNode ? (
                  <div className="flex flex-col gap-3.5">
                    <div className="flex flex-col gap-0.5">
                      <span className={selectedSpec?.ai ? "eyebrow text-gold" : "eyebrow"}>
                        {selectedSpec?.category_label ?? selectedNode.type}
                      </span>
                      <h2 className="m-0 font-serif text-xl font-normal text-fg">
                        {selectedNode.label ?? selectedSpec?.label ?? selectedNode.type}
                      </h2>
                    </div>

                    {selectedSpec?.params.map(renderParamControl)}

                    {selectedSpec?.summary ? (
                      <p className="m-0 text-xs text-fg-3">{selectedSpec.summary}</p>
                    ) : null}

                    {selectedNode.type !== "input" ? (
                      <Button size="sm" variant="ghost" onClick={removeSelectedNode} className="self-start">
                        Remove this block
                      </Button>
                    ) : null}
                  </div>
                ) : (
                  <EmptyState
                    icon="flows"
                    title="No block selected"
                    description="Click any node on the canvas to inspect or edit its settings."
                  />
                )
              ) : (runs ?? []).length === 0 ? (
                <EmptyState
                  icon="results"
                  title="No runs yet"
                  description="Try a Dry run first or click Run to process images."
                />
              ) : (
                <div className="flex flex-col">
                  {(runs ?? []).map((run) => {
                    const pct = run.total > 0 ? Math.round((run.done / run.total) * 100) : 0;
                    return (
                      <div
                        key={run.id}
                        className="flex flex-col gap-1.5 py-2.5 border-b border-line last:border-b-0"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-fg">{relativeTime(run.created_at)}</span>
                          <span className="text-fg-3">{run.dry_run ? "Dry run" : run.kind}</span>
                        </div>
                        <Meter
                          value={pct}
                          tone={run.failed > 0 ? "warn" : "good"}
                          aria-label={`${run.flow_name} progress`}
                        />
                        <span className="text-xs text-fg-2">
                          {run.done} of {run.total} done
                          {run.failed > 0 ? ` · ${run.failed} failed` : ""}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </Inspector>
          }
        />
      )}
    </div>
  );
}
