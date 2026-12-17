import { beforeEach, describe, expect, it } from "vitest";
import { pushToast, useToastStore } from "./toast";

describe("toast store", () => {
  beforeEach(() => {
    useToastStore.getState().clearToasts();
  });

  it("queues and dismisses toasts while keeping at most 4", () => {
    const first = pushToast({ title: "First", detail: "detail", tone: "good", durationMs: 0 });
    pushToast({ title: "Second", durationMs: 0 });
    pushToast({ title: "Third", durationMs: 0 });
    pushToast({ title: "Fourth", durationMs: 0 });
    pushToast({ title: "Fifth", durationMs: 0 });

    const list = useToastStore.getState().toasts;
    expect(list).toHaveLength(4);
    expect(list.some((t) => t.id === first)).toBe(false);
    expect(list[3]?.title).toBe("Fifth");

    const idToRemove = list[1]?.id ?? "";
    useToastStore.getState().dismissToast(idToRemove);
    expect(useToastStore.getState().toasts).toHaveLength(3);
  });
});
