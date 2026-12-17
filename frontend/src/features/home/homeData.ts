import { jobStateToStatusKey } from "@/app/jobStatus";
import type { Job, Model, SystemStatus } from "@/lib/api/client";
import { formatBytes, formatDuration, relativeTime } from "@/lib/format";
import { apiResources } from "@/lib/system";
import type { IconName, StatusKey } from "@/ui";

export interface QuickAction {
  id: string;
  label: string;
  note: string;
  task: string;
  to: string;
  icon: IconName;
}

export interface HomeKpi {
  id: "jobs-today" | "gpu-time" | "disk-used" | "models-ready";
  label: string;
  value: string;
  unit: string;
  note: string;
  points: number[];
}

export interface HomeQueueItem {
  id: string;
  title: string;
  detail: string;
  status: StatusKey;
  progressPercent: number;
}

export interface HomeRecentResult {
  id: string;
  title: string;
  task: string;
  when: string;
  assetId: string | null;
}

export const HOME_QUICK_ACTIONS: readonly QuickAction[] = [
  {
    id: "upscale",
    label: "Upscale",
    note: "×2, ×3 or ×4",
    task: "upscale",
    to: "/enhance?task=upscale",
    icon: "enhance",
  },
  {
    id: "faces",
    label: "Restore faces",
    note: "Old and blurry photos",
    task: "faces",
    to: "/enhance?task=faces",
    icon: "sparkles",
  },
  {
    id: "bg",
    label: "Remove background",
    note: "Clean cut-outs",
    task: "bg",
    to: "/enhance?task=bg",
    icon: "designer",
  },
  {
    id: "erase",
    label: "Erase objects",
    note: "Paint what to remove",
    task: "erase",
    to: "/enhance?task=erase",
    icon: "close",
  },
  {
    id: "denoise",
    label: "Denoise and deblur",
    note: "Fix noise and blur",
    task: "denoise",
    to: "/enhance?task=denoise",
    icon: "training",
  },
  {
    id: "color",
    label: "Colorize",
    note: "B&W to colour",
    task: "color",
    to: "/enhance?task=color",
    icon: "general",
  },
];

function isSameDay(iso: string | null | undefined, nowMs: number): boolean {
  if (!iso) return false;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return false;
  const ref = new Date(nowMs);
  return (
    dt.getFullYear() === ref.getFullYear() &&
    dt.getMonth() === ref.getMonth() &&
    dt.getDate() === ref.getDate()
  );
}

function jobDurationMs(job: Job, nowMs: number): number {
  if (!job.started_at) return 0;
  const start = new Date(job.started_at).getTime();
  const end = job.finished_at ? new Date(job.finished_at).getTime() : nowMs;
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.max(0, end - start);
}

function bucketCounts(timestamps: (string | null | undefined)[], nowMs: number): number[] {
  const buckets = [0, 0, 0, 0, 0, 0];
  const windowMs = 24 * 60 * 60 * 1000;
  const sliceMs = windowMs / buckets.length;
  for (const iso of timestamps) {
    if (!iso) continue;
    const t = new Date(iso).getTime();
    if (Number.isNaN(t)) continue;
    const age = nowMs - t;
    if (age < 0 || age >= windowMs) continue;
    const idx = Math.min(buckets.length - 1, Math.floor((windowMs - age) / sliceMs));
    buckets[idx] = (buckets[idx] ?? 0) + 1;
  }
  const peak = Math.max(...buckets, 0);
  if (peak === 0) return [];
  return buckets.map((n) => n / peak);
}

