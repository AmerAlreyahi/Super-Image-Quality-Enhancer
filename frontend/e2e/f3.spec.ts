import { expect, type Page, test } from "@playwright/test";

const VIEWPORTS = [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
] as const;

const SAMPLE_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEklEQVR42mP8z8AARwzEcIIKAAoQAQXt2L0VAAAAAElFTkSuQmCC";

const INITIAL_RUN = {
  id: "run-1",
  project_id: "proj-1",
  project_name: "Harbour-SR v3",
  dataset_id: "ds-1",
  job_id: "job-train-1",
  scale: 4,
  color: "rgb",
  settings: {
    steps: 4000,
    batch: 16,
    patch: 128,
    lr: 0.0002,
    loss: "l1",
    val_every: 250,
    seed: 0,
    precision: "auto",
  },
  state: "running",
  paused: true,
  step: 1400,
  total_steps: 4000,
  batch: 16,
  accumulate: 1,
  device: "NVIDIA RTX 3090",
  last_loss: 0.021,
  best_psnr: 31.8,
  best_ssim: 0.912,
  best_step: 1400,
  bicubic_psnr: 28.6,
  notes: ["Run started from Model designer", "Checkpoint saved at step 1400"],
  error: null,
  model_id: null,
  sample_url: null,
  onnx: null,
  created_at: "2026-12-16T09:00:00Z",
  started_at: "2026-12-16T09:05:00Z",
  finished_at: null,
};

const INITIAL_METRICS = [
  { step: 250, kind: "val", loss: 0.048, psnr: 27.4, ssim: 0.84, lr: 0.0002 },
  { step: 750, kind: "val", loss: 0.031, psnr: 30.1, ssim: 0.885, lr: 0.00018 },
  { step: 1400, kind: "val", loss: 0.021, psnr: 31.8, ssim: 0.912, lr: 0.00015 },
];

const INITIAL_DATASET = {
  id: "ds-1",
  name: "Harbour scans",
  source: { kind: "folder", folder: "/data/harbour" },
  settings: {
    crop: 256,
    crops_per_image: 8,
    min_width: 600,
    min_height: 300,
    val_every: 10,
    max_images: 2000,
  },
  degradation: {
    blur: { low: 0.2, high: 1.5 },
    noise: { low: 0, high: 8 },
    jpeg: { low: 60, high: 95 },
    blur_chance: 0.7,
    noise_chance: 0.5,
    jpeg_chance: 0.6,
  },
  state: "succeeded",
  job_id: null,
  images: 300,
  skipped: 2,
  train_crops: 2400,
  val_crops: 240,
  size_bytes: 420_000_000,
  error: null,
  created_at: "2026-12-15T10:00:00Z",
  updated_at: "2026-12-16T08:00:00Z",
};

