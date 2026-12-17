import { jobStateToStatusKey } from "@/app/jobStatus";
import type { Job } from "@/lib/api/client";
import { formatDuration, relativeTime } from "@/lib/format";
import type { StatusKey } from "@/ui";

export type ResultStatusFilterId = "all" | "running" | "waiting" | "done" | "failed";
export type ResultBucketId = Exclude<ResultStatusFilterId, "all">;

export interface ResultFilterOption {
  id: ResultStatusFilterId;
  label: string;
  count: number;
}

export interface ResultBoardColumn {
  id: ResultBucketId;
  label: string;
  status: StatusKey;
}

export interface ResultRow {
  id: string;
  bucket: ResultBucketId;
  status: StatusKey;
  filename: string;
  task: string;
  model: string;
  source: string;
  took: string;
  when: string;
  message: string;
  progressPercent: number;
  outputAssetId: string | null;
  downloadUrl: string | null;
  thumbUrl: string | null;
  failureReason: string | null;
  failureFix: string | null;
  job: Job;
}

const FILTER_DEFS: readonly { id: ResultStatusFilterId; label: string }[] = [
  { id: "all", label: "All" },
  { id: "running", label: "Running" },
  { id: "waiting", label: "Waiting" },
  { id: "done", label: "Finished" },
  { id: "failed", label: "Failed" },
];

export const RESULT_BOARD_COLUMNS: readonly ResultBoardColumn[] = [
  { id: "waiting", label: "Waiting", status: "waiting" },
  { id: "running", label: "Running", status: "running" },
  { id: "done", label: "Finished", status: "finished" },
  { id: "failed", label: "Failed", status: "failed" },
];

export function jobBucket(state: Job["state"]): ResultBucketId {
  switch (state) {
    case "running":
      return "running";
    case "queued":
      return "waiting";
    case "succeeded":
      return "done";
    case "failed":
    case "cancelled":
      return "failed";
  }
}

function readString(obj: Record<string, unknown> | null | undefined, key: string): string | null {
  if (!obj) return null;
  const val = obj[key];
  return typeof val === "string" && val.trim() ? val.trim() : null;
}

function deriveSourceLabel(job: Job): string {
  const params = job.params ?? {};
  const explicit =
    readString(params, "source_label") ?? readString(params, "app_name") ?? readString(params, "source");
  if (explicit) return explicit;
  if (job.origin) return job.origin;
  if (job.kind.startsWith("flow.")) {
    const flowName = readString(params, "flow_name");
    return flowName ? `Flow · ${flowName}` : "Flow";
  }
  if (job.kind.startsWith("forge.")) return "Forge";
  return "This app";
}

function deriveTaskLabel(job: Job): string {
  const params = job.params ?? {};
  const task = readString(params, "task");
  if (task) {
    const scale = params.scale;
    if (task === "upscale" && typeof scale === "number") return `Upscale ×${scale}`;
    return task.charAt(0).toUpperCase() + task.slice(1);
  }
  if (job.kind === "self_test") return "Self-test";
  if (job.kind.startsWith("model.install")) return "Model install";
  if (job.kind.startsWith("flow.")) return "Flow";
  if (job.kind.startsWith("forge.")) return "Training";
  return job.title;
}

export function mapJobToResultRow(job: Job, nowMs: number = Date.now()): ResultRow {
  const params = job.params ?? {};
  const result = job.result ?? null;
  const error = job.error ?? null;
  const bucket = jobBucket(job.state);

  const outputAssetId =
    readString(result, "output_asset_id") ?? readString(result, "asset_id") ?? readString(params, "asset_id");

  const filename = readString(result, "filename") ?? readString(params, "filename") ?? job.title;

  const model =
    readString(result, "model_name") ??
    readString(params, "model_name") ??
    readString(params, "model_id") ??
    "–";

  const failureReason =
    bucket === "failed"
      ? (readString(error, "detail") ?? readString(error, "message") ?? (job.message || "Job did not finish"))
      : null;

  const failureFix = bucket === "failed" ? readString(error, "fix") : null;

  return {
    id: job.id,
    bucket,
    status: jobStateToStatusKey(job.state),
    filename,
    task: deriveTaskLabel(job),
    model,
    source: deriveSourceLabel(job),
    took: job.started_at ? formatDuration(job.started_at, job.finished_at) : "–",
    when: relativeTime(job.created_at ?? job.started_at, nowMs),
    message: job.message,
    progressPercent: Math.round(Math.max(0, Math.min(1, job.progress)) * 100),
    outputAssetId,
    downloadUrl: outputAssetId ? `/api/assets/${encodeURIComponent(outputAssetId)}/original` : null,
    thumbUrl: outputAssetId ? `/api/assets/${encodeURIComponent(outputAssetId)}/thumb` : null,
    failureReason,
    failureFix,
    job,
  };
}

export function buildResultFilters(jobs: readonly Job[]): ResultFilterOption[] {
  const counts: Record<ResultBucketId, number> = {
    running: 0,
    waiting: 0,
    done: 0,
    failed: 0,
  };
  for (const job of jobs) {
    counts[jobBucket(job.state)] += 1;
  }
  return FILTER_DEFS.map((def) => ({
    id: def.id,
    label: def.label,
    count: def.id === "all" ? jobs.length : counts[def.id],
  }));
}

export function filterResultRows(
  rows: readonly ResultRow[],
  filter: ResultStatusFilterId,
  query: string,
): ResultRow[] {
  const q = query.trim().toLowerCase();
  return rows.filter((row) => {
    if (filter !== "all" && row.bucket !== filter) return false;
    if (!q) return true;
    return (
      row.filename.toLowerCase().includes(q) ||
      row.model.toLowerCase().includes(q) ||
      row.task.toLowerCase().includes(q) ||
      row.source.toLowerCase().includes(q)
    );
  });
}
