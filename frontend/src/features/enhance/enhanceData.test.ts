import { describe, expect, it } from "vitest";
import type { AiPlan, Model, SystemStatus } from "@/lib/api/client";
import {
  assetDownloadUrl,
  assetDziUrl,
  assetPreviewUrl,
  assetThumbUrl,
  ENHANCE_OUTPUT_FORMATS,
  ENHANCE_SCALES,
  ENHANCE_TASKS,
  formatPlanRows,
  isEnhanceTaskId,
  modelsForEnhanceTask,
  taskFromBackend,
} from "./enhanceData";

function makeModel(overrides: Partial<Model>): Model {
  return {
    id: "m-1",
    name: "Model A",
    task: "upscale",
    task_label: "Upscale",
    arch: "rrdb",
    scale: 4,
    summary: "",
    license: "MIT",
    license_url: "",
    homepage: "",
    size_bytes: 1000,
    channels: "rgb",
    speed: "balanced",
    recommended: false,
    tags: [],
    status: "available",
    job_id: null,
    bytes_done: 0,
    bytes_total: 0,
    error: null,
    installed_at: null,
    runs: 0,
    calibrated: [],
    source: "catalog",
    ...overrides,
  };
}

describe("enhanceData", () => {
  it("defines all 7 tasks, 3 scales, and 5 output formats matching Enhance.dc.html", () => {
    expect(ENHANCE_TASKS.map((t) => t.id)).toEqual([
      "upscale",
      "faces",
      "denoise",
      "deblur",
      "bg",
      "erase",
      "color",
    ]);
    expect(ENHANCE_SCALES).toEqual([2, 3, 4]);
    expect(ENHANCE_OUTPUT_FORMATS.map((f) => f.label)).toEqual([
      "PNG, lossless",
      "JPEG, quality 92",
      "WebP",
      "AVIF",
      "TIFF, 16-bit",
    ]);
    expect(isEnhanceTaskId("faces")).toBe(true);
    expect(isEnhanceTaskId("unknown")).toBe(false);
    expect(taskFromBackend("background")).toBe("bg");
    expect(taskFromBackend("colorize")).toBe("color");
  });

  it("filters and orders models for a task with installed + recommended first", () => {
    const models: Model[] = [
      makeModel({ id: "m-avail", name: "SwinIR", task: "upscale", status: "available", recommended: true }),
      makeModel({
        id: "m-inst",
        name: "Real-ESRGAN",
        task: "upscale",
        status: "installed",
        recommended: false,
      }),
      makeModel({ id: "m-face", name: "GFPGAN", task: "face", status: "installed", recommended: true }),
    ];

    const upscaleModels = modelsForEnhanceTask(models, "upscale");
    expect(upscaleModels.map((m) => m.id)).toEqual(["m-inst", "m-avail"]);
    expect(modelsForEnhanceTask(models, "faces").map((m) => m.id)).toEqual(["m-face"]);
  });

  it("formats AiPlan + SystemStatus into plan rows and builds asset URLs", () => {
    const plan: AiPlan = {
      model_id: "realesrgan-x4plus",
      task: "upscale",
      scale: 4,
      device: "cuda",
      device_name: "NVIDIA GeForce RTX 3090",
      input_width: 6000,
      input_height: 4000,
      output_width: 24000,
      output_height: 16000,
      output_megapixels: 384,
      bit_depth: 8,
      has_alpha: false,
      tile: 512,
      batch: 1,
      tiles: 61,
      calibrated: true,
      estimated_memory_bytes: Math.round(6.1 * 1024 ** 3),
      disk_bytes: 210 * 1024 ** 2,
      restore_faces: false,
      warnings: [],
    };
    const system: SystemStatus = {
      version: "0.1.0",
      environment: "dev",
      legacy_workspaces: false,
      services: { database: true, temporal: false, events: true },
      api: {},
      workers: [
        {
          id: "gpu-1",
          kind: "gpu",
          hostname: "local",
          version: "0.1.0",
          online: true,
          last_seen: "",
          started_at: "",
          info: {
            gpus: [
              {
                index: 0,
                name: "RTX 3090",
                memory_total_bytes: 24 * 1024 ** 3,
                memory_used_bytes: 6 * 1024 ** 3,
                memory_free_bytes: 18 * 1024 ** 3,
                utilization_percent: 0,
                temperature_c: 40,
                driver_version: "560",
              },
            ],
          },
        },
      ],
    };

    const rows = formatPlanRows(plan, system);
    expect(rows).toEqual([
      { k: "Runs on", v: "RTX 3090" },
      { k: "Result size", v: "24,000 × 16,000" },
      { k: "Tiles", v: "61 of 512 px" },
      { k: "GPU memory", v: "6.1 GB of 24.0 GB" },
      { k: "Disk needed", v: "up to 210 MB" },
      { k: "Estimated time", v: "Calibrated for this GPU" },
    ]);

    expect(assetThumbUrl("a 1")).toBe("/api/assets/a%201/thumb");
    expect(assetPreviewUrl("a1")).toBe("/api/assets/a1/preview");
    expect(assetDziUrl("a1")).toBe("/api/assets/a1/dz/image.dzi");
    expect(assetDownloadUrl("a1")).toBe("/api/assets/a1/original");
  });
});
