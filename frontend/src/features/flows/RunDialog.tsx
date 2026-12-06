import { FlaskConical, Play } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { INPUT } from "@/components/RulesEditor";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { errorMessage, type Flow, type FlowRun } from "@/lib/api/client";
import { useRunFlow } from "./api";

export const DRY_RUN_IMAGES = 10;

/** Choose which images a flow runs on, and whether to try it first. */
export function RunDialog({
  flow,
  open,
  onClose,
  onStarted,
}: {
  flow: Flow;
  open: boolean;
  onClose: () => void;
  onStarted: (run: FlowRun) => void;
}) {
  const run = useRunFlow();
  const [folder, setFolder] = useState("");
  const [dryRun, setDryRun] = useState(!flow.last_run);
  const [limit, setLimit] = useState("");

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset when the dialog opens, not on every change
  useEffect(() => {
    if (!open) return;
    setDryRun(!flow.last_run);
    run.reset();
  }, [open]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    run.mutate(
      {
        id: flow.id,
        source: { kind: "folder", folder: folder.trim() },
        dry_run: dryRun,
        limit: limit ? Number(limit) : null,
      },
      { onSuccess: onStarted },
    );
  };

  const problem = run.error ? errorMessage(run.error) : null;
  const ready = flow.problems.length === 0 && folder.trim().length > 0;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={`Run ${flow.name}`}
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={flow.ai ? "ai" : "primary"}
            type="submit"
            form="run-form"
            icon={dryRun ? <FlaskConical /> : <Play />}
            loading={run.isPending}
            disabled={!ready}
          >
            {dryRun ? "Start dry run" : "Run flow"}
          </Button>
        </div>
      }
    >
      <form id="run-form" onSubmit={submit} className="grid gap-4">
        <label className="grid gap-1.5 rounded-lg border border-cyan bg-cyan-soft p-2.5 text-[12px] text-fg-2">
          <span className="text-[12.5px] font-medium text-fg">Folder on this machine</span>
          <span>Run on images in a directory configured in SIQE_PATH_ROOTS (for example, photos/in).</span>
          <input
            className={INPUT}
            value={folder}
            placeholder="photos/in or /mnt/photos/in"
            aria-label="Folder path"
            onChange={(e) => setFolder(e.target.value)}
          />
        </label>

        <label className="flex items-start gap-2 rounded-lg border border-line p-2.5">
          <input
            type="checkbox"
            className="mt-0.5 accent-[var(--cyan)]"
            checked={dryRun}
            onChange={(e) => setDryRun(e.target.checked)}
          />
          <span className="grid">
            <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-fg">
              <FlaskConical className="size-3.5 text-cyan" aria-hidden="true" />
              Dry run first
            </span>
            <span className="text-[12px] text-fg-2">
              Try it on {DRY_RUN_IMAGES} images. Files are exported to a separate “dry run” folder so you can
              check them; tags, albums, quarantine and saving to the Library are only simulated.
            </span>
          </span>
        </label>

        <label className="grid gap-1 text-[12px] text-fg-2">
          <span className="text-fg">At most this many images</span>
          <input
            type="number"
            min={1}
            className={`${INPUT} w-32`}
            value={limit}
            placeholder={dryRun ? String(DRY_RUN_IMAGES) : "All"}
            onChange={(e) => setLimit(e.target.value)}
          />
        </label>

        {flow.problems.length > 0 && (
          <p role="alert" className="text-[12px] text-err">
            This flow can't run yet: {flow.problems[0]?.message}.
          </p>
        )}
        {problem && (
          <p role="alert" className="text-[12px] text-err">
            {problem.message} {problem.fix}
          </p>
        )}
      </form>
    </Drawer>
  );
}