export function deriveHomeKpis(
  jobs: readonly Job[],
  models: readonly Model[] | undefined,
  system: SystemStatus | undefined,
  nowMs: number = Date.now(),
): HomeKpi[] {
  const todayJobs = jobs.filter((j) => isSameDay(j.created_at ?? j.started_at, nowMs));
  const finishedToday = todayJobs.filter((j) => j.state === "succeeded").length;
  const failedToday = todayJobs.filter((j) => j.state === "failed").length;

  const gpuJobsToday = todayJobs.filter(
    (j) => j.kind === "ai.run" || j.kind.startsWith("forge.train") || j.kind === "self_test",
  );
  const gpuMs = gpuJobsToday.reduce((sum, j) => sum + jobDurationMs(j, nowMs), 0);

  let gpuValue = "–";
  let gpuUnit = "";
  let gpuNote = "No GPU runs today";
  if (gpuMs > 0) {
    if (gpuMs < 60_000) {
      gpuValue = String(Math.max(1, Math.round(gpuMs / 1000)));
      gpuUnit = "s";
    } else {
      gpuValue = String(Math.round(gpuMs / 60_000));
      gpuUnit = "min";
    }
    gpuNote = `${gpuJobsToday.length} ${gpuJobsToday.length === 1 ? "run" : "runs"} today`;
  }

  const disk = apiResources(system)?.disk;
  const diskUsedBytes = disk ? Math.max(0, disk.total_bytes - disk.free_bytes) : null;
  const diskUsedStr = diskUsedBytes != null ? formatBytes(diskUsedBytes) : "–";
  const [diskNum, diskUnit = ""] = diskUsedStr.split(" ");

  const installedModels = (models ?? []).filter((m) => m.status === "installed");
  const catalogCount = installedModels.filter((m) => m.source === "catalog").length;
  const customCount = installedModels.filter((m) => m.source === "forge" || m.source === "user").length;

  return [
    {
      id: "jobs-today",
      label: "Jobs today",
      value: String(todayJobs.length),
      unit: todayJobs.length === 1 ? "job" : "jobs",
      note: `${finishedToday} finished · ${failedToday} failed`,
      points: bucketCounts(
        todayJobs.map((j) => j.created_at ?? j.started_at),
        nowMs,
      ),
    },
    {
      id: "gpu-time",
      label: "GPU time today",
      value: gpuValue,
      unit: gpuUnit,
      note: gpuNote,
      points: bucketCounts(
        gpuJobsToday.map((j) => j.started_at),
        nowMs,
      ),
    },
    {
      id: "disk-used",
      label: "Disk used",
      value: diskNum ?? "–",
      unit: diskUnit,
      note: disk ? `${formatBytes(disk.free_bytes)} free` : "Waiting for system info",
      points: [],
    },
    {
      id: "models-ready",
      label: "Models ready",
      value: models ? String(installedModels.length) : "–",
      unit: models ? (installedModels.length === 1 ? "model" : "models") : "",
      note: models ? `${catalogCount} catalog · ${customCount} yours` : "Loading catalog",
      points: [],
    },
  ];
}

export function pickRunningJob(jobs: readonly Job[]): Job | undefined {
  return jobs.find((j) => j.state === "running");
}

export function buildHomeQueue(jobs: readonly Job[], limit = 12): HomeQueueItem[] {
  const rank = (state: Job["state"]) => {
    if (state === "running") return 0;
    if (state === "queued") return 1;
    return 2;
  };
  return [...jobs]
    .sort((a, b) => rank(a.state) - rank(b.state))
    .slice(0, limit)
    .map((job) => {
      const detail =
        job.state === "running"
          ? job.message || job.kind
          : job.state === "succeeded"
            ? `${job.kind} · ${formatDuration(job.started_at, job.finished_at)}`
            : job.message || job.kind;
      return {
        id: job.id,
        title: job.title,
        detail,
        status: jobStateToStatusKey(job.state),
        progressPercent: Math.round(Math.max(0, Math.min(1, job.progress)) * 100),
      };
    });
}

export function extractRecentResults(
  jobs: readonly Job[],
  nowMs: number = Date.now(),
  limit = 6,
): HomeRecentResult[] {
  const results: HomeRecentResult[] = [];
  for (const job of jobs) {
    if (job.state !== "succeeded" || (job.kind !== "ai.run" && !job.kind.startsWith("flow."))) {
      continue;
    }
    const result = job.result ?? {};
    const assetId =
      typeof result.output_asset_id === "string"
        ? result.output_asset_id
        : typeof result.asset_id === "string"
          ? result.asset_id
          : null;
    if (!assetId) continue;
    results.push({
      id: job.id,
      title: job.title,
      task: job.kind === "ai.run" ? "Enhance" : "Flow",
      when: relativeTime(job.finished_at ?? job.created_at, nowMs),
      assetId,
    });
    if (results.length >= limit) break;
  }
  return results;
}
