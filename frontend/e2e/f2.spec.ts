import { expect, type Page, test } from "@playwright/test";

const VIEWPORTS = [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
] as const;

const FLOW_CATALOG = [
  {
    type: "input",
    label: "Folder",
    category: "input",
    category_label: "Input",
    summary: "Watch or pick images",
    ai: false,
    inputs: 0,
    outputs: ["out"],
    queue: "none",
    transforms: false,
    writes_library: false,
    params: [{ name: "folder", label: "Folder", kind: "text", default: "/inbox" }],
  },
  {
    type: "upscale",
    label: "AI Upscale",
    category: "ai",
    category_label: "AI",
    summary: "Run an installed super-resolution model.",
    ai: true,
    inputs: 1,
    outputs: ["out"],
    queue: "gpu",
    transforms: true,
    writes_library: false,
    params: [
      {
        name: "model",
        label: "Model",
        kind: "model",
        task: "upscale",
        default: "realesrgan-x4",
      },
      {
        name: "scale",
        label: "Scale",
        kind: "choice",
        default: "4",
        choices: [
          { value: "2", label: "×2" },
          { value: "4", label: "×4" },
        ],
      },
    ],
  },
  {
    type: "save",
    label: "Save files",
    category: "output",
    category_label: "Output",
    summary: "Write output files",
    ai: false,
    inputs: 1,
    outputs: [],
    queue: "cpu",
    transforms: false,
    writes_library: false,
    params: [{ name: "format", label: "Format", kind: "text", default: "png" }],
  },
];

const INITIAL_FLOWS = [
  {
    id: "flow-1",
    name: "Portrait cleanup",
    description: "Upscale and export incoming scans",
    ai: true,
    watch_folder: "/inbox",
    updated_at: "2026-12-16T10:00:00Z",
    document: {
      version: 1,
      nodes: [
        { id: "n1", type: "input", position: { x: 80, y: 120 }, params: { folder: "/inbox" } },
        {
          id: "n2",
          type: "upscale",
          label: "AI Upscale",
          position: { x: 340, y: 120 },
          params: { model: "realesrgan-x4", scale: "4" },
        },
        { id: "n3", type: "save", position: { x: 600, y: 120 }, params: { format: "png" } },
      ],
      edges: [
        { source: "n1", target: "n2", port: "out" },
        { source: "n2", target: "n3", port: "out" },
      ],
    },
  },
];

const FORGE_CATALOG = [
  {
    type: "input",
    label: "Image input",
    category: "io",
    category_label: "Input / Output",
    summary: "RGB image tensor",
    inputs: 0,
    outputs: 1,
    params: [{ name: "channels", label: "Channels", kind: "integer", default: 3, min: 1, max: 4 }],
  },
  {
    type: "conv",
    label: "Conv 3×3",
    category: "layers",
    category_label: "Layers",
    summary: "2D convolution",
    inputs: 1,
    outputs: 1,
    params: [{ name: "filters", label: "Filters", kind: "integer", default: 64, min: 16, max: 256 }],
  },
  {
    type: "resblock",
    label: "ResBlock × 4",
    category: "blocks",
    category_label: "Residual blocks",
    summary: "Residual feature stack",
    inputs: 1,
    outputs: 1,
    params: [{ name: "filters", label: "Filters", kind: "integer", default: 64, min: 16, max: 256 }],
  },
  {
    type: "d2s",
    label: "PixelShuffle ×4",
    category: "resize",
    category_label: "Resize",
    summary: "Sub-pixel upscaler",
    inputs: 1,
    outputs: 1,
    params: [{ name: "factor", label: "Factor", kind: "integer", default: 4, min: 2, max: 4 }],
  },
  {
    type: "output",
    label: "Image output",
    category: "io",
    category_label: "Input / Output",
    summary: "RGB image output",
    inputs: 1,
    outputs: 0,
    params: [],
  },
];

