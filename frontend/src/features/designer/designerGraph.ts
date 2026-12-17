import type { Edge } from "@xyflow/react";
import type {
  ForgeAnalysis,
  ForgeBlock,
  ForgeBlockType,
  ForgeGraph,
  ForgeProblem,
  ForgeShape,
} from "@/lib/api/client";
import { autoLayoutNodes } from "@/lib/autoLayout";
import type { IconName, ModelCanvasNode, ModelNodeCategory, PaletteGroup, PaletteItem } from "@/ui";

export const DESIGNER_COLUMN = 272;

function hasBlockOverlap(blocks: ReadonlyArray<ForgeBlock>): boolean {
  for (let i = 0; i < blocks.length; i++) {
    const a = blocks[i]?.position;
    if (!a) continue;
    for (let j = i + 1; j < blocks.length; j++) {
      const b = blocks[j]?.position;
      if (!b) continue;
      if (Math.abs(a.x - b.x) < 252 && Math.abs(a.y - b.y) < 92) {
        return true;
      }
    }
  }
  return false;
}

export function toModelCategory(category: ForgeBlockType["category"] | undefined): ModelNodeCategory {
  switch (category) {
    case "io":
      return "io";
    case "layers":
      return "layer";
    case "blocks":
      return "block";
    case "merge":
      return "merge";
    case "resize":
      return "resize";
    default:
      return "layer";
  }
}

export function compactCount(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)} M`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} k`;
  return String(n);
}

export function formatShape(shape: ForgeShape | undefined): string {
  if (!shape) return "–";
  const spatial = shape.scale === "1" ? "H × W" : `${shape.scale}H × ${shape.scale}W`;
  return `${shape.channels} × ${spatial}`;
}

function choiceLabel(spec: ForgeBlockType | undefined, name: string, value: unknown): string {
  const param = spec?.params.find((p) => p.name === name);
  const choice = param?.choices?.find((c) => c.value === String(value));
  return choice?.label ?? String(value ?? "");
}

export function describeBlock(block: ForgeBlock, spec: ForgeBlockType | undefined): string {
  const p = block.params ?? {};
  const act = p.act && p.act !== "none" ? ` · ${choiceLabel(spec, "act", p.act)}` : "";
  switch (block.type) {
    case "input":
      return p.color === "y" ? "Colour: Y" : "Colour: RGB";
    case "output":
      return "Finished image";
    case "conv":
      return `${p.filters} filters · ${p.kernel}×${p.kernel}${act}`;
    case "activation":
      return choiceLabel(spec, "act", p.act);
    case "norm":
      return choiceLabel(spec, "kind", p.kind);
    case "dropout":
      return `Drop ${Math.round(Number(p.p ?? 0) * 100)}%`;
    case "res":
      return `${p.blocks} blocks · residual scale ${p.res_scale ?? 1}`;
    case "rdb":
      return `${p.layers} layers · ${p.channels} growth`;
    case "attention":
      return `Reduction ${p.reduction}`;
    case "add":
      return "Main path + skip";
    case "concat":
      return "Channels side by side";
    case "d2s":
      return `Pixel shuffle, factor ×${p.factor}`;
    case "upsample":
      return `×${p.factor} · ${choiceLabel(spec, "mode", p.mode)}`;
    case "down":
      return `${p.filters} filters · half size${act}`;
    case "up":
      return `${p.filters} filters · double size${act}`;
    default:
      return spec?.summary ?? "";
  }
}

export function defaultBlockParams(spec: ForgeBlockType): Record<string, unknown> {
  return Object.fromEntries(spec.params.map((p) => [p.name, p.default]));
}

export function newDesignerBlockId(type: string, existing: Iterable<string>): string {
  const taken = new Set(existing);
  for (let i = 1; ; i++) {
    const id = `${type}${i}`;
    if (!taken.has(id)) return id;
  }
}

