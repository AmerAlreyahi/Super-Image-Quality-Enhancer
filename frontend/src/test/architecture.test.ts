import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC_ROOT = existsSync(path.resolve(process.cwd(), "src/ui"))
  ? path.resolve(process.cwd(), "src")
  : path.resolve(process.cwd(), "frontend/src");
const FEATURES_DIR = path.join(SRC_ROOT, "features");
const UI_DIR = path.join(SRC_ROOT, "ui");
const KIT_PAGE = path.join(FEATURES_DIR, "kit", "KitPage.tsx");

/** Pre-redesign files grandfathered until F4 removal. This list may only shrink. */
const LEGACY_TOKEN_RATCHET = [
  "access/AccessPanel.tsx",
  "access/SignIn.tsx",
  "ailab/AddModel.tsx",
  "ailab/AiLabPage.tsx",
  "ailab/DeepCompare.tsx",
  "ailab/EraseCanvas.tsx",
  "ailab/Models.tsx",
  "ailab/RunPanel.tsx",
  "datasets/DatasetsPage.tsx",
  "flows/Block.tsx",
  "flows/Canvas.tsx",
  "flows/FlowList.tsx",
  "flows/FlowsHub.tsx",
  "flows/FlowsPage.tsx",
  "flows/Inspector.tsx",
  "flows/Palette.tsx",
  "flows/RunDialog.tsx",
  "flows/Runs.tsx",
  "forge/Block.tsx",
  "forge/Canvas.tsx",
  "forge/Chart.tsx",
  "forge/CodeView.tsx",
  "forge/Datasets.tsx",
  "forge/ForgeHub.tsx",
  "forge/ForgePage.tsx",
  "forge/Inspector.tsx",
  "forge/Palette.tsx",
  "forge/Projects.tsx",
  "forge/Train.tsx",
  "jobs/JobsPage.tsx",
  "models/ModelsPage.tsx",
  "overview/OverviewPage.tsx",
  "overview/SelfTestPanel.tsx",
  "overview/SystemPanels.tsx",
  "settings/SettingsModal.tsx",
  "settings/SettingsPage.tsx",
] as const;

const LEGACY_LAYER_RATCHET = [
  "datasets/DatasetsPage.tsx",
  "flows/FlowsPage.tsx",
  "flows/Inspector.tsx",
  "models/ModelsPage.tsx",
  "overview/OverviewPage.tsx",
  "settings/SettingsPage.tsx",
] as const;

function walkFiles(dir: string, predicate: (relPath: string) => boolean): string[] {
  const out: string[] = [];
  if (!existsSync(dir)) return out;
  const visit = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        visit(full);
      } else {
        const rel = path.relative(dir, full).split(path.sep).join("/");
        if (predicate(rel)) out.push(rel);
      }
    }
  };
  visit(dir);
  return out.sort();
}

function isSourceFile(rel: string): boolean {
  return /\.(ts|tsx)$/.test(rel) && !/\.test\.(ts|tsx)$/.test(rel);
}

