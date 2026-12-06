import { describe, expect, it } from "vitest";
import { visibleWorkspaces } from "./workspaces";

describe("visibleWorkspaces", () => {
  it("lists AI Lab, Flows and Forge", () => {
    expect(visibleWorkspaces().map((w) => w.id)).toEqual(["ai-lab", "flows", "forge"]);
    expect(visibleWorkspaces(true).map((w) => w.id)).toEqual(["ai-lab", "flows", "forge"]);
  });
});
