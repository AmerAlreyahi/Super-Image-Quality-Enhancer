import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { useHistory } from "./useHistory";

describe("useHistory", () => {
  it("records edits and supports undo and redo, clearing when resetKey changes", () => {
    const { result, rerender } = renderHook(
      ({ key }: { key: string }) => {
        const [val, setVal] = useState<{ count: number }>({ count: 0 });
        const history = useHistory(val, setVal, key);
        return { val, history };
      },
      { initialProps: { key: "doc-1" } },
    );

    expect(result.current.history.canUndo).toBe(false);
    act(() => result.current.history.record({ count: 1 }));
    act(() => result.current.history.record({ count: 2 }));
    expect(result.current.val.count).toBe(2);
    expect(result.current.history.canUndo).toBe(true);

    act(() => result.current.history.undo());
    expect(result.current.val.count).toBe(1);
    expect(result.current.history.canRedo).toBe(true);

    act(() => result.current.history.redo());
    expect(result.current.val.count).toBe(2);

    rerender({ key: "doc-2" });
    expect(result.current.history.canUndo).toBe(false);
    expect(result.current.history.canRedo).toBe(false);
  });
});