const IMPORT_RE = /(?:import\s+[\s\S]*?from\s+|import\s*\()\s*["']([^"']+)["']/g;

function extractImports(source: string): string[] {
  const specs: string[] = [];
  for (const match of source.matchAll(IMPORT_RE)) {
    if (match[1]) specs.push(match[1]);
  }
  return specs;
}

describe("frontend architecture rules", () => {
  it("Rule 1 (Tokens only): new feature files contain zero hex, rgb(), px literals, or inline style props", () => {
    for (const rel of LEGACY_TOKEN_RATCHET) {
      expect(existsSync(path.join(FEATURES_DIR, rel)), `Ratchet entry missing: features/${rel}`).toBe(true);
    }

    const legacySet = new Set<string>(LEGACY_TOKEN_RATCHET);
    const files = walkFiles(FEATURES_DIR, (rel) => isSourceFile(rel) && !legacySet.has(rel));
    const violations: string[] = [];
    const forbidden = [
      { name: "hex colour", re: /#[0-9a-fA-F]{3,8}\b/ },
      { name: "rgb/rgba colour", re: /\brgba?\(/ },
      { name: "px literal", re: /\b\d+px\b/ },
      { name: "inline style prop", re: /\bstyle=\{\{/ },
    ];

    for (const rel of files) {
      const content = readFileSync(path.join(FEATURES_DIR, rel), "utf8");
      const lines = content.split("\n");
      lines.forEach((line, index) => {
        for (const rule of forbidden) {
          if (rule.re.test(line)) {
            violations.push(`features/${rel}:${index + 1} (${rule.name}): ${line.trim()}`);
          }
        }
      });
    }

    expect(violations).toEqual([]);
  });

  it("Rule 2 (Layers): ui/ never imports lib/features/app and features never import other features", () => {
    for (const rel of LEGACY_LAYER_RATCHET) {
      expect(existsSync(path.join(FEATURES_DIR, rel)), `Layer ratchet entry missing: features/${rel}`).toBe(
        true,
      );
    }

    const uiFiles = walkFiles(UI_DIR, isSourceFile);
    const uiViolations: string[] = [];
    for (const rel of uiFiles) {
      const content = readFileSync(path.join(UI_DIR, rel), "utf8");
      const absFile = path.join(UI_DIR, rel);
      for (const spec of extractImports(content)) {
        if (/^@\/(lib|features|app)(\/|$)/.test(spec)) {
          uiViolations.push(`ui/${rel} imports ${spec}`);
        } else if (spec.startsWith(".")) {
          const resolved = path.resolve(path.dirname(absFile), spec);
          if (!resolved.startsWith(UI_DIR) && !resolved.startsWith(path.join(SRC_ROOT, "styles"))) {
            uiViolations.push(`ui/${rel} imports outside ui/styles: ${spec}`);
          }
        }
      }
    }
    expect(uiViolations).toEqual([]);

    const legacyLayerSet = new Set<string>(LEGACY_LAYER_RATCHET);
    const featureFiles = walkFiles(FEATURES_DIR, (rel) => isSourceFile(rel) && !legacyLayerSet.has(rel));
    const featureViolations: string[] = [];
    for (const rel of featureFiles) {
      const ownFeature = rel.split("/")[0];
      const absFile = path.join(FEATURES_DIR, rel);
      const content = readFileSync(absFile, "utf8");
      for (const spec of extractImports(content)) {
        if (spec.startsWith("@/features/")) {
          const targetFeature = spec.slice("@/features/".length).split("/")[0];
          if (targetFeature && targetFeature !== ownFeature) {
            featureViolations.push(`features/${rel} imports ${spec}`);
          }
        } else if (spec.startsWith(".")) {
          const resolved = path.resolve(path.dirname(absFile), spec);
          if (resolved.startsWith(FEATURES_DIR)) {
            const targetFeature = path.relative(FEATURES_DIR, resolved).split(path.sep)[0];
            if (targetFeature && targetFeature !== ownFeature) {
              featureViolations.push(`features/${rel} imports cross-feature ${spec}`);
            }
          }
        }
      }
    }
    expect(featureViolations).toEqual([]);
  });

  it("Rule 3 (Kit coverage): every component in src/ui/** is imported and rendered in KitPage.tsx", () => {
    const kitSource = readFileSync(KIT_PAGE, "utf8");
    const uiComponents = walkFiles(
      UI_DIR,
      (rel) =>
        rel.endsWith(".tsx") && !rel.endsWith(".test.tsx") && rel !== "icons.tsx" && rel !== "index.ts",
    );

    const multiExportComponents: Record<string, readonly string[]> = {
      "layout/Floating.tsx": ["FloatingPanel", "FloatingToolbar", "FloatingSeparator"],
    };
    const nodeRegistryFiles = new Set(["canvas/nodes/FlowNode.tsx", "canvas/nodes/ModelNode.tsx"]);

    const missing: string[] = [];
    for (const rel of uiComponents) {
      const names = multiExportComponents[rel] ?? [path.basename(rel, ".tsx")];
      for (const componentName of names) {
        const hasImport = new RegExp(`\\b${componentName}\\b`).test(kitSource);
        const hasRender = nodeRegistryFiles.has(rel)
          ? new RegExp(`:\\s*${componentName}\\b`).test(kitSource)
          : new RegExp(`<${componentName}[\\s/>]`).test(kitSource);
        if (!hasImport || !hasRender) {
          missing.push(`ui/${rel} (${componentName})`);
        }
      }
    }

    expect(missing).toEqual([]);
  });

  it("Rule 4 (No duplicates): zero >=10-line duplicated code blocks across ui/ and new features/", () => {
    const legacySet = new Set<string>(LEGACY_TOKEN_RATCHET);
    const uiFiles = walkFiles(UI_DIR, isSourceFile).map((rel) => ({
      label: `ui/${rel}`,
      full: path.join(UI_DIR, rel),
    }));
    const featureFiles = walkFiles(FEATURES_DIR, (rel) => isSourceFile(rel) && !legacySet.has(rel)).map(
      (rel) => ({
        label: `features/${rel}`,
        full: path.join(FEATURES_DIR, rel),
      }),
    );

    const WINDOW = 10;
    const seen = new Map<string, string>();
    const duplicates: string[] = [];

    for (const file of [...uiFiles, ...featureFiles]) {
      const rawLines = readFileSync(file.full, "utf8").split("\n");
      const normalized: { lineNo: number; text: string }[] = [];

      rawLines.forEach((line, idx) => {
        const cleaned = line
          .replace(/\/\/.*$/, "")
          .replace(/\s+/g, " ")
          .trim();
        // Skip blank lines, pure braces/punctuation, and import statements.
        if (!cleaned || /^[{}()[\],;<>]+$/.test(cleaned) || cleaned.startsWith("import ")) {
          return;
        }
        normalized.push({ lineNo: idx + 1, text: cleaned });
      });

      for (let i = 0; i <= normalized.length - WINDOW; i++) {
        const slice = normalized.slice(i, i + WINDOW);
        const key = slice.map((item) => item.text).join("\n");
        const loc = `${file.label}:${slice[0]?.lineNo ?? 0}`;
        const prev = seen.get(key);
        if (prev && !prev.startsWith(`${file.label}:`)) {
          duplicates.push(`${prev} <-> ${loc}`);
        } else if (!prev) {
          seen.set(key, loc);
        }
      }
    }

    expect(duplicates).toEqual([]);
  });
});
