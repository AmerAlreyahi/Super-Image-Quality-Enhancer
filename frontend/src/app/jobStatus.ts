import type { JobState } from "@/lib/api/client";
import type { StatusKey } from "@/ui";

const JOB_STATE_STATUS: Record<JobState, StatusKey> = {
  running: "running",
  queued: "waiting",
  succeeded: "finished",
  failed: "failed",
  cancelled: "paused",
};

export function jobStateToStatusKey(state: JobState): StatusKey {
  return JOB_STATE_STATUS[state] ?? "waiting";
}