export function placeNewDesignerBlock(
  graph: ForgeGraph,
  selectedId: string | null,
): { x: number; y: number } {
  const blocks = graph.blocks ?? [];
  const anchor = blocks.find((b) => b.id === selectedId);
  if (anchor) {
    return { x: (anchor.position?.x ?? 0) + DESIGNER_COLUMN, y: anchor.position?.y ?? 0 };
  }
  const maxX = blocks.reduce((m, b) => Math.max(m, b.position?.x ?? 0), -DESIGNER_COLUMN);
  return { x: maxX + DESIGNER_COLUMN, y: blocks[0]?.position?.y ?? 120 };
}

function reachesTarget(graph: ForgeGraph, from: string, to: string): boolean {
  const next = new Map<string, string[]>();
  for (const l of graph.links ?? []) {
    next.set(l.source, [...(next.get(l.source) ?? []), l.target]);
  }
  const stack = [from];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const id = stack.pop() as string;
    if (id === to) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(next.get(id) ?? []));
  }
  return false;
}

export function linkProblem(
  link: { source: string | null; target: string | null },
  graph: ForgeGraph,
  specs: Map<string, ForgeBlockType>,
): string | null {
  const { source, target } = link;
  if (!source || !target) return "Connect a block output to another block input.";
  if (source === target) return "A block cannot feed itself.";
  const blocks = graph.blocks ?? [];
  const from = blocks.find((b) => b.id === source);
  const to = blocks.find((b) => b.id === target);
  if (!from || !to) return "That block no longer exists.";
  const fromSpec = specs.get(from.type);
  const toSpec = specs.get(to.type);
  if (fromSpec && !fromSpec.has_output) return `${fromSpec.label} is the end of the model.`;
  if (toSpec && toSpec.inputs === 0) return `${toSpec.label} receives the input image.`;
  const links = graph.links ?? [];
  if (links.some((l) => l.source === source && l.target === target)) {
    return "Those blocks are already connected.";
  }
  if (toSpec && toSpec.inputs === 1 && links.some((l) => l.target === target)) {
    return `${toSpec.label} accepts one input; use Add or Concat to merge.`;
  }
  if (reachesTarget(graph, target, source)) return "That link would create a cycle.";
  return null;
}

export function problemsByDesignerBlock(problems: ForgeProblem[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const problem of problems) {
    if (!problem.block) continue;
    map.set(problem.block, [...(map.get(problem.block) ?? []), problem.message]);
  }
  return map;
}

