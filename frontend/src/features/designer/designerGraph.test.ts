import { describe, expect, it } from "vitest";
import type { ForgeAnalysis, ForgeBlockType, ForgeGraph } from "@/lib/api/client";
import { compactCount, formatShape, linkProblem, toModelCanvas } from "./designerGraph";

const SPECS = new Map<string, ForgeBlockType>([
  [
    "input",
    {
      type: "input",
      label: "Input",
      category: "io",
      category_label: "Input and output",
      summary: "Low-res input",
      inputs: 0,
      has_output: true,
      params: [],
    },
  ],
  [
    "conv",
    {
      type: "conv",
      label: "Conv 2D",
      category: "layers",
      category_label: "Layers",
      summary: "Convolution",
      inputs: 1,
      has_output: true,
      params: [],
    },
  ],
  [
    "add",
    {
      type: "add",
      label: "Add",
      category: "merge",
      category_label: "Merge",
      summary: "Skip connection",
      inputs: 2,
      has_output: true,
      params: [],
    },
  ],
  [
    "d2s",
    {
      type: "d2s",
      label: "Depth-to-space",
      category: "resize",
      category_label: "Change size",
      summary: "Pixel shuffle",
      inputs: 1,
      has_output: true,
      params: [],
    },
  ],
]);

describe("designerGraph", () => {
  it("formats shapes, parameter counts, and skip connections for ModelNode", () => {
    const graph: ForgeGraph = {
      version: 1,
      blocks: [
        { id: "inp", type: "input", params: { color: "rgb" }, position: { x: 0, y: 0 } },
        { id: "c1", type: "conv", params: { filters: 64, kernel: 3 }, position: { x: 0, y: 100 } },
        { id: "c2", type: "conv", params: { filters: 64, kernel: 3 }, position: { x: 0, y: 200 } },
        { id: "add", type: "add", params: {}, position: { x: 0, y: 300 } },
        { id: "d2s", type: "d2s", params: { factor: 4 }, position: { x: 0, y: 400 } },
      ],
      links: [
        { source: "inp", target: "c1" },
        { source: "c1", target: "c2" },
        { source: "c2", target: "add" },
        { source: "c1", target: "add" },
        { source: "add", target: "d2s" },
      ],
    };
    const analysis: ForgeAnalysis = {
      graph,
      shapes: {
        inp: { channels: 3, scale: "1" },
        c1: { channels: 64, scale: "1" },
        c2: { channels: 64, scale: "1" },
        add: { channels: 64, scale: "1" },
        d2s: { channels: 3, scale: "4" },
      },
      problems: [],
      stats: {
        params: 660_000,
        macs_per_pixel: 100,
        gmacs_per_megapixel: 1,
        scale: 4,
        color: "rgb",
        layers: 4,
        train_memory_mb: 512,
        patch_multiple: 1,
        context: 12,
      },
    };

    const { nodes, edges } = toModelCanvas(graph, SPECS, analysis, "c1");
    expect(nodes.find((n) => n.id === "c1")?.data.outputShape).toBe("64 × H × W");
    expect(nodes.find((n) => n.id === "c1")?.data.skipSource).toBe(true);
    expect(nodes.find((n) => n.id === "add")?.data.skipTarget).toBe(true);
    expect(nodes.find((n) => n.id === "d2s")?.data.outputShape).toBe("3 × 4H × 4W");

    const skipEdge = edges.find((e) => e.id === "c1->add");
    expect(skipEdge?.sourceHandle).toBe("skip-out");
    expect(skipEdge?.targetHandle).toBe("skip-in");
    expect(skipEdge?.label).toBe("skip");

    expect(compactCount(660_000)).toBe("660 k");
    expect(compactCount(1_250_000)).toBe("1.25 M");
    expect(formatShape({ channels: 3, scale: "4" })).toBe("3 × 4H × 4W");
  });

  it("rejects self-loops, cycles, and multiple inputs on single-input blocks", () => {
    const graph: ForgeGraph = {
      version: 1,
      blocks: [
        { id: "inp", type: "input", params: {} },
        { id: "c1", type: "conv", params: {} },
        { id: "c2", type: "conv", params: {} },
      ],
      links: [
        { source: "inp", target: "c1" },
        { source: "c1", target: "c2" },
      ],
    };

    expect(linkProblem({ source: "c1", target: "c1" }, graph, SPECS)).toContain("itself");
    expect(linkProblem({ source: "inp", target: "c2" }, graph, SPECS)).toContain("one input");
    expect(linkProblem({ source: "c2", target: "inp" }, graph, SPECS)).toContain("input image");
  });
});