const INITIAL_MODELS = [
  {
    id: "esrgan-x4",
    name: "Real-ESRGAN x4plus",
    task: "upscale",
    task_label: "Upscale ×4",
    arch: "rrdb",
    scale: 4,
    summary: "The all-rounder for photos. Best detail, slower.",
    license: "BSD-3-Clause",
    license_url: "https://opensource.org/licenses/BSD-3-Clause",
    homepage: "https://github.com/xinntao/Real-ESRGAN",
    size_bytes: 67 * 1024 * 1024,
    channels: "rgb",
    speed: "balanced",
    recommended: true,
    tags: ["photo"],
    status: "installed",
    job_id: null,
    error: null,
    installed_at: "2026-12-14T10:00:00Z",
    runs: 4,
    calibrated: ["RTX 3090"],
    source: "catalog",
  },
  {
    id: "esrgan-x2",
    name: "Real-ESRGAN x2plus",
    task: "upscale",
    task_label: "Upscale ×2",
    arch: "rrdb",
    scale: 2,
    summary: "Gentle ×2 for prints and screens.",
    license: "BSD-3-Clause",
    license_url: "https://opensource.org/licenses/BSD-3-Clause",
    homepage: "https://github.com/xinntao/Real-ESRGAN",
    size_bytes: 67 * 1024 * 1024,
    channels: "rgb",
    speed: "fast",
    recommended: false,
    tags: ["print"],
    status: "available",
    job_id: null,
    error: null,
    installed_at: null,
    runs: 0,
    calibrated: [],
    source: "catalog",
  },
  {
    id: "scunet",
    name: "SCUNet denoise",
    task: "denoise",
    task_label: "Denoise",
    arch: "scunet",
    scale: 1,
    summary: "Cleans grain from low-light photos.",
    license: "Apache-2.0",
    license_url: "https://opensource.org/licenses/Apache-2.0",
    homepage: "https://github.com/cszn/SCUNet",
    size_bytes: 72 * 1024 * 1024,
    channels: "rgb",
    speed: "fast",
    recommended: false,
    tags: ["denoise"],
    status: "downloading",
    job_id: "job-dl-scunet",
    error: null,
    installed_at: null,
    runs: 0,
    calibrated: [],
    source: "catalog",
  },
  {
    id: "clip-vit",
    name: "CLIP ViT-B/32 search",
    task: "embed",
    task_label: "Search and tags",
    arch: "clip",
    scale: 1,
    summary: "Search and auto-tags for connected apps.",
    license: "MIT",
    license_url: "https://opensource.org/licenses/MIT",
    homepage: "https://github.com/openai/CLIP",
    size_bytes: 600 * 1024 * 1024,
    channels: "rgb",
    speed: "fast",
    recommended: false,
    tags: ["search"],
    status: "installed",
    job_id: null,
    error: null,
    installed_at: "2026-12-14T10:00:00Z",
    runs: 1,
    calibrated: [],
    source: "catalog",
  },
];

async function settle(page: Page) {
  await page.waitForLoadState("domcontentloaded");
  await page.getByRole("navigation", { name: "Main" }).first().waitFor({ state: "visible" });
  await Promise.race([page.evaluate(() => document.fonts.ready), page.waitForTimeout(500)]);
}

