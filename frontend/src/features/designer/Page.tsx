import { Link } from "@tanstack/react-router";
import { applyEdgeChanges, applyNodeChanges, type Connection, type NodeChange } from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ForgeBlock,
  ForgeBlockType,
  ForgeGraph,
  ForgeParam,
  ForgeProject,
  ForgeTemplate,
} from "@/lib/api/client";
import { autoLayoutNodes } from "@/lib/autoLayout";
import { useCanvasShortcuts } from "@/lib/keyboard";
import { usePrefs } from "@/lib/prefs";
import {
  useCreateForgeProject,
  useForgeCatalog,
  useForgeCheck,
  useForgeProjectCode,
  useForgeProjects,
  useForgeTemplates,
  useUpdateForgeProject,
} from "@/lib/queries/forge";
import { useHistory } from "@/lib/useHistory";
import {
  Button,
  EmptyState,
  type IconName,
  Inspector,
  Modal,
  type ModelCanvasNode,
  ModelNode,
  NodeCanvas,
  PageHeader,
  Palette,
  type PaletteGroup,
  Select,
  StatusChip,
  SwitcherMenu,
} from "@/ui";
import {
  buildDesignerPaletteGroups,
  collectMeasuredSizes,
  compactCount,
  defaultBlockParams,
  formatShape,
  linkProblem,
  type MeasuredSizeMap,
  newDesignerBlockId,
  parseDroppedBlockId,
  placeNewDesignerBlock,
  sameForgeGraph,
  toModelCanvas,
  withMeasuredNodes,
} from "./designerGraph";

const NODE_TYPES = { model: ModelNode };

function iconForForgeCategory(category: ForgeBlockType["category"]): IconName {
  switch (category) {
    case "io":
      return "folder";
    case "layers":
      return "designer";
    case "blocks":
      return "models";
    case "merge":
      return "flows";
    case "resize":
      return "enhance";
  }
}

