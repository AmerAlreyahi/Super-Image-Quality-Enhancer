import { describe, expect, it } from "vitest";
import { visibleWorkspaces } from "./workspaces";

describe("visibleWorkspaces", () => {
  it("lists AI Lab, Models, Flows, Forge, and Datasets", () => {
    expect(visibleWorkspaces().map((w) => w.id)).toEqual(["ai-lab", "models", "flows", "forge", "datasets"]);
    expect(visibleWorkspaces(true).map((w) => w.id)).toEqual([
      "ai-lab",
      "models",
      "flows",
      "forge",
      "datasets",
    ]);
  });
});
