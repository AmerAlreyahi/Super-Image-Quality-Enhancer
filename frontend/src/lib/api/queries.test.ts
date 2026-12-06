import { describe, expect, it } from "vitest";
import { useEventsStore } from "../events";
import { resolveFallbackInterval } from "./queries";

describe("resolveFallbackInterval", () => {
  it("disables polling for live queries when the WebSocket is open", () => {
    useEventsStore.getState().set("open");
    const connected = useEventsStore.getState().status === "open";
    expect(resolveFallbackInterval(connected, false, 5_000)).toBe(false);
  });

  it("falls back to 5 s polling when the WebSocket is closed or connecting", () => {
    useEventsStore.getState().set("closed");
    expect(resolveFallbackInterval(useEventsStore.getState().status === "open", false, 5_000)).toBe(5_000);

    useEventsStore.getState().set("connecting");
    expect(resolveFallbackInterval(useEventsStore.getState().status === "open", false, 5_000)).toBe(5_000);
  });
});
