import { expect, type Page, test } from "@playwright/test";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function settle(page: Page) {
  await page.waitForLoadState("domcontentloaded");
  await page.getByRole("navigation", { name: "Main" }).first().waitFor({ state: "visible" });
  await Promise.race([page.evaluate(() => document.fonts.ready), page.waitForTimeout(500)]);
}

async function assertNoPageScroll(page: Page) {
  const overflow = await page.evaluate(() => {
    const el = document.scrollingElement;
    return {
      scrollHeight: el ? el.scrollHeight : document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
    };
  });
  expect(overflow.scrollHeight).toBeLessThanOrEqual(overflow.innerHeight);
}

async function installApiMocks(page: Page) {
  const nowIso = new Date().toISOString();
  const rootAsset = {
    id: "asset-1",
    original_name: "harbour-dusk.jpg",
    format: "JPEG",
    width: 6000,
    height: 4000,
    bit_depth: 8,
    has_alpha: false,
    size_bytes: 8_200_000,
    status: "ready",
    error: null,
    exif: {},
    has_gps: false,
    preview_width: 1200,
    preview_height: 800,
    created_at: nowIso,
    thumb_url: "/api/assets/asset-1/thumb",
    preview_url: "/api/assets/asset-1/preview",
    dzi_url: null,
    original_url: "/api/assets/asset-1/original",
    parent_id: null,
  };

  const resultAsset = {
    ...rootAsset,
    id: "asset-out-1",
    original_name: "harbour-dusk_x4.png",
    format: "PNG",
    width: 24000,
    height: 16000,
    size_bytes: 182_000_000,
    thumb_url: "/api/assets/asset-out-1/thumb",
    preview_url: "/api/assets/asset-out-1/preview",
    original_url: "/api/assets/asset-out-1/original",
    parent_id: "asset-1",
  };

  const assets = [rootAsset, resultAsset];

  const jobs = [
    {
      id: "job-run",
      kind: "ai.run",
      title: "harbour-dusk_x4.png",
      state: "running",
      progress: 0.62,
      message: "Tile 38 of 61",
      params: { task: "upscale", scale: 4, model_id: "realesrgan-x4plus", asset_id: "asset-1" },
      result: { asset_id: "asset-1" },
      error: null,
      created_at: nowIso,
      started_at: nowIso,
      finished_at: null,
    },
    {
      id: "job-done",
      kind: "ai.run",
      title: "lake-morning_x4.png",
      state: "succeeded",
      progress: 1,
      message: "Done",
      params: { task: "upscale", scale: 4, model_id: "realesrgan-x4plus", app_name: "Nyra" },
      result: { output_asset_id: "asset-out-1", filename: "lake-morning_x4.png" },
      error: null,
      created_at: nowIso,
      started_at: new Date(Date.now() - 31_000).toISOString(),
      finished_at: nowIso,
    },
    {
      id: "job-fail",
      kind: "ai.run",
      title: "scan-panorama_x4.png",
      state: "failed",
      progress: 0.1,
      message: "Not enough GPU memory",
      params: { task: "upscale", scale: 4, model_id: "swinir-m-x4", source_label: "CLI" },
      result: null,
      error: { detail: "Not enough GPU memory", fix: "Try ×2 or run on CPU" },
      created_at: nowIso,
      started_at: new Date(Date.now() - 4_000).toISOString(),
      finished_at: nowIso,
    },
  ];

  const models = [
    {
      id: "realesrgan-x4plus",
      name: "Real-ESRGAN x4plus",
      task: "upscale",
      task_label: "Upscale",
      arch: "rrdb",
      scale: 4,
      summary: "General upscale ×4",
      license: "BSD-3-Clause",
      license_url: "",
      homepage: "",
      size_bytes: 67_000_000,
      channels: "rgb",
      speed: "balanced",
      recommended: true,
      tags: [],
      status: "installed",
      job_id: null,
      error: null,
      installed_at: nowIso,
      runs: 4,
      calibrated: ["cuda"],
      source: "catalog",
    },
    {
      id: "gfpgan-v1.4",
      name: "GFPGAN v1.4",
      task: "face",
      task_label: "Restore faces",
      arch: "gfpgan",
      scale: 1,
      summary: "Face restoration",
      license: "Apache-2.0",
      license_url: "",
      homepage: "",
      size_bytes: 340_000_000,
      channels: "rgb",
      speed: "fast",
      recommended: true,
      tags: [],
      status: "installed",
      job_id: null,
      error: null,
      installed_at: nowIso,
      runs: 1,
      calibrated: ["cuda"],
      source: "catalog",
    },
    {
      id: "lama-erase",
      name: "LaMa object eraser",
      task: "erase",
      task_label: "Erase",
      arch: "lama_onnx",
      scale: 1,
      summary: "Inpainting",
      license: "Apache-2.0",
      license_url: "",
      homepage: "",
      size_bytes: 196_000_000,
      channels: "rgb",
      speed: "fast",
      recommended: true,
      tags: [],
      status: "installed",
      job_id: null,
      error: null,
      installed_at: nowIso,
      runs: 0,
      calibrated: [],
      source: "catalog",
    },
  ];

  let runStarted = false;

  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;

    if (pathname === "/api/auth/status") {
      return route.fulfill({ json: { mode: "open", signed_in: true } });
    }
    if (pathname === "/api/ops") {
      return route.fulfill({
        json: { accepted_extensions: ".png .jpg .jpeg .webp", ops: [], output_formats: [] },
      });
    }
    if (pathname === "/api/system") {
      return route.fulfill({
        json: {
          version: "0.1.0",
          environment: "test",
          legacy_workspaces: false,
          services: { database: true, temporal: false, events: true },
          api: {
            disk: {
              path: "/data",
              total_bytes: 100 * 1024 ** 3,
              free_bytes: 60 * 1024 ** 3,
              free_ratio: 0.6,
            },
          },
          workers: [
            {
              id: "gpu-1",
              kind: "gpu",
              hostname: "local",
              version: "0.1.0",
              online: true,
              last_seen: nowIso,
              started_at: nowIso,
              info: {
                gpus: [
                  {
                    index: 0,
                    name: "RTX 3090",
                    memory_total_bytes: 24 * 1024 ** 3,
                    memory_used_bytes: 6 * 1024 ** 3,
                    memory_free_bytes: 18 * 1024 ** 3,
                    utilization_percent: 45,
                    temperature_c: 58,
                    driver_version: "560",
                  },
                ],
              },
            },
          ],
        },
      });
    }
    if (pathname === "/api/models") {
      return route.fulfill({ json: models });
    }
    if (pathname === "/api/jobs") {
      return route.fulfill({ json: jobs });
    }
    if (pathname === "/api/assets" && req.method() === "GET") {
      const parentId = url.searchParams.get("parent_id");
      if (parentId) {
        return route.fulfill({ json: assets.filter((a) => a.parent_id === parentId) });
      }
      return route.fulfill({ json: assets });
    }
    if (pathname === "/api/assets" && req.method() === "POST") {
      const uploaded = {
        ...rootAsset,
        id: "asset-uploaded",
        original_name: "uploaded-photo.png",
        thumb_url: "/api/assets/asset-uploaded/thumb",
        preview_url: "/api/assets/asset-uploaded/preview",
        original_url: "/api/assets/asset-uploaded/original",
      };
      assets.unshift(uploaded);
      return route.fulfill({ json: { asset: uploaded, duplicate: false, job: null } });
    }
    if (
      pathname.startsWith("/api/assets/") &&
      (pathname.endsWith("/preview") || pathname.endsWith("/thumb"))
    ) {
      return route.fulfill({ contentType: "image/png", body: TINY_PNG });
    }
    if (pathname === "/api/ai/plan" && req.method() === "POST") {
      const body = req.postDataJSON() as { model_id?: string };
      return route.fulfill({
        json: {
          model_id: body.model_id ?? "realesrgan-x4plus",
          task: "upscale",
          scale: 4,
          device: "cuda",
          device_name: "NVIDIA GeForce RTX 3090",
          input_width: 6000,
          input_height: 4000,
          output_width: 24000,
          output_height: 16000,
          output_megapixels: 384,
          bit_depth: 8,
          has_alpha: false,
          tile: 512,
          batch: 1,
          tiles: 61,
          calibrated: true,
          estimated_memory_bytes: Math.round(6.1 * 1024 ** 3),
          disk_bytes: 210 * 1024 ** 2,
          restore_faces: false,
          warnings: [],
        },
      });
    }
    if (pathname === "/api/ai/runs" && req.method() === "POST") {
      runStarted = true;
      return route.fulfill({
        json: {
          job: jobs[0],
          plan: {
            model_id: "realesrgan-x4plus",
            task: "upscale",
            scale: 4,
            device: "cuda",
            device_name: "NVIDIA GeForce RTX 3090",
            input_width: 6000,
            input_height: 4000,
            output_width: 24000,
            output_height: 16000,
            output_megapixels: 384,
            bit_depth: 8,
            has_alpha: false,
            tile: 512,
            batch: 1,
            tiles: 61,
            calibrated: true,
            estimated_memory_bytes: Math.round(6.1 * 1024 ** 3),
            disk_bytes: 210 * 1024 ** 2,
            restore_faces: false,
            warnings: [],
          },
        },
      });
    }
    if (pathname === "/api/events/stream") {
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fulfill({ json: {} });
  });

  return { wasRunStarted: () => runStarted };
}

