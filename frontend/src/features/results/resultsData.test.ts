import { describe, expect, it } from "vitest";
import type { Job } from "@/lib/api/client";
import { buildResultFilters, filterResultRows, mapJobToResultRow, RESULT_BOARD_COLUMNS } from "./resultsData";

const NOW = new Date("2026-12-16T15:00:00Z").getTime();

function makeJob(overrides: Partial<Job>): Job {
  return {
    id: "j-1",
    kind: "ai.run",
    title: "lake-morning_x4.png",
    state: "succeeded",
    progress: 1,
    message: "",
    params: {},
    result: null,
    error: null,
    created_at: "2026-12-16T14:58:00Z",
    started_at: "2026-12-16T14:58:00Z",
    finished_at: "2026-12-16T14:58:31Z",
    ...overrides,
  };
}

describe("resultsData", () => {
  it("computes status filter counts and defines 4 board columns", () => {
    const jobs: Job[] = [
      makeJob({ id: "j-run", state: "running" }),
      makeJob({ id: "j-wait", state: "queued" }),
      makeJob({ id: "j-done", state: "succeeded" }),
      makeJob({ id: "j-fail", state: "failed" }),
      makeJob({ id: "j-cancel", state: "cancelled" }),
    ];

    const filters = buildResultFilters(jobs);
    expect(filters).toEqual([
      { id: "all", label: "All", count: 5 },
      { id: "running", label: "Running", count: 1 },
      { id: "waiting", label: "Waiting", count: 1 },
      { id: "done", label: "Finished", count: 1 },
      { id: "failed", label: "Failed", count: 2 },
    ]);
    expect(RESULT_BOARD_COLUMNS.map((c) => c.id)).toEqual(["waiting", "running", "done", "failed"]);
  });

  it("maps Job into ResultRow with source, duration, download URL, and failure fix", () => {
    const doneRow = mapJobToResultRow(
      makeJob({
        id: "j-done",
        params: { task: "upscale", scale: 4, model_id: "realesrgan-x4plus", app_name: "Nyra" },
        result: { output_asset_id: "out-42", filename: "lake-morning_x4.png" },
      }),
      NOW,
    );
    expect(doneRow.status).toBe("finished");
    expect(doneRow.task).toBe("Upscale ×4");
    expect(doneRow.model).toBe("realesrgan-x4plus");
    expect(doneRow.source).toBe("Nyra");
    expect(doneRow.took).toBe("31.0 s");
    expect(doneRow.when).toBe("2 min ago");
    expect(doneRow.downloadUrl).toBe("/api/assets/out-42/original");
    expect(doneRow.thumbUrl).toBe("/api/assets/out-42/thumb");
    expect(doneRow.failureReason).toBeNull();

    const failRow = mapJobToResultRow(
      makeJob({
        id: "j-fail",
        state: "failed",
        error: { detail: "Not enough GPU memory", fix: "Try ×2 or run on CPU" },
      }),
      NOW,
    );
    expect(failRow.bucket).toBe("failed");
    expect(failRow.status).toBe("failed");
    expect(failRow.failureReason).toBe("Not enough GPU memory");
    expect(failRow.failureFix).toBe("Try ×2 or run on CPU");
  });

  it("filters ResultRows by bucket and search query", () => {
    const rows = [
      mapJobToResultRow(
        makeJob({
          id: "j-1",
          state: "succeeded",
          params: { model_id: "realesrgan-x4plus" },
          result: { filename: "harbour.png" },
        }),
        NOW,
      ),
      mapJobToResultRow(
        makeJob({
          id: "j-2",
          state: "failed",
          params: { model_id: "gfpgan" },
          result: { filename: "portrait.png" },
        }),
        NOW,
      ),
    ];

    expect(filterResultRows(rows, "done", "").map((r) => r.id)).toEqual(["j-1"]);
    expect(filterResultRows(rows, "all", "gfpgan").map((r) => r.id)).toEqual(["j-2"]);
  });
});
