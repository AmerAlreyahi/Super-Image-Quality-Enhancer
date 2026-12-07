import { describe, expect, it } from "vitest";
import { autoLayoutNodes } from "./autoLayout";

describe("autoLayoutNodes", () => {
  it("lays out a linear chain left to right snapped to the grid", () => {
    const pos = autoLayoutNodes(
      [{ id: "a" }, { id: "b" }, { id: "c" }],
      [
        { source: "a", target: "b" },
        { source: "b", target: "c" },
      ],
    );
    expect(pos.get("a")).toEqual({ x: 48, y: 192 });
    expect(pos.get("b")).toEqual({ x: 320, y: 192 });
    expect(pos.get("c")).toEqual({ x: 592, y: 192 });
    for (const p of pos.values()) {
      expect(p.x % 16).toBe(0);
      expect(p.y % 16).toBe(0);
    }
  });

  it("places branched nodes in distinct rows at their longest topological rank", () => {
    const pos = autoLayoutNodes(
      [{ id: "in" }, { id: "left" }, { id: "right" }, { id: "merge" }],
      [
        { source: "in", target: "left" },
        { source: "in", target: "right" },
        { source: "left", target: "merge" },
        { source: "right", target: "merge" },
      ],
    );
    expect(pos.get("left")?.x).toBe(pos.get("right")?.x);
    expect(pos.get("left")?.y).not.toBe(pos.get("right")?.y);
    expect((pos.get("merge")?.x ?? 0) > (pos.get("left")?.x ?? 0)).toBe(true);
  });

  it("places disconnected orphan nodes below the connected DAG", () => {
    const pos = autoLayoutNodes([{ id: "a" }, { id: "b" }, { id: "orphan" }], [{ source: "a", target: "b" }]);
    expect(pos.get("a")?.y).toBe(pos.get("b")?.y);
    expect((pos.get("orphan")?.y ?? 0) > (pos.get("a")?.y ?? 0)).toBe(true);
  });
});