export function sameForgeGraph(a: ForgeGraph, b: ForgeGraph): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function toModelCanvas(
  graph: ForgeGraph,
  specs: Map<string, ForgeBlockType>,
  analysis: ForgeAnalysis | undefined,
  selectedId: string | null,
): { nodes: ModelCanvasNode[]; edges: Edge[] } {
  const blocks = graph.blocks ?? [];
  const links = graph.links ?? [];
  const problems = problemsByDesignerBlock(analysis?.problems ?? []);
  const blockMap = new Map(blocks.map((b) => [b.id, b]));

  // Identify secondary links feeding into merge blocks as skip connections.
  const seenMergeTargets = new Set<string>();
  const skipLinkKeys = new Set<string>();
  const skipSourceIds = new Set<string>();
  const skipTargetIds = new Set<string>();

  for (const link of links) {
    const targetBlock = blockMap.get(link.target);
    const targetSpec = targetBlock ? specs.get(targetBlock.type) : undefined;
    if (targetSpec?.category === "merge") {
      if (seenMergeTargets.has(link.target)) {
        skipLinkKeys.add(`${link.source}->${link.target}`);
        skipSourceIds.add(link.source);
        skipTargetIds.add(link.target);
      } else {
        seenMergeTargets.add(link.target);
      }
    }
  }

  const autoPos = hasBlockOverlap(blocks)
    ? autoLayoutNodes(
        blocks.map((b) => ({ id: b.id })),
        links.map((l) => ({ source: l.source, target: l.target })),
        { columnGap: DESIGNER_COLUMN, rowGap: 144 },
      )
    : null;

  const nodes: ModelCanvasNode[] = blocks.map((block) => {
    const spec = specs.get(block.type);
    const blockProblems = problems.get(block.id) ?? [];
    const shape = analysis?.shapes[block.id];
    const resolvedPos = autoPos?.get(block.id) ?? {
      x: block.position?.x ?? 0,
      y: block.position?.y ?? 0,
    };
    return {
      id: block.id,
      type: "model",
      position: resolvedPos,
      selected: block.id === selectedId,
      deletable: block.type !== "input",
      data: {
        category: toModelCategory(spec?.category),
        title: block.label ?? spec?.label ?? block.type,
        detail: describeBlock(block, spec),
        outputShape: formatShape(shape),
        error: blockProblems.length > 0,
        hasInput: (spec?.inputs ?? 1) > 0,
        hasOutput: spec?.has_output ?? true,
        skipSource: skipSourceIds.has(block.id),
        skipTarget: skipTargetIds.has(block.id) || spec?.category === "merge",
      },
    };
  });

  const edges: Edge[] = links.map((link) => {
    const key = `${link.source}->${link.target}`;
    const isSkip = skipLinkKeys.has(key);
    const targetProblems = problems.get(link.target) ?? [];
    const sourceProblems = problems.get(link.source) ?? [];
    const broken = targetProblems.length > 0 && sourceProblems.length === 0;
    const active = link.source === selectedId || link.target === selectedId;

    return {
      id: key,
      source: link.source,
      target: link.target,
      sourceHandle: isSkip ? "skip-out" : undefined,
      targetHandle: isSkip ? "skip-in" : undefined,
      type: "smoothstep",
      label: isSkip ? "skip" : undefined,
      className: broken ? "forge-edge-err" : isSkip || active ? "flow-edge-live" : undefined,
    };
  });

  return { nodes, edges };
}

export function buildDesignerPaletteGroups(
  catalog: ReadonlyArray<ForgeBlockType> | undefined,
  iconForCategory: (category: ForgeBlockType["category"]) => IconName,
): PaletteGroup[] {
  const order: ForgeBlockType["category"][] = ["io", "layers", "blocks", "merge", "resize"];
  const byCategory = new Map<ForgeBlockType["category"], ForgeBlockType[]>();
  for (const spec of Array.isArray(catalog) ? catalog : []) {
    const list = byCategory.get(spec.category) ?? [];
    list.push(spec);
    byCategory.set(spec.category, list);
  }
  return order
    .filter((cat) => (byCategory.get(cat)?.length ?? 0) > 0)
    .map((cat) => {
      const items = byCategory.get(cat) ?? [];
      return {
        id: cat,
        label: items[0]?.category_label ?? cat,
        icon: iconForCategory(cat),
        ai: cat === "blocks",
        items: items.map((spec) => ({
          id: spec.type,
          label: spec.label,
          note: spec.summary,
          ai: cat === "blocks",
          data: spec,
        })),
      };
    });
}

export function parseDroppedBlockId(transfer: DataTransfer): string | null {
  const raw = transfer.getData("application/siqe-block");
  if (!raw) return null;
  try {
    const item = JSON.parse(raw) as PaletteItem;
    return typeof item.id === "string" ? item.id : null;
  } catch {
    return null;
  }
}

export type MeasuredSizeMap = Record<string, { width?: number; height?: number }>;

export function withMeasuredNodes<N extends { id: string; measured?: { width?: number; height?: number } }>(
  nodes: N[],
  sizes: MeasuredSizeMap,
): N[] {
  return nodes.map((node) => (sizes[node.id] ? { ...node, measured: sizes[node.id] } : node));
}

export function collectMeasuredSizes<
  N extends { id: string; measured?: { width?: number; height?: number } },
>(prev: MeasuredSizeMap, nodes: ReadonlyArray<N>): MeasuredSizeMap {
  const next: MeasuredSizeMap = { ...prev };
  for (const node of nodes) {
    if (node.measured) next[node.id] = node.measured;
  }
  return next;
}
