import type { IconName } from "./icons";

export type StatusKey = "running" | "waiting" | "finished" | "paused" | "failed" | "ready";
export type StatusTone = "gold" | "neutral" | "good" | "warn" | "bad";

export interface StatusMeta {
  label: string;
  icon: IconName;
  tone: StatusTone;
}

/** Single status map (golden rule 13: always colour + icon + word). */
export const STATUS_MAP: Record<StatusKey, StatusMeta> = {
  running: { label: "Running", icon: "dot", tone: "gold" },
  waiting: { label: "Waiting", icon: "minus", tone: "neutral" },
  finished: { label: "Finished", icon: "check", tone: "good" },
  paused: { label: "Paused", icon: "pause", tone: "warn" },
  failed: { label: "Failed", icon: "close", tone: "bad" },
  ready: { label: "Ready", icon: "check", tone: "good" },
};