export function DesignerPage() {
  const setSidebarCollapsed = usePrefs((s) => s.setSidebarCollapsed);
  const setMobileNavOpen = usePrefs((s) => s.setMobileNavOpen);

  useEffect(() => {
    setSidebarCollapsed(true);
  }, [setSidebarCollapsed]);

  const { data: rawCatalog } = useForgeCatalog();
  const { data: rawTemplates } = useForgeTemplates();
  const { data: rawProjects } = useForgeProjects();
  const catalog = Array.isArray(rawCatalog) ? rawCatalog : undefined;
  const templates = Array.isArray(rawTemplates) ? rawTemplates : undefined;
  const projects = Array.isArray(rawProjects) ? rawProjects : undefined;
  const createProject = useCreateForgeProject();
  const updateProject = useUpdateForgeProject();

  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const activeProject: ForgeProject | undefined =
    (projects ?? []).find((p) => p.id === selectedProjectId) ?? (projects ?? [])[0];

  const [graph, setGraph] = useState<ForgeGraph | null>(null);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [measuredSizes, setMeasuredSizes] = useState<MeasuredSizeMap>({});
  const loadedProjectIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!activeProject) {
      loadedProjectIdRef.current = null;
      setGraph(null);
      setSelectedBlockId(null);
      return;
    }
    if (loadedProjectIdRef.current === activeProject.id) return;
    loadedProjectIdRef.current = activeProject.id;
    setGraph(structuredClone(activeProject.graph));
    const firstId = activeProject.graph.blocks?.[0]?.id ?? null;
    setSelectedBlockId((prev) => (activeProject.graph.blocks?.some((b) => b.id === prev) ? prev : firstId));
  }, [activeProject]);

  const applyGraph = useCallback((next: ForgeGraph) => {
    setGraph(next);
  }, []);

  const history = useHistory<ForgeGraph>(graph, applyGraph, activeProject?.id);

  const currentGraph: ForgeGraph = graph ?? activeProject?.graph ?? { version: 1, blocks: [], links: [] };
  const dirty = activeProject ? !sameForgeGraph(currentGraph, activeProject.graph) : false;

  const checkQuery = useForgeCheck(activeProject ? currentGraph : null);
  const analysis = checkQuery.data ?? activeProject?.analysis;

  const codeQuery = useForgeProjectCode(
    codeOpen ? activeProject?.id : undefined,
    activeProject?.updated_at ?? "0",
  );

  const specsMap = useMemo(() => {
    const map = new Map<string, ForgeBlockType>();
    for (const spec of Array.isArray(catalog) ? catalog : []) map.set(spec.type, spec);
    return map;
  }, [catalog]);

  const paletteGroups: PaletteGroup[] = useMemo(
    () => buildDesignerPaletteGroups(catalog, iconForForgeCategory),
    [catalog],
  );

  const { nodes: modelNodes, edges: modelEdges } = useMemo(() => {
    const built = toModelCanvas(currentGraph, specsMap, analysis, selectedBlockId);
    return { edges: built.edges, nodes: withMeasuredNodes(built.nodes, measuredSizes) };
  }, [analysis, currentGraph, measuredSizes, selectedBlockId, specsMap]);

  const handleNodesChange = useCallback(
    (changes: NodeChange<ModelCanvasNode>[]) => {
      const nextNodes = applyNodeChanges(changes, modelNodes);
      if (changes.some((c) => c.type === "dimensions")) {
        setMeasuredSizes((prev) => collectMeasuredSizes(prev, nextNodes));
      }
      if (!changes.some((c) => c.type === "position" || c.type === "remove")) return;
      const removedIds = new Set(changes.filter((c) => c.type === "remove").map((c) => c.id));
      const posById = new Map(nextNodes.map((n) => [n.id, n.position]));
      const nextGraph: ForgeGraph = {
        ...currentGraph,
        blocks: (currentGraph.blocks ?? [])
          .filter((b) => !removedIds.has(b.id))
          .map((b) => {
            const p = posById.get(b.id);
            return p ? { ...b, position: { x: Math.round(p.x), y: Math.round(p.y) } } : b;
          }),
        links: (currentGraph.links ?? []).filter(
          (l) => !removedIds.has(l.source) && !removedIds.has(l.target),
        ),
      };
      if (removedIds.size > 0) {
        history.record(nextGraph);
      } else {
        setGraph(nextGraph);
      }
    },
    [currentGraph, history, modelNodes],
  );

  const handleEdgesChange = useCallback(
    (changes: Parameters<typeof applyEdgeChanges>[0]) => {
      const nextEdges = applyEdgeChanges(changes, modelEdges);
      const hasRemoval = changes.some((c) => c.type === "remove");
      const nextGraph: ForgeGraph = {
        ...currentGraph,
        links: nextEdges.map((e) => ({ source: e.source, target: e.target })),
      };
      if (hasRemoval) {
        history.record(nextGraph);
      } else {
        setGraph(nextGraph);
      }
    },
    [currentGraph, history, modelEdges],
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      const problem = linkProblem(connection, currentGraph, specsMap);
      if (problem) {
        setNotice(problem);
        return;
      }
      setNotice(null);
      const nextGraph: ForgeGraph = {
        ...currentGraph,
        links: [
          ...(currentGraph.links ?? []),
          { source: connection.source as string, target: connection.target as string },
        ],
      };
      history.record(nextGraph);
    },
    [currentGraph, history, specsMap],
  );

  const addBlockByType = useCallback(
    (type: string) => {
      const spec = specsMap.get(type);
      if (!spec) return;
      const existingIds = (currentGraph.blocks ?? []).map((b) => b.id);
      const id = newDesignerBlockId(type, existingIds);
      const pos = placeNewDesignerBlock(currentGraph, selectedBlockId);
      const nextBlock: ForgeBlock = {
        id,
        type,
        params: defaultBlockParams(spec),
        position: pos,
      };
      const nextGraph: ForgeGraph = {
        ...currentGraph,
        blocks: [...(currentGraph.blocks ?? []), nextBlock],
      };
      history.record(nextGraph);
      setSelectedBlockId(id);
      setInspectorOpen(true);
    },
    [currentGraph, history, selectedBlockId, specsMap],
  );

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const blockId = parseDroppedBlockId(e.dataTransfer);
    if (blockId) addBlockByType(blockId);
  };

  const handleTidy = () => {
    const positions = autoLayoutNodes(
      (currentGraph.blocks ?? []).map((b) => ({ id: b.id })),
      (currentGraph.links ?? []).map((l) => ({ source: l.source, target: l.target })),
    );
    const nextGraph: ForgeGraph = {
      ...currentGraph,
      blocks: (currentGraph.blocks ?? []).map((b) => ({
        ...b,
        position: positions.get(b.id) ?? b.position,
      })),
    };
    history.record(nextGraph);
  };

  const updateSelectedParam = (name: string, value: unknown) => {
    if (!selectedBlockId) return;
    const nextGraph: ForgeGraph = {
      ...currentGraph,
      blocks: (currentGraph.blocks ?? []).map((b) =>
        b.id === selectedBlockId ? { ...b, params: { ...(b.params ?? {}), [name]: value } } : b,
      ),
    };
    history.record(nextGraph);
  };

  const removeSelectedBlock = () => {
    if (!selectedBlockId) return;
    const target = (currentGraph.blocks ?? []).find((b) => b.id === selectedBlockId);
    if (!target || target.type === "input") return;
    const nextGraph: ForgeGraph = {
      ...currentGraph,
      blocks: (currentGraph.blocks ?? []).filter((b) => b.id !== selectedBlockId),
      links: (currentGraph.links ?? []).filter(
        (l) => l.source !== selectedBlockId && l.target !== selectedBlockId,
      ),
    };
    history.record(nextGraph);
    setSelectedBlockId(nextGraph.blocks?.[0]?.id ?? null);
  };

  useCanvasShortcuts({
    onUndo: history.undo,
    onRedo: history.redo,
    onDelete: removeSelectedBlock,
  });

  const handleApplyTemplate = (template: ForgeTemplate) => {
    setTemplatesOpen(false);
    if (activeProject) {
      const next = structuredClone(template.graph);
      history.record(next);
      setSelectedBlockId(next.blocks?.[0]?.id ?? null);
      return;
    }
    createProject.mutate(
      { name: template.name, template: template.id },
      { onSuccess: (proj) => setSelectedProjectId(proj.id) },
    );
  };

  const stats = analysis?.stats;
  const problems = analysis?.problems ?? [];
  const scaleText = stats?.scale ? `Upscale ×${stats.scale}` : "Image-to-image";
  const paramSummary = stats ? `${scaleText} · ${compactCount(stats.params)} parameters` : "Draft";
  const cropDetail = stats?.scale ? `128 px crop → ${128 * stats.scale} px` : undefined;

  const selectedBlock = (currentGraph.blocks ?? []).find((b) => b.id === selectedBlockId);
  const selectedSpec = selectedBlock ? specsMap.get(selectedBlock.type) : undefined;
  const selectedShape = selectedBlockId ? analysis?.shapes[selectedBlockId] : undefined;

  const renderForgeParam = (param: ForgeParam) => {
    if (!selectedBlock) return null;
    const val = selectedBlock.params?.[param.name] ?? param.default;
    const inputId = `designer-param-${selectedBlock.id}-${param.name}`;

    if (param.kind === "choice") {
      return (
        <div key={param.name} className="flex flex-col gap-1.5 text-xs text-fg-2">
          <label htmlFor={inputId}>{param.label}</label>
          <Select
            id={inputId}
            aria-label={param.label}
            value={String(val ?? "")}
            onChange={(e) => updateSelectedParam(param.name, e.target.value)}
            options={(param.choices ?? []).map((c) => ({ value: c.value, label: c.label }))}
            className="max-w-none w-full"
          />
        </div>
      );
    }

    return (
      <div key={param.name} className="flex flex-col gap-1.5 text-xs text-fg-2">
        <label htmlFor={inputId}>{param.label}</label>
        <input
          id={inputId}
          type="number"
          value={String(val ?? "")}
          min={param.min ?? undefined}
          max={param.max ?? undefined}
          step={param.step ?? (param.kind === "integer" ? 1 : undefined)}
          onChange={(e) => updateSelectedParam(param.name, Number(e.target.value))}
          className="h-[var(--control-h-sm)] px-2.5 rounded-[var(--radius-nav)] border border-line-2 bg-sunk text-fg text-xs w-full box-border"
        />
      </div>
    );
  };

  const palettePanel = (
    <Palette
      open={paletteOpen}
      onToggle={() => setPaletteOpen((o) => !o)}
      groups={paletteGroups}
      onAddItem={(item) => addBlockByType(item.id)}
    />
  );

  const canvasCheckStatus = {
    ok: problems.length === 0 && !notice,
    label: notice
      ? notice
      : problems.length === 0
        ? "Every block fits"
        : `${problems.length} problem${problems.length === 1 ? "" : "s"}`,
    detail: cropDetail,
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <PageHeader
        title="Model designer"
        onOpenMobileNav={() => setMobileNavOpen(true)}
        leading={
          <SwitcherMenu
            aria-label="Project"
            placeholder="No projects yet"
            value={activeProject?.id ?? ""}
            onChange={(id) => setSelectedProjectId(id)}
            items={(projects ?? []).map((p) => ({
              id: p.id,
              label: p.name,
              subtitle: p.analysis.stats.scale ? `×${p.analysis.stats.scale}` : "denoise",
            }))}
          />
        }
        subtitle={<span className="font-mono text-xs text-fg-3">{paramSummary}</span>}
        trailing={
          <div className="flex items-center gap-2">
            {dirty && activeProject ? (
              <Button
                size="sm"
                variant="secondary"
                loading={updateProject.isPending}
                onClick={() => updateProject.mutate({ id: activeProject.id, graph: currentGraph })}
              >
                Save
              </Button>
            ) : null}
            <Button size="sm" variant="secondary" onClick={() => setTemplatesOpen(true)}>
              Templates
            </Button>
            <Button size="sm" variant="secondary" disabled={!activeProject} onClick={() => setCodeOpen(true)}>
              View code
            </Button>
            <Link to="/training" className="no-underline">
              <Button size="sm" variant="primary">
                Train this model
              </Button>
            </Link>
          </div>
        }
      />

      {!activeProject ? (
        <div className="flex-1 min-h-0 grid place-items-center bg-sunk p-6">
          <EmptyState
            icon="designer"
            title="No model projects yet"
            description="Start from a Forge architecture template and edit layers visually with live shape checks."
            action={
              <Button variant="ai" onClick={() => setTemplatesOpen(true)}>
                Browse templates
              </Button>
            }
          />
        </div>
      ) : (
        <NodeCanvas
          aria-label="Model canvas"
          nodes={modelNodes}
          edges={modelEdges}
          nodeTypes={NODE_TYPES}
          onNodesChange={handleNodesChange}
          onEdgesChange={handleEdgesChange}
          onConnect={handleConnect}
          onNodeClick={(_, node) => {
            setSelectedBlockId(node.id);
            setInspectorOpen(true);
          }}
          onPaneClick={() => setSelectedBlockId(null)}
          onDrop={handleDrop}
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
          }}
          paletteOpen={paletteOpen}
          palette={palettePanel}
          onUndo={history.undo}
          canUndo={history.canUndo}
          onRedo={history.redo}
          canRedo={history.canRedo}
          onTidy={handleTidy}
          checkStatus={canvasCheckStatus}
          inspectorOpen={inspectorOpen}
          onToggleInspector={() => setInspectorOpen((o) => !o)}
          inspector={
            <Inspector
              open={inspectorOpen}
              onClose={() => setInspectorOpen(false)}
              eyebrow="Selected block"
              meta={formatShape(selectedShape)}
              title={
                selectedBlock ? (selectedBlock.label ?? selectedSpec?.label ?? selectedBlock.type) : undefined
              }
            >
              {selectedBlock ? (
                <div className="flex flex-col gap-3.5">
                  {selectedSpec?.summary ? (
                    <span className="text-xs text-fg-2">{selectedSpec.summary}</span>
                  ) : null}

                  {selectedSpec?.params.map(renderForgeParam)}

                  <div className="flex flex-col gap-2 p-3 rounded-[var(--radius-tile)] border border-dashed border-line-2">
                    <span className="eyebrow">Whole model</span>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-fg-2">Parameters</span>
                      <span className="tabular-nums text-fg">{stats ? compactCount(stats.params) : "–"}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-fg-2">Scale</span>
                      <span className="text-fg">{stats?.scale ? `×${stats.scale}` : "×1"}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-fg-2">Fits the GPU at</span>
                      <span className="text-fg">{stats ? `${stats.train_memory_mb} MB` : "–"}</span>
                    </div>
                    <StatusChip
                      status={problems.length === 0 ? "ready" : "failed"}
                      label={
                        problems.length === 0
                          ? "Shapes agree from input to output"
                          : `${problems.length} shape mismatch`
                      }
                      className="self-start"
                    />
                  </div>

                  {selectedBlock.type !== "input" ? (
                    <Button size="sm" variant="ghost" onClick={removeSelectedBlock} className="self-start">
                      Remove this block
                    </Button>
                  ) : null}
                </div>
              ) : (
                <EmptyState
                  icon="designer"
                  title="No block selected"
                  description="Select a layer or block on the canvas to inspect its shape and settings."
                />
              )}
            </Inspector>
          }
        />
      )}

      <Modal
        open={templatesOpen}
        onClose={() => setTemplatesOpen(false)}
        aria-label="Architecture templates"
        className="w-[min(36rem,100%)]"
      >
        <div className="p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="m-0 font-serif text-xl font-normal text-fg">Model templates</h2>
            <Button size="sm" variant="ghost" onClick={() => setTemplatesOpen(false)}>
              Close
            </Button>
          </div>
          <div className="flex flex-col gap-2 max-h-96 overflow-y-auto">
            {(templates ?? []).map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleApplyTemplate(tpl)}
                className="flex flex-col gap-1 p-3 rounded-[var(--radius-tile)] border border-line bg-raised text-left text-fg cursor-pointer hover:border-gold"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-sm">{tpl.name}</span>
                  <span className="font-mono text-xs text-fg-3">
                    {tpl.scale ? `×${tpl.scale} · ` : ""}
                    {compactCount(tpl.params)} params
                  </span>
                </div>
                <span className="text-xs text-fg-2">{tpl.summary}</span>
              </button>
            ))}
          </div>
        </div>
      </Modal>

      <Modal
        open={codeOpen}
        onClose={() => setCodeOpen(false)}
        aria-label="Generated PyTorch code"
        className="w-[min(46rem,100%)]"
      >
        <div className="p-5 flex flex-col gap-3 max-h-[80dvh]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="m-0 font-serif text-xl font-normal text-fg">Generated PyTorch code</h2>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={!codeQuery.data?.code}
                onClick={() => void navigator.clipboard?.writeText(codeQuery.data?.code ?? "")}
              >
                Copy
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setCodeOpen(false)}>
                Close
              </Button>
            </div>
          </div>
          <pre className="m-0 flex-1 min-h-0 overflow-auto p-3.5 rounded-[var(--radius-tile)] border border-line bg-sunk font-mono text-xs text-fg">
            {codeQuery.isPending ? "Generating module…" : (codeQuery.data?.code ?? "No code available.")}
          </pre>
        </div>
      </Modal>
    </div>
  );
}
