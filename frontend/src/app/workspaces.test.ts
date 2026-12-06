import { describe, expect, it } from "vitest";
import { visibleWorkspaces } from "./workspaces";

describe("visibleWorkspaces", () => {
  it("shows all five workspaces when SIQE_LEGACY_WORKSPACES=on", () => {
    expect(visibleWorkspaces(true).map((w) => w.id)).toEqual([
      "studio",
      "ai-lab",
      "library",
      "flows",
      "forge",
    ]);
  });

  it("hides Studio and Library when SIQE_LEGACY_WORKSPACES=off", () => {
    expect(visibleWorkspaces(false).map((w) => w.id)).toEqual(["ai-lab", "flows", "forge"]);
  });
});
