/**
 * Captures the README screenshots into ../gallery. Run with `make gallery` (stack must be up).
 * File names match the active Ground Station UI workspaces.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type APIRequestContext, expect, type Page, test } from "@playwright/test";

const OUT = fileURLToPath(new URL("../../gallery", import.meta.url));
const SAMPLES = fileURLToPath(new URL("../../samples", import.meta.url));

async function useTheme(page: Page, theme: "dark" | "light") {
  await page.addInitScript((t) => {
    localStorage.setItem(
      "siqe-prefs",
      JSON.stringify({
        state: {
          theme: t,
          density: "roomy",
          sidebarCollapsed: false,
          confirmDelete: true,
          sidePanel: {},
          view: {},
        },
        version: 0,
      }),
    );
    document.documentElement.dataset.theme = t;
  }, theme);
  await page.evaluate((t) => {
    try {
      localStorage.setItem(
        "siqe-prefs",
        JSON.stringify({
          state: {
            theme: t,
            density: "roomy",
            sidebarCollapsed: false,
            confirmDelete: true,
            sidePanel: {},
            view: {},
          },
          version: 0,
        }),
      );
      document.documentElement.dataset.theme = t;
    } catch {
      // about:blank before first navigation ignores localStorage access
    }
  }, theme);
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(350);
}

async function waitForJob(request: APIRequestContext, id: string, timeout = 120_000) {
  await expect
    .poll(async () => (await (await request.get(`/api/jobs/${id}`)).json()).state, { timeout })
    .toBe("succeeded");
}

async function uploadSample(request: APIRequestContext, name: string): Promise<string> {
  const response = await request.post(`/api/assets?filename=${encodeURIComponent(name)}`, {
    data: readFileSync(`${SAMPLES}/${name}`),
    headers: { "Content-Type": "application/octet-stream" },
  });
  expect(response.ok()).toBe(true);
  const body = await response.json();
  if (body.job) await waitForJob(request, body.job.id);
  return body.asset.id as string;
}

test.describe.configure({ mode: "serial" });

let sampleAssetId = "";
let flowId = "";
let projectId = "";

test("prepare: self-test, sample image, flow, and forge project @gallery", async ({ request }) => {
  const job = await (await request.post("/api/jobs/self-test")).json();
  await waitForJob(request, job.id);

  sampleAssetId = await uploadSample(request, "lake-pier.jpg");

  const flowRes = await request.post("/api/flows", {
    data: { name: "Wallpaper pipeline", recipe: "wallpapers" },
  });
  if (flowRes.ok()) {
    const flow = await flowRes.json();
    flowId = flow.id;
  }

  const projRes = await request.post("/api/forge/projects", {
    data: { name: "Bicubic plus detail ×4", template: "residual-x4" },
  });
  if (projRes.ok()) {
    const proj = await projRes.json();
    projectId = proj.id;
  }
});

for (const theme of ["dark", "light"] as const) {
  test(`overview, ${theme} @gallery`, async ({ page }) => {
    await useTheme(page, theme);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Home", exact: true })).toBeVisible();
    await settle(page);
    await page.screenshot({ path: `${OUT}/overview-${theme}.png` });
  });
}

test("overview on a phone @gallery", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await useTheme(page, "dark");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Home", exact: true })).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `${OUT}/overview-phone.png` });
  await context.close();
});

test("command palette @gallery", async ({ page }) => {
  await useTheme(page, "dark");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await settle(page);
  await page.keyboard.press("Control+k");
  await expect(page.getByPlaceholder("Go to a screen or run an action…")).toBeVisible();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/command-palette.png` });
});

test("settings modal @gallery", async ({ page }) => {
  await useTheme(page, "dark");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?settings=general");
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `${OUT}/settings.png` });
});

test("enhance workspace @gallery", async ({ page }) => {
  await useTheme(page, "dark");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(sampleAssetId ? `/enhance?asset=${sampleAssetId}` : "/enhance");
  await expect(page.getByRole("heading", { name: "Enhance", exact: true })).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `${OUT}/ailab-compare.png` });
});

test("jobs and results @gallery", async ({ page }) => {
  await useTheme(page, "dark");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/results");
  await expect(page.getByRole("heading", { name: "Jobs and results", exact: true })).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `${OUT}/jobs.png` });
});

test("models workspace @gallery", async ({ page }) => {
  await useTheme(page, "dark");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/models");
  await expect(page.getByRole("heading", { name: "Models", exact: true })).toBeVisible();
  await expect(page.getByText("Real-ESRGAN").first()).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `${OUT}/ailab-models.png` });
});

test("flows canvas dark and light @gallery", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await useTheme(page, "dark");
  await page.goto(flowId ? `/flows?flow=${flowId}` : "/flows");
  await expect(page.getByRole("heading", { name: "Flows", exact: true })).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `${OUT}/flows-editor.png` });

  await useTheme(page, "light");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Flows", exact: true })).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `${OUT}/flows-light.png` });
});

test("forge workspaces @gallery", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await useTheme(page, "dark");
  await page.goto(projectId ? `/designer?project=${projectId}` : "/designer");
  await expect(page.getByRole("heading", { name: "Model designer", exact: true })).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `${OUT}/forge-design.png` });

  await page.goto("/training");
  await expect(page.getByRole("heading", { name: "Training", exact: true })).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `${OUT}/forge-train.png` });

  await useTheme(page, "light");
  await page.goto("/datasets");
  await expect(page.getByRole("heading", { name: "Datasets", exact: true })).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `${OUT}/forge-data.png` });
});
