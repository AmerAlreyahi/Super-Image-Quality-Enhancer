import { clsx } from "clsx";
import { ClipboardCopy, Eye, Search, Square } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { openContextMenu } from "@/components/ui/ContextMenu";
import { Drawer } from "@/components/ui/Drawer";
import { JobStateChip } from "@/components/ui/JobStateChip";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { toast } from "@/components/ui/Toast";
import type { Job } from "@/lib/api/client";
import { useCancelJob, useJobs } from "@/lib/api/queries";
import { formatDuration, relativeTime } from "@/lib/format";

type JobFilter = "all" | "active" | "succeeded" | "failed";

const FILTERS: { id: JobFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "succeeded", label: "Succeeded" },
  { id: "failed", label: "Failed" },
];

export function JobsPage() {
  const { data, isLoading } = useJobs(200);
  const cancel = useCancelJob();
  const [filter, setFilter] = useState<JobFilter>("all");
  const [query, setQuery] = useState("");
  const [inspectId, setInspectId] = useState<string | null>(null);
  const jobs = data ?? [];

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return jobs.filter((j) => {
      if (filter === "active" && j.state !== "queued" && j.state !== "running") return false;
      if (filter === "failed" && j.state !== "failed" && j.state !== "cancelled") return false;
      if (filter === "succeeded" && j.state !== "succeeded") return false;
      if (!q) return true;
      return (
        j.title.toLowerCase().includes(q) ||
        j.message.toLowerCase().includes(q) ||
        j.id.toLowerCase().includes(q) ||
        j.kind.toLowerCase().includes(q)
      );
    });
  }, [filter, jobs, query]);

  const inspected: Job | undefined = jobs.find((j) => j.id === inspectId);

  return (
    <div className="mx-auto flex h-full min-h-0 max-w-[1320px] flex-col gap-3 p-4 max-md:h-auto md:p-5">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line/80 bg-panel/92 px-4 py-3 shadow-widget backdrop-blur-md">
        <div>
          <h2 className="font-display text-[19px] font-medium">Jobs &amp; Logs</h2>
          <p className="text-[12.5px] text-fg-2">
            Everything SIQE Studio has run, newest first. Click a row to inspect details.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative">
            <Search
              className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted"
              aria-hidden="true"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter logs…"
              aria-label="Filter jobs and logs"
              className="h-8 w-44 rounded-xl border border-line-2 bg-bg pr-3 pl-8 text-[12px] text-fg outline-none transition focus:border-cyan"
            />
          </label>
          <span className="font-mono text-[11.5px] text-muted tabular-nums">
            {visible.length} {visible.length === 1 ? "entry" : "entries"}
          </span>
          <fieldset className="flex rounded-xl border border-line p-0.5">
            <legend className="sr-only">Filter jobs</legend>
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={clsx(
                  "rounded-lg px-2.5 py-1 text-[12px] transition",
                  filter === f.id ? "bg-cyan-soft font-medium text-fg" : "text-fg-2 hover:text-fg",
                )}
              >
                {f.label}
              </button>
            ))}
          </fieldset>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-auto rounded-2xl border border-line/80 bg-panel shadow-widget">
        <table className="w-full min-w-[720px] border-collapse text-[13px]">
          <thead className="sticky top-0 z-10 bg-panel shadow-[0_1px_0_var(--line)]">
            <tr className="text-left font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">
              <th className="px-4 py-2.5 font-medium">State</th>
              <th className="px-4 py-2.5 font-medium">Job</th>
              <th className="px-4 py-2.5 font-medium">Progress</th>
              <th className="px-4 py-2.5 font-medium">Started</th>
              <th className="px-4 py-2.5 font-medium">Duration</th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-muted">
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading && visible.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-muted">
                  {jobs.length === 0
                    ? "No jobs yet. Run the self-test from the Overview to see one."
                    : "No jobs match this filter."}
                </td>
              </tr>
            )}
            {visible.map((job) => {
              const active = job.state === "queued" || job.state === "running";
              return (
                <tr
                  key={job.id}
                  onContextMenu={(e) => {
                    openContextMenu(e, [
                      {
                        id: "inspect-job",
                        label: "Inspect job",
                        icon: <Eye />,
                        onSelect: () => setInspectId(job.id),
                      },
                      {
                        id: "copy-job-id",
                        label: "Copy job ID",
                        icon: <ClipboardCopy />,
                        onSelect: () => {
                          void navigator.clipboard?.writeText(job.id);
                          toast("Copied job ID", "ok");
                        },
                      },
                      {
                        id: "copy-job-msg",
                        label: "Copy status message",
                        icon: <ClipboardCopy />,
                        disabled: !job.message,
                        onSelect: () => {
                          void navigator.clipboard?.writeText(job.message);
                          toast("Copied status message", "ok");
                        },
                      },
                      ...(active
                        ? [
                            { type: "separator" as const },
                            {
                              id: "cancel-job",
                              label: "Cancel job",
                              icon: <Square />,
                              danger: true,
                              onSelect: () => cancel.mutate(job.id),
                            },
                          ]
                        : []),
                    ]);
                  }}
                  className="border-b border-line transition-colors last:border-0 hover:bg-panel-2/60"
                >
                  <td className="px-4 py-2.5">
                    <JobStateChip state={job.state} />
                  </td>
                  <td className="max-w-[420px] px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => setInspectId(job.id)}
                      className="grid w-full text-left hover:underline"
                    >
                      <span className="text-fg">{job.title}</span>
                      <span className="truncate font-mono text-[11.5px] text-muted" title={job.message}>
                        {job.message}
                      </span>
                    </button>
                  </td>
                  <td className="w-[160px] px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <ProgressBar value={job.progress} label={`${job.title} progress`} className="flex-1" />
                      <span className="w-9 text-right font-mono text-[11px] text-muted tabular-nums">
                        {Math.round(job.progress * 100)}%
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap text-fg-2">{relativeTime(job.created_at)}</td>
                  <td className="px-4 py-2.5 font-mono text-[12px] whitespace-nowrap text-fg-2 tabular-nums">
                    {formatDuration(job.started_at, job.finished_at)}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {active ? (
                      <Button
                        size="sm"
                        variant="danger"
                        icon={<Square />}
                        onClick={() => cancel.mutate(job.id)}
                      >
                        Cancel
                      </Button>
                    ) : (
                      <Button size="sm" variant="ghost" icon={<Eye />} onClick={() => setInspectId(job.id)}>
                        Details
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Drawer
        open={Boolean(inspected)}
        onClose={() => setInspectId(null)}
        title={inspected?.title ?? "Job details"}
        footer={
          inspected &&
          (inspected.state === "queued" || inspected.state === "running") && (
            <div className="flex justify-end">
              <Button
                variant="danger"
                size="sm"
                icon={<Square />}
                onClick={() => cancel.mutate(inspected.id)}
              >
                Cancel job
              </Button>
            </div>
          )
        }
      >
        {inspected && (
          <div className="grid gap-4 text-[13px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <JobStateChip state={inspected.state} />
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(inspected.id);
                  toast("Copied job ID", "ok");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2 py-1 font-mono text-[11px] text-fg-2 transition hover:border-cyan hover:text-fg"
              >
                <ClipboardCopy className="size-3" aria-hidden="true" />
                {inspected.id}
              </button>
            </div>
            <dl className="grid grid-cols-[100px_1fr] gap-y-2 text-[12.5px]">
              <dt className="text-muted">Kind</dt>
              <dd className="font-mono text-fg">{inspected.kind}</dd>
              <dt className="text-muted">Progress</dt>
              <dd className="font-mono text-fg">{Math.round(inspected.progress * 100)}%</dd>
              <dt className="text-muted">Duration</dt>
              <dd className="font-mono text-fg">
                {formatDuration(inspected.started_at, inspected.finished_at)}
              </dd>
              <dt className="text-muted">Created</dt>
              <dd className="text-fg-2">{relativeTime(inspected.created_at)}</dd>
            </dl>
            <div className="grid gap-1.5">
              <span className="eyebrow">Status message</span>
              <pre className="max-h-40 overflow-auto rounded-xl border border-line bg-bg p-3 font-mono text-[11.5px] whitespace-pre-wrap text-fg select-text">
                {inspected.message || "—"}
              </pre>
            </div>
            {inspected.error && (
              <div className="grid gap-1.5">
                <span className="eyebrow text-err">Error</span>
                <pre className="max-h-40 overflow-auto rounded-xl border border-err/40 bg-err-soft p-3 font-mono text-[11.5px] whitespace-pre-wrap text-err select-text">
                  {JSON.stringify(inspected.error, null, 2)}
                </pre>
              </div>
            )}
            <div className="grid gap-1.5">
              <span className="eyebrow">Parameters</span>
              <pre className="max-h-56 overflow-auto rounded-xl border border-line bg-bg p-3 font-mono text-[11.5px] text-fg-2 select-text">
                {JSON.stringify(inspected.params ?? {}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
