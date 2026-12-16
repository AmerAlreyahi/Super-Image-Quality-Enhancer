import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

const ROUTES = [
  "/",
  "/enhance",
  "/results",
  "/flows",
  "/designer",
  "/training",
  "/datasets",
  "/models",
  "/kit",
] as const;

const VIEWPORTS = [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
] as const;

const PARITY_DIR = fileURLToPath(new URL("../test-results/parity", import.meta.url));

async function settle(page: Page) {
  await page.waitForLoadState("domcontentloaded");
  await page.getByRole("navigation", { name: "Main" }).first().waitFor({ state: "visible" });
  await Promise.race([page.evaluate(() => document.fonts.ready), page.waitForTimeout(500)]);
}

test.describe("app shell & layout invariants", () => {
  test.beforeEach(async ({ page }) => {
    const apiUp = await page.request
      .get("/api/auth/status", { timeout: 500 })
      .then((res) => res.ok())
      .catch(() => false);
    if (apiUp) return;

    await page.route("**/api/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/auth/status") {
        return route.fulfill({ json: { mode: "open", signed_in: true } });
      }
      if (path === "/api/events/stream") {
        return route.fulfill({ status: 204, body: "" });
      }
      if (
        path === "/api/jobs" ||
        path === "/api/models" ||
        path === "/api/assets" ||
        path === "/api/flows" ||
        path === "/api/forge/projects" ||
        path === "/api/forge/datasets"
      ) {
        return route.fulfill({ json: [] });
      }
      return route.fulfill({ json: {} });
    });
  });

  for (const viewport of VIEWPORTS) {
    test(`no page scroll at ${viewport.width}x${viewport.height} across all routes`, async ({ page }) => {
      await page.setViewportSize(viewport);
      for (const route of ROUTES) {
        await page.goto(route);
        await settle(page);
        const overflow = await page.evaluate(() => {
          const el = document.scrollingElement;
          return {
            scrollHeight: el ? el.scrollHeight : document.documentElement.scrollHeight,
            innerHeight: window.innerHeight,
          };
        });
        expect(
          overflow.scrollHeight,
          `Route ${route} scrolled at ${viewport.width}x${viewport.height} (scrollHeight=${overflow.scrollHeight}, innerHeight=${overflow.innerHeight})`,
        ).toBeLessThanOrEqual(overflow.innerHeight);
      }
    });
  }

  test("sidebar collapses and expands (232px <-> 64px) and persists across reload", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await settle(page);

    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav).toBeVisible();

    await expect.poll(async () => Math.round((await nav.boundingBox())?.width ?? 0)).toBe(232);

    await page.getByRole("button", { name: /Collapse the sidebar/i }).click();
    await expect.poll(async () => Math.round((await nav.boundingBox())?.width ?? 0)).toBe(64);

    await page.reload();
    await settle(page);
    await expect.poll(async () => Math.round((await nav.boundingBox())?.width ?? 0)).toBe(64);

    await page.getByRole("button", { name: /Expand the sidebar/i }).click();
    await expect.poll(async () => Math.round((await nav.boundingBox())?.width ?? 0)).toBe(232);
  });

  test("right panel closes (x) and reopens via top-bar toggle", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await settle(page);

    const toggleBtn = page.getByRole("button", { name: /Show or hide the side panel/i });
    const closeBtn = page.getByRole("button", { name: /Close the side panel/i });

    await expect(toggleBtn).toHaveAttribute("aria-pressed", "true");
    await expect(closeBtn).toBeVisible();

    await closeBtn.click();
    await expect(closeBtn).toBeHidden();
    await expect(toggleBtn).toHaveAttribute("aria-pressed", "false");

    await toggleBtn.click();
    await expect(closeBtn).toBeVisible();
    await expect(toggleBtn).toHaveAttribute("aria-pressed", "true");
  });

  test("settings modal focus trap, Esc restore, backdrop close, and deep link", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await settle(page);

    const nav = page.getByRole("navigation", { name: "Main" });
    const settingsBtn = nav.getByRole("button", { name: "Settings" });
    await settingsBtn.click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    const searchInput = dialog.getByRole("searchbox", { name: "Find a setting" });
    await expect(searchInput).toBeFocused();

    // Verify Tab and Shift+Tab keep focus trapped inside the dialog.
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      const inside = await dialog.evaluate((el) => el.contains(document.activeElement));
      expect(inside).toBe(true);
    }
    await searchInput.focus();
    await page.keyboard.press("Shift+Tab");
    const wrappedInside = await dialog.evaluate((el) => el.contains(document.activeElement));
    expect(wrappedInside).toBe(true);

    // Escape closes dialog and restores focus to the Settings trigger button.
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(settingsBtn).toBeFocused();

    // Reopen and click dimmed backdrop outside the centered modal to close.
    await settingsBtn.click();
    await expect(dialog).toBeVisible();
    await page.mouse.click(10, 10);
    await expect(dialog).toBeHidden();

    // Deep link opens the requested category directly.
    await page.goto("/?settings=about");
    await settle(page);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Amer Alreyahi")).toBeVisible();
  });

  test("every visible interactive element on / and /kit has a non-empty accessible name", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    for (const route of ["/", "/kit"] as const) {
      await page.goto(route);
      await settle(page);

      const unnamed = await page.evaluate(() => {
        const els = Array.from(document.querySelectorAll<HTMLElement>("button, a[href], input, select"));
        const missing: string[] = [];
        for (const el of els) {
          const style = window.getComputedStyle(el);
          if (
            style.display === "none" ||
            style.visibility === "hidden" ||
            el.offsetWidth === 0 ||
            el.offsetHeight === 0
          ) {
            continue;
          }
          const ariaLabel = el.getAttribute("aria-label")?.trim();
          const labelledBy = el
            .getAttribute("aria-labelledby")
            ?.split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
            .join(" ")
            .trim();
          const labels =
            el instanceof HTMLInputElement ||
            el instanceof HTMLSelectElement ||
            el instanceof HTMLButtonElement
              ? el.labels
              : null;
          const labelList = labels
            ? Array.from(labels)
                .map((l) => l.textContent?.trim() ?? "")
                .join(" ")
                .trim()
            : (el.closest("label")?.textContent?.trim() ?? "");
          const title = el.getAttribute("title")?.trim();
          const text = el.innerText?.trim() || el.textContent?.trim();
          const alt = el.querySelector("img[alt]")?.getAttribute("alt")?.trim();
          const name = ariaLabel || labelledBy || labelList || text || title || alt || "";
          if (!name) {
            missing.push(`${el.tagName.toLowerCase()}#${el.id || "(no-id)"}.${el.className}`);
          }
        }
        return missing;
      });

      expect(unnamed, `Unnamed interactive elements on ${route}: ${unnamed.join(", ")}`).toEqual([]);
    }
  });

  test("captures /kit screenshots in dark and light mode", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    for (const theme of ["dark", "light"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await page.goto("/kit");
      await page.evaluate((mode) => {
        document.documentElement.dataset.theme = mode;
      }, theme);
      await settle(page);
      await page.screenshot({ path: `${PARITY_DIR}/kit-${theme}.png`, fullPage: true });
    }
  });
});