const INITIAL_GRAPH = {
  version: 1,
  blocks: [
    { id: "b1", type: "input", position: { x: 60, y: 120 }, params: { channels: 3 } },
    {
      id: "b2",
      type: "resblock",
      label: "ResBlock × 4",
      position: { x: 300, y: 120 },
      params: { filters: 64 },
    },
    { id: "b3", type: "d2s", position: { x: 540, y: 120 }, params: { factor: 4 } },
    { id: "b4", type: "output", position: { x: 780, y: 120 }, params: {} },
  ],
  links: [
    { source: "b1", target: "b2" },
    { source: "b2", target: "b3" },
    { source: "b3", target: "b4" },
  ],
};

const INITIAL_PROJECT = {
  id: "proj-1",
  name: "SR-Compact x4",
  description: "Fast 4x super-resolution architecture",
  updated_at: "2026-12-16T10:00:00Z",
  graph: INITIAL_GRAPH,
  analysis: {
    graph: INITIAL_GRAPH,
    shapes: {
      b1: { channels: 3, scale: "1" },
      b2: { channels: 64, scale: "1" },
      b3: { channels: 3, scale: "4" },
      b4: { channels: 3, scale: "4" },
    },
    stats: {
      params: 42000,
      macs_per_pixel: 100,
      gmacs_per_megapixel: 1,
      scale: 4,
      color: "rgb",
      layers: 4,
      train_memory_mb: 840,
      patch_multiple: 1,
      context: 12,
    },
    problems: [],
  },
};

const FORGE_TEMPLATES = [
  {
    id: "tpl-unet",
    name: "Portrait U-Net",
    summary: "96-channel denoising residual backbone",
    scale: 2,
    params: 96000,
    graph: {
      version: 1,
      blocks: [
        { id: "t1", type: "input", position: { x: 80, y: 120 }, params: { channels: 3 } },
        {
          id: "t2",
          type: "resblock",
          label: "Wide ResBlock",
          position: { x: 340, y: 120 },
          params: { filters: 96 },
        },
        { id: "t3", type: "output", position: { x: 600, y: 120 }, params: {} },
      ],
      links: [
        { source: "t1", target: "t2" },
        { source: "t2", target: "t3" },
      ],
    },
  },
];

interface RecordedRunRequest {
  flowId: string;
  dry_run: boolean;
}

async function settle(page: Page) {
  await page.waitForLoadState("domcontentloaded");
  await page.getByRole("navigation", { name: "Main" }).first().waitFor({ state: "visible" });
  await Promise.race([page.evaluate(() => document.fonts.ready), page.waitForTimeout(500)]);
}