async function installF3Mocks(page: Page) {
  const calls: string[] = [];
  let run = structuredClone(INITIAL_RUN);
  const datasets: Array<Record<string, unknown>> = [structuredClone(INITIAL_DATASET)];
  let models: Array<Record<string, unknown>> = structuredClone(INITIAL_MODELS);
  let apiKeys = [
    {
      id: "k-nyra",
      name: "Nyra library",
      prefix: "siqe_abc",
      created_at: "2026-12-15T10:00:00Z",
      last_used_at: null,
      revoked_at: null,
    },
  ];

  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const method = req.method();

    if (path === "/api/auth/status") {
      return route.fulfill({ json: { mode: "open", signed_in: true } });
    }
    if (path === "/api/events/stream") {
      return route.fulfill({ status: 204, body: "" });
    }
    if (
      path === "/api/assets" ||
      path === "/api/flows" ||
      path === "/api/forge/projects" ||
      path.endsWith("/events")
    ) {
      return route.fulfill({ json: [] });
    }
    if (path === "/api/settings") {
      return route.fulfill({ json: { items: [], pending_restart: false } });
    }
    if (path === "/api/jobs") {
      return route.fulfill({
        json: [
          {
            id: "job-dl-scunet",
            kind: "model.install",
            state: "running",
            progress: 0.64,
            detail: "Downloading SCUNet",
            created_at: "2026-12-16T09:00:00Z",
          },
        ],
      });
    }
    if (path === "/api/jobs/self-test" && method === "POST") {
      calls.push("POST /api/jobs/self-test");
      return route.fulfill({
        json: { id: "job-self-1", kind: "system.self_test", state: "queued", progress: 0 },
      });
    }
    if (path === "/api/system") {
      return route.fulfill({
        json: {
          version: "0.4.2",
          environment: "local",
          legacy_workspaces: false,
          services: { database: true, temporal: false, events: true },
          api: {
            cpu: { logical_cores: 16, usable_cores: 16, load_percent: 18 },
            memory: {
              total_bytes: 32 * 1024 ** 3,
              available_bytes: 24 * 1024 ** 3,
              limited_by_container: false,
            },
            disk: {
              path: "/data",
              total_bytes: 100 * 1024 ** 3,
              free_bytes: 40 * 1024 ** 3,
              free_ratio: 0.4,
            },
          },
          workers: [
            {
              id: "gpu-0",
              kind: "gpu",
              hostname: "local",
              version: "0.4.2",
              online: true,
              last_seen: "2026-12-16T10:00:00Z",
              started_at: "2026-12-16T08:00:00Z",
              info: {
                gpus: [
                  {
                    index: 0,
                    name: "NVIDIA RTX 3090",
                    memory_total_bytes: 24 * 1024 ** 3,
                    memory_used_bytes: 6 * 1024 ** 3,
                    memory_free_bytes: 18 * 1024 ** 3,
                    utilization_percent: 42,
                    temperature_c: 58,
                    driver_version: "560.35",
                  },
                ],
              },
            },
          ],
        },
      });
    }
    if (path === "/api/updates") {
      return route.fulfill({
        json: {
          current_version: "0.4.2",
          latest_version: "0.4.2",
          update_available: false,
          newer: [],
          current: null,
          checked_at: "2026-12-16T09:00:00Z",
          error: null,
          repo_url: "",
          releases_url: "",
        },
      });
    }
    if (path === "/api/keys" && method === "GET") {
      return route.fulfill({ json: apiKeys });
    }
    if (path === "/api/keys" && method === "POST") {
      const body = (req.postDataJSON() ?? {}) as { name?: string };
      calls.push(`POST /api/keys:${body.name}`);
      const created = {
        id: "k-new",
        name: body.name ?? "App",
        prefix: "siqe_live",
        created_at: "2026-12-16T10:05:00Z",
        last_used_at: null,
        revoked_at: null,
        secret: "siqe_live_secret_once",
      };
      apiKeys = [created, ...apiKeys];
      return route.fulfill({ json: created });
    }
    if (path.startsWith("/api/keys/") && method === "DELETE") {
      const keyId = path.split("/").pop() ?? "";
      calls.push(`DELETE /api/keys/${keyId}`);
      apiKeys = apiKeys.filter((k) => k.id !== keyId);
      return route.fulfill({ status: 204, body: "" });
    }
    if (path === "/api/forge/runs") {
      return route.fulfill({ json: [run] });
    }
    if (path === "/api/forge/runs/run-1") {
      return route.fulfill({ json: { run, metrics: INITIAL_METRICS } });
    }
    if (path === "/api/forge/runs/run-1/resume" && method === "POST") {
      calls.push("POST /api/forge/runs/run-1/resume");
      run = { ...run, paused: false, state: "running" };
      return route.fulfill({ json: run });
    }
    if (path === "/api/forge/runs/run-1/onnx" && method === "POST") {
      calls.push("POST /api/forge/runs/run-1/onnx");
      return route.fulfill({
        json: { job: { id: "job-onnx", kind: "forge.onnx", state: "queued", progress: 0 } },
      });
    }
    if (path === "/api/forge/runs/run-1/publish" && method === "POST") {
      calls.push("POST /api/forge/runs/run-1/publish");
      return route.fulfill({
        json: { job: { id: "job-pub", kind: "forge.publish", state: "queued", progress: 0 } },
      });
    }
    if (path === "/api/forge/datasets" && method === "GET") {
      return route.fulfill({ json: datasets });
    }
    if (path === "/api/forge/datasets" && method === "POST") {
      const body = (req.postDataJSON() ?? {}) as { name?: string; source?: Record<string, unknown> };
      calls.push(`POST /api/forge/datasets:${body.name}`);
      const created = {
        ...INITIAL_DATASET,
        id: "ds-2",
        name: body.name ?? "New dataset",
        source: body.source ?? { kind: "folder", folder: "/scans" },
        train_crops: 800,
      };
      datasets.push(created);
      return route.fulfill({ json: created });
    }
    if (path === "/api/forge/datasets/ds-1/degradation" && method === "PUT") {
      calls.push("PUT /api/forge/datasets/ds-1/degradation");
      return route.fulfill({ json: datasets[0] });
    }
    if (path === "/api/forge/datasets/ds-1/rebuild" && method === "POST") {
      calls.push("POST /api/forge/datasets/ds-1/rebuild");
      return route.fulfill({ json: datasets[0] });
    }
    if (path === "/api/forge/datasets/ds-1/preview") {
      return route.fulfill({
        status: 200,
        contentType: "image/png",
        body: Buffer.from(SAMPLE_PNG_BASE64, "base64"),
      });
    }
    if (path === "/api/models" && method === "GET") {
      return route.fulfill({ json: models });
    }
    if (path === "/api/models/esrgan-x2/install" && method === "POST") {
      calls.push("POST /api/models/esrgan-x2/install");
      const updated = { ...models[1], status: "downloading", job_id: "job-dl-x2" };
      models = models.map((m) => (m.id === "esrgan-x2" ? updated : m));
      return route.fulfill({
        json: {
          model: updated,
          job: { id: "job-dl-x2", kind: "model.install", state: "running", progress: 0.1 },
        },
      });
    }
    if (path === "/api/models/esrgan-x4" && method === "DELETE") {
      calls.push("DELETE /api/models/esrgan-x4");
      models = models.map((m) => (m.id === "esrgan-x4" ? { ...m, status: "available" } : m));
      return route.fulfill({ status: 204, body: "" });
    }
    if (path === "/api/models/onnx" && method === "POST") {
      calls.push("POST /api/models/onnx");
      const uploadedModel = {
        ...INITIAL_MODELS[0],
        id: "user-anime",
        name: "anime-lines-x2",
        source: "user",
        status: "installed",
      };
      models = [uploadedModel, ...models];
      return route.fulfill({ json: { model: uploadedModel, job: null } });
    }

    return route.fulfill({ json: {} });
  });

  return { calls };
}