test.describe("Phase F1 screens", () => {
  test("Home renders KPIs, quick actions, and closable Queue panel with no page scroll", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await installApiMocks(page);
    await page.goto("/");
    await settle(page);

    await expect(page.getByText("Jobs today")).toBeVisible();
    await expect(page.getByText("GPU time today")).toBeVisible();
    await expect(page.getByText("Disk used")).toBeVisible();
    await expect(page.getByText("Models ready")).toBeVisible();

    await expect(page.getByRole("link", { name: /Upscale/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /Restore faces/i })).toBeVisible();

    const closeBtn = page.getByRole("button", { name: /Close the side panel/i });
    const toggleBtn = page.getByRole("button", { name: /Show or hide the side panel/i });
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(closeBtn).toBeHidden();
    await toggleBtn.click();
    await expect(closeBtn).toBeVisible();

    await assertNoPageScroll(page);
  });

  test("Enhance switches tasks, uploads image, plans, runs, and toggles compare modes", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const state = await installApiMocks(page);
    await page.goto("/enhance");
    await settle(page);

    // Plan loads for pre-selected asset & model.
    const planCard = page.getByTestId("enhance-plan");
    await expect(planCard.getByText("RTX 3090")).toBeVisible();
    await expect(planCard.getByText("24,000 × 16,000")).toBeVisible();

    // Switch task chips.
    await page.getByRole("button", { name: "Restore faces" }).click();
    await expect(page.getByRole("button", { name: "Run restore faces" })).toBeVisible();

    await page.getByRole("button", { name: "Erase objects" }).click();
    await expect(page.getByLabel("Erase mask canvas")).toBeVisible();

    // Switch back to Upscale and upload an image.
    await page.getByRole("button", { name: "Upscale" }).click();
    const fileInput = page.getByLabel("Choose image to upload");
    await fileInput.setInputFiles({
      name: "uploaded-photo.png",
      mimeType: "image/png",
      buffer: TINY_PNG,
    });
    await expect(page.getByRole("main").getByText("uploaded-photo.png")).toBeVisible();

    // Select harbour-dusk from filmstrip and trigger Run.
    await page.getByRole("button", { name: "harbour-dusk.jpg" }).click();
    await page.getByRole("button", { name: "Run upscale" }).click();
    await expect.poll(() => state.wasRunStarted()).toBe(true);

    // Switch compare modes.
    await page.getByRole("radio", { name: "Side by side" }).click();
    await expect(page.getByRole("radio", { name: "Side by side" })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("radio", { name: "What changed" }).click();
    await expect(page.getByText("Bright = changed most.")).toBeVisible();
    await page.getByRole("radio", { name: "Split" }).click();

    // Close and reopen Options side panel.
    const closeBtn = page.getByRole("button", { name: /Close the side panel/i });
    const toggleBtn = page.getByRole("button", { name: /Show or hide the side panel/i });
    await closeBtn.click();
    await expect(closeBtn).toBeHidden();
    await toggleBtn.click();
    await expect(closeBtn).toBeVisible();

    await assertNoPageScroll(page);
  });

  test("Results switches and persists all 4 views, filters, and inspects details", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await installApiMocks(page);
    await page.goto("/results");
    await settle(page);

    const viewSwitcher = page.getByRole("group", { name: "Results view mode" });
    for (const mode of ["List", "Grid", "Board", "Table"] as const) {
      await viewSwitcher.getByRole("button", { name: mode }).click();
      await expect(viewSwitcher.getByRole("button", { name: mode })).toHaveAttribute("aria-pressed", "true");
    }

    // Persist Board across reload.
    await viewSwitcher.getByRole("button", { name: "Board" }).click();
    await page.reload();
    await settle(page);
    await expect(
      page.getByRole("group", { name: "Results view mode" }).getByRole("button", { name: "Board" }),
    ).toHaveAttribute("aria-pressed", "true");

    // Switch back to Table, filter by Failed and inspect Details panel.
    await page
      .getByRole("group", { name: "Results view mode" })
      .getByRole("button", { name: "Table" })
      .click();
    await page.getByRole("button", { name: /Failed/i }).click();
    await expect(page.getByText("scan-panorama_x4.png").first()).toBeVisible();
    await page.getByRole("searchbox", { name: "Filter by file or model" }).fill("scan-panorama");
    await page.getByText("scan-panorama_x4.png").first().click();

    const details = page.getByRole("complementary", { name: "Details" });
    await expect(details.getByText("Not enough GPU memory")).toBeVisible();
    await expect(details.getByText("Try ×2 or run on CPU")).toBeVisible();

    await assertNoPageScroll(page);
  });
});