async function installApiMocks(page: Page) {
  const flowRunsRequested: RecordedRunRequest[] = [];
  const recentRuns: Array<Record<string, unknown>> = [];

  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();

    if (path === "/api/auth/status") {
      return route.fulfill({ json: { mode: "open", signed_in: true } });
    }
    if (path === "/api/events/stream") {
      return route.fulfill({ status: 204, body: "" });
    }
    if (path === "/api/models") {
      return route.fulfill({
        json: [{ id: "realesrgan-x4", name: "RealESRGAN x4", task: "upscale", installed: true, scale: 4 }],
      });
    }
    if (path === "/api/jobs" || path === "/api/assets" || path === "/api/forge/datasets") {
      return route.fulfill({ json: [] });
    }
    if (path === "/api/flows/catalog") {
      return route.fulfill({ json: FLOW_CATALOG });
    }
    if (path === "/api/flows") {
      return route.fulfill({ json: INITIAL_FLOWS });
    }
    if (path === "/api/flows/runs/recent") {
      return route.fulfill({ json: recentRuns });
    }
    if (path.startsWith("/api/flows/") && path.endsWith("/runs") && method === "POST") {
      const flowId = path.split("/")[3] ?? "flow-1";
      const body = (req.postDataJSON() ?? {}) as { dry_run?: boolean };
      const dryRun = Boolean(body.dry_run);
      flowRunsRequested.push({ flowId, dry_run: dryRun });
      const created = {
        id: `run-${flowRunsRequested.length}`,
        flow_id: flowId,
        flow_name: "Portrait cleanup",
        kind: dryRun ? "dry" : "batch",
        dry_run: dryRun,
        done: 0,
        total: 4,
        failed: 0,
        created_at: new Date().toISOString(),
      };
      recentRuns.unshift(created);
      return route.fulfill({ json: { run: created, job_id: `job-${flowRunsRequested.length}` } });
    }
    if (path === "/api/forge/catalog") {
      return route.fulfill({ json: FORGE_CATALOG });
    }
    if (path === "/api/forge/templates") {
      return route.fulfill({ json: FORGE_TEMPLATES });
    }
    if (path === "/api/forge/projects") {
      return route.fulfill({ json: [INITIAL_PROJECT] });
    }
    if (path === "/api/forge/check" && method === "POST") {
      const body = (req.postDataJSON() ?? {}) as {
        graph?: {
          version?: number;
          blocks?: Array<{ id: string; type: string; params?: Record<string, unknown> }>;
          links?: Array<{ source: string; target: string }>;
        };
      };
      const blocks = body.graph?.blocks ?? [];
      const shapes: Record<string, { channels: number; scale: string }> = {};
      let maxScale = 1;
      for (const b of blocks) {
        if (b.type === "input") {
          shapes[b.id] = { channels: Number(b.params?.channels ?? 3), scale: "1" };
        } else if (b.type === "d2s") {
          const s = Number(b.params?.factor ?? 4);
          maxScale = Math.max(maxScale, s);
          shapes[b.id] = { channels: 3, scale: String(s) };
        } else if (b.type === "output") {
          shapes[b.id] = { channels: 3, scale: String(maxScale) };
        } else {
          shapes[b.id] = { channels: Number(b.params?.filters ?? 64), scale: "1" };
        }
      }
      const isWide = blocks.some((b) => Number(b.params?.filters) === 96);
      return route.fulfill({
        json: {
          graph: body.graph ?? INITIAL_GRAPH,
          shapes,
          stats: {
            params: isWide ? 96000 : 42000,
            macs_per_pixel: 100,
            gmacs_per_megapixel: 1,
            scale: isWide ? 2 : maxScale,
            color: "rgb",
            layers: blocks.length,
            train_memory_mb: isWide ? 1120 : 840,
            patch_multiple: 1,
            context: 12,
          },
          problems: [],
        },
      });
    }
    if (path === "/api/forge/projects/proj-1/code") {
      return route.fulfill({
        json: {
          filename: "sr_compact_x4.py",
          code: "import torch\nimport torch.nn as nn\n\nclass SRCompactX4(nn.Module):\n    def forward(self, x):\n        return x\n",
        },
      });
    }
    return route.fulfill({ json: {} });
  });

  return { flowRunsRequested };
}

