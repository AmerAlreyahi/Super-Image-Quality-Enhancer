export interface LayoutOptions {
  columnGap?: number;
  rowGap?: number;
  grid?: number;
  originX?: number;
  centerY?: number;
}

const snap = (value: number, grid: number) =>
  grid > 1 ? Math.round(value / grid) * grid : Math.round(value);

/**
 * Arrange a left-to-right DAG into cleanly aligned topological columns snapped to a grid.
 * Isolated orphan nodes (degree 0 when other nodes are linked) are aligned neatly in a lower row.
 */
export function autoLayoutNodes(
  nodes: readonly { id: string }[],
  edges: readonly { source: string; target: string }[],
  opts: LayoutOptions = {},
): Map<string, { x: number; y: number }> {
  const result = new Map<string, { x: number; y: number }>();
  if (nodes.length === 0) return result;

  const columnGap = opts.columnGap ?? 272;
  const rowGap = opts.rowGap ?? 128;
  const grid = opts.grid ?? 16;
  const originX = opts.originX ?? 48;
  const centerY = opts.centerY ?? 192;

  const nodeIds = new Set(nodes.map((n) => n.id));
  const validEdges = edges.filter(
    (e) => nodeIds.has(e.source) && nodeIds.has(e.target) && e.source !== e.target,
  );

  const outgoing = new Map<string, string[]>();
  const degree = new Map<string, number>();
  for (const id of nodeIds) {
    outgoing.set(id, []);
    degree.set(id, 0);
  }
  for (const e of validEdges) {
    outgoing.get(e.source)?.push(e.target);
    degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
    degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
  }

  const hasAnyEdges = validEdges.length > 0;
  const mainNodes = nodes.filter((n) => !hasAnyEdges || (degree.get(n.id) ?? 0) > 0);
  const orphanNodes = hasAnyEdges ? nodes.filter((n) => (degree.get(n.id) ?? 0) === 0) : [];

  const rank = new Map<string, number>(mainNodes.map((n) => [n.id, 0]));
  const maxPasses = Math.max(1, mainNodes.length);
  for (let pass = 0; pass < maxPasses; pass++) {
    let changed = false;
    for (const e of validEdges) {
      const nextRank = (rank.get(e.source) ?? 0) + 1;
      if (nextRank > (rank.get(e.target) ?? 0)) {
        rank.set(e.target, nextRank);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const columns = new Map<number, string[]>();
  for (const n of mainNodes) {
    const col = rank.get(n.id) ?? 0;
    const list = columns.get(col) ?? [];
    list.push(n.id);
    columns.set(col, list);
  }

  let maxMainY = centerY;
  for (const [col, ids] of columns.entries()) {
    const totalHeight = (ids.length - 1) * rowGap;
    const startY = centerY - totalHeight / 2;
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i] as string;
      const x = snap(originX + col * columnGap, grid);
      const y = snap(startY + i * rowGap, grid);
      result.set(id, { x, y });
      maxMainY = Math.max(maxMainY, y);
    }
  }

  if (orphanNodes.length > 0) {
    const orphanY = snap(maxMainY + rowGap * 1.25, grid);
    for (let i = 0; i < orphanNodes.length; i++) {
      const n = orphanNodes[i];
      if (!n) continue;
      result.set(n.id, {
        x: snap(originX + i * columnGap, grid),
        y: orphanY,
      });
    }
  }

  return result;
}
