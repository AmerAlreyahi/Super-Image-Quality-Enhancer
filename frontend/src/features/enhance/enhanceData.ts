import type { AiPlan, Asset, Model, ModelTask, SystemStatus } from "@/lib/api/client";
import { formatBytes, formatDimensions } from "@/lib/format";
import { gpuSummary } from "@/lib/system";
import type { IconName } from "@/ui";

export type EnhanceTaskId = "upscale" | "faces" | "denoise" | "deblur" | "bg" | "erase" | "color";

export interface EnhanceTaskSpec {
  id: EnhanceTaskId;
  backendTask: ModelTask;
  label: string;
  note: string;
  icon: IconName;
  supportsScale: boolean;
}

export interface OutputFormatSpec {
  id: "png" | "jpeg" | "webp" | "avif" | "tiff";
  label: string;
  quality?: number;
  bitDepth?: 8 | 16;
}

export interface PlanRow {
  k: string;
  v: string;
}

export const ENHANCE_TASKS: readonly EnhanceTaskSpec[] = [
  {
    id: "upscale",
    backendTask: "upscale",
    label: "Upscale",
    note: "More pixels, more detail",
    icon: "enhance",
    supportsScale: true,
  },
  {
    id: "faces",
    backendTask: "face",
    label: "Restore faces",
    note: "Blurry or damaged faces",
    icon: "sparkles",
    supportsScale: false,
  },
  {
    id: "denoise",
    backendTask: "denoise",
    label: "Denoise",
    note: "Grain from low light",
    icon: "training",
    supportsScale: false,
  },
  {
    id: "deblur",
    backendTask: "deblur",
    label: "Deblur",
    note: "Camera shake, soft focus",
    icon: "search",
    supportsScale: false,
  },
  {
    id: "bg",
    backendTask: "background",
    label: "Remove background",
    note: "Cut-out with soft edges",
    icon: "designer",
    supportsScale: false,
  },
  {
    id: "erase",
    backendTask: "erase",
    label: "Erase objects",
    note: "Paint what to remove",
    icon: "close",
    supportsScale: false,
  },
  {
    id: "color",
    backendTask: "colorize",
    label: "Colorize",
    note: "Black and white to colour",
    icon: "general",
    supportsScale: false,
  },
];

export const ENHANCE_SCALES = [2, 3, 4] as const;
export type EnhanceScale = (typeof ENHANCE_SCALES)[number];

export const ENHANCE_OUTPUT_FORMATS: readonly OutputFormatSpec[] = [
  { id: "png", label: "PNG, lossless" },
  { id: "jpeg", label: "JPEG, quality 92", quality: 92 },
  { id: "webp", label: "WebP" },
  { id: "avif", label: "AVIF" },
  { id: "tiff", label: "TIFF, 16-bit", bitDepth: 16 },
];

export function isEnhanceTaskId(value: string | null | undefined): value is EnhanceTaskId {
  return value != null && ENHANCE_TASKS.some((task) => task.id === value);
}

export function getEnhanceTask(id: EnhanceTaskId): EnhanceTaskSpec {
  const found = ENHANCE_TASKS.find((task) => task.id === id);
  if (found) return found;
  return ENHANCE_TASKS[0] as EnhanceTaskSpec;
}

export function taskFromBackend(backendTask: ModelTask): EnhanceTaskId {
  const found = ENHANCE_TASKS.find((task) => task.backendTask === backendTask);
  return found ? found.id : "upscale";
}

export function modelsForEnhanceTask(models: readonly Model[] | undefined, taskId: EnhanceTaskId): Model[] {
  const target = getEnhanceTask(taskId).backendTask;
  const matching = (models ?? []).filter((model) => model.task === target);
  return [...matching].sort((a, b) => {
    const aInstalled = a.status === "installed" ? 0 : 1;
    const bInstalled = b.status === "installed" ? 0 : 1;
    if (aInstalled !== bInstalled) return aInstalled - bInstalled;
    if (a.recommended !== b.recommended) return a.recommended ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export function formatPlanRows(plan: AiPlan, system?: SystemStatus): PlanRow[] {
  const gpu = gpuSummary(system).devices[0];
  const gpuTotalBytes = gpu?.memory_total_bytes ?? 0;

  const runsOn = plan.device === "cuda" ? plan.device_name.replace(/^NVIDIA (GeForce )?/, "") : "CPU";

  const tilesText = plan.tile
    ? `${plan.tiles} of ${plan.tile} px${plan.batch && plan.batch > 1 ? ` · ${plan.batch} batch` : ""}`
    : "Whole image";

  let memoryText = "System RAM";
  if (plan.estimated_memory_bytes) {
    memoryText =
      gpuTotalBytes > 0
        ? `${formatBytes(plan.estimated_memory_bytes)} of ${formatBytes(gpuTotalBytes)}`
        : `about ${formatBytes(plan.estimated_memory_bytes)}`;
  } else if (plan.device === "cuda") {
    memoryText = "Measured on first run";
  }

  return [
    { k: "Runs on", v: runsOn },
    { k: "Result size", v: formatDimensions(plan.output_width, plan.output_height) },
    { k: "Tiles", v: tilesText },
    { k: "GPU memory", v: memoryText },
    { k: "Disk needed", v: `up to ${formatBytes(plan.disk_bytes)}` },
    { k: "Estimated time", v: plan.calibrated ? "Calibrated for this GPU" : "Measured after run" },
  ];
}

export function assetThumbUrl(id: string): string {
  return `/api/assets/${encodeURIComponent(id)}/thumb`;
}

export function assetPreviewUrl(id: string): string {
  return `/api/assets/${encodeURIComponent(id)}/preview`;
}

export function assetDziUrl(id: string): string {
  return `/api/assets/${encodeURIComponent(id)}/dz/image.dzi`;
}

export function assetDownloadUrl(id: string): string {
  return `/api/assets/${encodeURIComponent(id)}/original`;
}

export function resolveAssetUrl(
  asset: Pick<Asset, "id" | "thumb_url" | "preview_url" | "dzi_url" | "original_url">,
  kind: "thumb" | "preview" | "dzi" | "original",
): string {
  if (kind === "thumb") return asset.thumb_url ?? assetThumbUrl(asset.id);
  if (kind === "preview") return asset.preview_url ?? assetPreviewUrl(asset.id);
  if (kind === "dzi") return asset.dzi_url ?? assetDziUrl(asset.id);
  return asset.original_url || assetDownloadUrl(asset.id);
}
