import { clsx } from "clsx";
import { ClipboardCopy, Square } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { openContextMenu } from "@/components/ui/ContextMenu";
import { JobStateChip } from "@/components/ui/JobStateChip";
import { ProgressBar } from "@/components/ui/ProgressBar";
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
  const jobs = data ?? [];
  const visible = useMemo(() => {
    if (filter === "all") return jobs;
    if (filter === "active") return jobs.filter((j) => j.state === "queued" || j.state === "running");
    if (filter === "failed") return jobs.filter((j) => j.state === "failed" || j.state === "cancelled");
    return jobs.filter((j) => j.state === "succeeded");
  }, [filter, jobs]);

  return (
    <div className="mx-auto flex h-full min-h-0 max-w-[1320px] flex-col gap-3 p-4 max-md:h-auto md:p-5">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line/80 bg-panel px-4 py-3 shadow-widget">
        <div>
          <h2 className="font-display text-[19px] font-medium">Jobs &amp; Logs</h2>
          <p className="text-[12.5px] text-fg-2">
            Everything SIQE Studio has run, newest first. Progress updates live.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11.5px] text-muted tabular-nums">
            {visible.length} {visible.length === 1 ? "entry" : "entries"}
          </span>
          <fieldset className="flex rounded-lg border border-line p-0.5">
            <legend className="sr-only">Filter jobs</legend>
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={clsx(
                  "rounded-md px-2.5 py-1 text-[12px] transition",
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
                        id: "copy-job-id",
                        label: "Copy job ID",
                        icon: <ClipboardCopy />,
                        onSelect: () => void navigator.clipboard?.writeText(job.id),
                      },
                      {
                        id: "copy-job-msg",
                        label: "Copy status message",
                        icon: <ClipboardCopy />,
                        disabled: !job.message,
                        onSelect: () => void navigator.clipboard?.writeText(job.message),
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
                    <div className="text-fg">{job.title}</div>
                    <div className="truncate font-mono text-[11.5px] text-muted" title={job.message}>
                      {job.message}
                    </div>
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
                    {active && (
                      <Button
                        size="sm"
                        variant="danger"
                        icon={<Square />}
                        onClick={() => cancel.mutate(job.id)}
                      >
                        Cancel
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