test.describe("Phase F2 Flows & Model designer", () => {
  for (const viewport of VIEWPORTS) {
    test(`zero page scroll & collapsed 64px sidebar at ${viewport.width}x${viewport.height}`, async ({
      page,
    }) => {
      await installApiMocks(page);
      await page.setViewportSize(viewport);

      for (const routePath of ["/flows", "/designer"]) {
        await page.goto(routePath, { waitUntil: "domcontentloaded" });
        await settle(page);

        const nav = page.getByRole("navigation", { name: "Main" }).first();
        const box = await nav.boundingBox();
        expect(Math.round(box?.width ?? 0)).toBe(64);

        const noScroll = await page.evaluate(
          () => (document.scrollingElement?.scrollHeight ?? 0) <= window.innerHeight,
        );
        expect(noScroll, `${routePath} overflows viewport at ${viewport.width}x${viewport.height}`).toBe(
          true,
        );
      }
    });
  }

  test("Flows canvas: palette, node selection, inspector toggle/tabs, Dry run & Run", async ({ page }) => {
    const { flowRunsRequested } = await installApiMocks(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/flows", { waitUntil: "domcontentloaded" });
    await settle(page);

    await expect(page.getByRole("button", { name: "Flow", exact: true })).toContainText("Portrait cleanup");
    await expect(page.getByText("Watching /inbox")).toBeVisible();
    await expect(page.getByText("Check passed")).toBeVisible();

    await page.getByRole("button", { name: "Open the blocks panel" }).click();
    await expect(page.getByLabel("Find a block")).toBeVisible();
    await page.getByRole("button", { name: "Collapse the blocks panel" }).click();
    await expect(page.getByRole("button", { name: "Open the blocks panel" })).toBeVisible();

    await page.locator(".react-flow__node").filter({ hasText: "AI Upscale" }).click();
    const inspector = page.locator("aside[aria-label='Inspector']");
    await expect(inspector).toBeVisible();
    await expect(inspector.getByRole("heading", { name: "AI Upscale" })).toBeVisible();

    await inspector.getByRole("tab", { name: "Runs" }).click();
    await expect(inspector.getByText("No runs yet")).toBeVisible();
    await inspector.getByRole("tab", { name: "Block" }).click();
    await expect(inspector.getByRole("heading", { name: "AI Upscale" })).toBeVisible();

    await page.getByRole("button", { name: "Close the inspector" }).click();
    await expect(inspector).toBeHidden();
    await page.getByRole("button", { name: "Show the inspector" }).click();
    await expect(inspector).toBeVisible();

    await page.getByRole("button", { name: "Dry run" }).click();
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect.poll(() => flowRunsRequested.length).toBe(2);
    expect(flowRunsRequested).toEqual([
      { flowId: "flow-1", dry_run: true },
      { flowId: "flow-1", dry_run: false },
    ]);
  });

  test("Designer canvas: template load, live /api/forge/check shapes, inspector & View code", async ({
    page,
  }) => {
    await installApiMocks(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/designer", { waitUntil: "domcontentloaded" });
    await settle(page);

    await expect(page.getByText("Upscale ×4 · 42 k parameters")).toBeVisible();
    await expect(page.getByText("Every block fits")).toBeVisible();
    await expect(page.getByText("64 × H × W")).toBeVisible();
    await expect(page.getByText("3 × 4H × 4W").first()).toBeVisible();

    await page.getByRole("button", { name: "Open the blocks panel" }).click();
    await expect(page.getByLabel("Find a block")).toBeVisible();
    await page.getByRole("button", { name: "Collapse the blocks panel" }).click();

    await page.locator(".react-flow__node").filter({ hasText: "ResBlock × 4" }).click();
    const inspector = page.locator("aside[aria-label='ResBlock × 4']");
    await expect(inspector).toBeVisible();
    await expect(inspector.getByText("Whole model")).toBeVisible();
    await expect(inspector.getByText("42 k")).toBeVisible();

    await page.getByRole("button", { name: "Close the inspector" }).click();
    await expect(inspector).toBeHidden();
    await page.getByRole("button", { name: "Show the inspector" }).click();
    await expect(inspector).toBeVisible();

    await page.getByRole("button", { name: "Templates" }).click();
    const tplDialog = page.getByRole("dialog", { name: "Architecture templates" });
    await expect(tplDialog).toBeVisible();
    await tplDialog.getByRole("button", { name: /Portrait U-Net/i }).click();
    await expect(tplDialog).toBeHidden();
    await expect(page.getByText("96 × H × W")).toBeVisible();
    await expect(page.getByText("96 k parameters")).toBeVisible();

    await page.getByRole("button", { name: "View code" }).click();
    const codeDialog = page.getByRole("dialog", { name: "Generated PyTorch code" });
    await expect(codeDialog).toBeVisible();
    await expect(codeDialog).toContainText("class SRCompactX4(nn.Module):");
    await codeDialog.getByRole("button", { name: "Close" }).click();
    await expect(codeDialog).toBeHidden();
  });
});
