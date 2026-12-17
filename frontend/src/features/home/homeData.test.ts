import { describe, expect, it } from "vitest";
import type { Job, Model, SystemStatus } from "@/lib/api/client";
import {
  buildHomeQueue,
  deriveHomeKpis,
  extractRecentResults,
  HOME_QUICK_ACTIONS,
  pickRunningJob,
} from "./homeData";

const NOW = new Date("2026-12-16T15:00:00Z").getTime();

function makeJob(overrides: Partial<Job>): Job {
  return {
    id: "j-1",
    kind: "ai.run",
    title: "Upscale ×4 · harbour.jpg",
    state: "succeeded",
    progress: 1,
    message: "",
    params: {},
    result: null,
    error: null,
    created_at: "2026-12-16T14:00:00Z",
    started_at: "2026-12-16T14:00:00Z",
    finished_at: "2026-12-16T14:02:00Z",
    ...overrides,
  };
}

function makeModel(overrides: Partial<Model>): Model {
  return {
    id: "m-1",
    name: "Real-ESRGAN",
    task: "upscale",
    task_label: "Upscale",
    arch: "rrdb",
    scale: 4,
    summary: "",
    license: "MIT",
    license_url: "",
    homepage: "",
    size_bytes: 1024,
    channels: "rgb",
    speed: "balanced",
    recommended: true,
    tags: [],
    status: "installed",
    job_id: null,
    bytes_done: 0,
    bytes_total: 0,
    error: null,
    installed_at: "2026-12-16T10:00:00Z",
    runs: 0,
    calibrated: [],
    source: "catalog",
    ...overrides,
  };
}

describe("homeData", () => {
  it("exposes 6 quick actions linking to /enhance?task=...", () => {
    expect(HOME_QUICK_ACTIONS).toHaveLength(6);
    for (const action of HOME_QUICK_ACTIONS) {
      expect(action.to).toBe(`/enhance?task=${action.task}`);
    }
  });

  it("derives real KPIs from jobs, models, and system disk without inventing numbers", () => {
    const jobs: Job[] = [
      makeJob({ id: "j-1", state: "succeeded" }),
      makeJob({
        id: "j-2",
        state: "failed",
        started_at: "2026-12-16T14:10:00Z",
        finished_at: "2026-12-16T14:11:00Z",
      }),
      makeJob({
        id: "j-old",
        state: "succeeded",
        created_at: "2026-12-15T10:00:00Z",
        started_at: "2026-12-15T10:00:00Z",
        finished_at: "2026-12-15T10:05:00Z",
      }),
    ];
    const models: Model[] = [
      makeModel({ id: "m-1", source: "catalog", status: "installed" }),
      makeModel({ id: "m-2", source: "forge", status: "installed" }),
      makeModel({ id: "m-3", source: "catalog", status: "available" }),
    ];
    const system = {
      version: "0.1.0",
      environment: "dev",
      legacy_workspaces: false,
      services: { database: true, temporal: false, events: true },
      api: {
        disk: {
          path: "/data",
          total_bytes: 100 * 1024 ** 3,
          free_bytes: 40 * 1024 ** 3,
          free_ratio: 0.4,
        },
      },
      workers: [],
    } satisfies SystemStatus;

    const kpis = deriveHomeKpis(jobs, models, system, NOW);
    expect(kpis.find((k) => k.id === "jobs-today")?.value).toBe("2");
    expect(kpis.find((k) => k.id === "jobs-today")?.note).toBe("1 finished · 1 failed");
    expect(kpis.find((k) => k.id === "gpu-time")?.value).toBe("3");
    expect(kpis.find((k) => k.id === "gpu-time")?.unit).toBe("min");
    expect(kpis.find((k) => k.id === "disk-used")?.value).toBe("60.0");
    expect(kpis.find((k) => k.id === "disk-used")?.unit).toBe("GB");
    expect(kpis.find((k) => k.id === "models-ready")?.value).toBe("2");
    expect(kpis.find((k) => k.id === "models-ready")?.note).toBe("1 catalog · 1 yours");
  });

  it("shows dash placeholders when no GPU jobs or system metrics exist", () => {
    const kpis = deriveHomeKpis([], undefined, undefined, NOW);
    expect(kpis.find((k) => k.id === "gpu-time")?.value).toBe("–");
    expect(kpis.find((k) => k.id === "disk-used")?.value).toBe("–");
    expect(kpis.find((k) => k.id === "models-ready")?.value).toBe("–");
  });

  it("picks running job, orders queue with running/queued first, and extracts recent results", () => {
    const jobs: Job[] = [
      makeJob({ id: "done-1", state: "succeeded", result: { output_asset_id: "asset-99" } }),
      makeJob({ id: "wait-1", state: "queued", progress: 0 }),
      makeJob({ id: "run-1", state: "running", progress: 0.62, message: "Tile 38 of 61" }),
    ];

    expect(pickRunningJob(jobs)?.id).toBe("run-1");
    const queue = buildHomeQueue(jobs);
    expect(queue.map((q) => q.id)).toEqual(["run-1", "wait-1", "done-1"]);
    expect(queue[0]?.status).toBe("running");
    expect(queue[0]?.progressPercent).toBe(62);

    const recent = extractRecentResults(jobs, NOW);
    expect(recent).toHaveLength(1);
    expect(recent[0]?.assetId).toBe("asset-99");
  });
});