test.describe("Phase F3 Training, Datasets, Models & live Settings", () => {
  for (const viewport of VIEWPORTS) {
    test(`zero page scroll across /training, /datasets, /models at ${viewport.width}x${viewport.height}`, async ({
      page,
    }) => {
      await installF3Mocks(page);
      await page.setViewportSize(viewport);

      for (const routePath of ["/training", "/datasets", "/models"]) {
        await page.goto(routePath, { waitUntil: "domcontentloaded" });
        await settle(page);

        const noScroll = await page.evaluate(
          () => (document.scrollingElement?.scrollHeight ?? 0) <= window.innerHeight,
        );
        expect(noScroll, `${routePath} overflows viewport at ${viewport.width}x${viewport.height}`).toBe(
          true,
        );
      }
    });
  }

  test("Training: KPIs, MetricChart, Resume, Export ONNX, Publish, and Log side panel", async ({ page }) => {
    const { calls } = await installF3Mocks(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/training", { waitUntil: "domcontentloaded" });
    await settle(page);

    await expect(page.getByText("Harbour-SR v3").first()).toBeVisible();
    await expect(page.getByText("31.8 dB now")).toBeVisible();
    await expect(page.getByText("What happened")).toBeVisible();

    await page.getByRole("button", { name: "Resume now" }).click();
    await expect.poll(() => calls.includes("POST /api/forge/runs/run-1/resume")).toBe(true);

    await page.getByRole("button", { name: "Export ONNX" }).click();
    await expect.poll(() => calls.includes("POST /api/forge/runs/run-1/onnx")).toBe(true);

    await page.getByRole("button", { name: "Publish to Enhance" }).click();
    const modal = page.getByRole("dialog", { name: "Publish model to Enhance" });
    await expect(modal).toBeVisible();
    await modal.getByRole("button", { name: "Publish model" }).click();
    await expect.poll(() => calls.includes("POST /api/forge/runs/run-1/publish")).toBe(true);
    await expect(modal).toBeHidden();
  });

  test("Datasets: Clean vs Damaged view, degradation sliders + rebuild, and folder modal", async ({
    page,
  }) => {
    const { calls } = await installF3Mocks(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/datasets", { waitUntil: "domcontentloaded" });
    await settle(page);

    await expect(page.getByText("Harbour scans").first()).toBeVisible();
    await expect(page.getByText("How crops are damaged")).toBeVisible();

    await page.getByRole("radio", { name: "As the model sees it" }).click();
    await expect(page.getByText(/Simulated damage:/)).toBeVisible();

    const blurSlider = page.getByRole("slider", { name: "Blur" });
    await blurSlider.fill("2.5");
    await page.getByRole("button", { name: "Rebuild crops" }).click();
    await expect.poll(() => calls.includes("PUT /api/forge/datasets/ds-1/degradation")).toBe(true);
    await expect.poll(() => calls.includes("POST /api/forge/datasets/ds-1/rebuild")).toBe(true);

    await page.getByRole("button", { name: "New from a folder" }).click();
    const dialog = page.getByRole("dialog", { name: "New dataset from a folder" });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Dataset name").fill("Evening scans");
    await dialog.getByRole("button", { name: "Create dataset" }).click();
    await expect.poll(() => calls.includes("POST /api/forge/datasets:Evening scans")).toBe(true);
  });

  test("Models: Table/Grid/Board views, task filters, Install/Remove, and Add ONNX modal", async ({
    page,
  }) => {
    const { calls } = await installF3Mocks(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/models", { waitUntil: "domcontentloaded" });
    await settle(page);

    await expect(page.getByText("Real-ESRGAN x4plus").first()).toBeVisible();
    await expect(page.getByText("40.0 GB free")).toBeVisible();

    // Switch Table -> Grid -> Board
    await page.getByRole("button", { name: "Grid" }).click();
    await page.getByRole("button", { name: "Board" }).click();
    await expect(page.getByText("Not installed").first()).toBeVisible();
    await expect(page.getByText("Downloading").first()).toBeVisible();
    await page.getByRole("button", { name: "Table" }).click();

    // Filter to Upscale
    await page.getByRole("button", { name: "Upscale", exact: true }).click();
    await expect(page.getByText("CLIP ViT-B/32 search")).toBeHidden();
    await page.getByRole("button", { name: /^All / }).click();

    // Install available model & Remove installed model
    await page.getByText("Real-ESRGAN x2plus").first().click();
    await page.getByRole("button", { name: "Install", exact: true }).click();
    await expect.poll(() => calls.includes("POST /api/models/esrgan-x2/install")).toBe(true);

    await page.getByText("Real-ESRGAN x4plus").first().click();
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await page.getByRole("button", { name: "Remove model", exact: true }).click();
    await expect.poll(() => calls.includes("DELETE /api/models/esrgan-x4")).toBe(true);

    // Add ONNX model modal
    await page.getByRole("button", { name: "Add an ONNX model" }).click();
    const onnxDialog = page.getByRole("dialog", { name: "Add an ONNX model" });
    await expect(onnxDialog).toBeVisible();
    await onnxDialog.locator("input[type='file']").setInputFiles({
      name: "anime-lines-x2.onnx",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("onnx-stub"),
    });
    await onnxDialog.getByRole("button", { name: /Upload/i }).click();
    await expect.poll(() => calls.includes("POST /api/models/onnx")).toBe(true);
    await expect(onnxDialog).toBeHidden();
  });

  test("Settings: Connected apps create/revoke key & About self-test", async ({ page }) => {
    const { calls } = await installF3Mocks(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await settle(page);

    await page.getByRole("button", { name: "Settings" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByRole("button", { name: "Connected apps" }).click();
    await expect(dialog.getByText("Nyra library", { exact: true })).toBeVisible();

    await dialog.getByRole("button", { name: "Connect", exact: true }).click();
    await dialog.getByLabel("App name").fill("Desktop script");
    await dialog.getByRole("button", { name: "Create key" }).click();
    await expect.poll(() => calls.includes("POST /api/keys:Desktop script")).toBe(true);
    await expect(dialog.getByText("siqe_live_secret_once")).toBeVisible();

    await dialog.getByRole("button", { name: "Revoke" }).last().click();
    await page.getByRole("button", { name: "Revoke key", exact: true }).click();
    await expect.poll(() => calls.includes("DELETE /api/keys/k-nyra")).toBe(true);

    await dialog.getByRole("button", { name: "About" }).click();
    await expect(dialog.getByText("Version 0.4.2")).toBeVisible();
    await expect(dialog.getByText("Up to date")).toBeVisible();
    await dialog.getByRole("button", { name: "Run again" }).click();
    await expect.poll(() => calls.includes("POST /api/jobs/self-test")).toBe(true);
  });
});
