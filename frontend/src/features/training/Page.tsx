import { Link, useSearch } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import type { ForgeMetric, ForgeRun, JobEvent } from "@/lib/api/client";
import { useJobEvents } from "@/lib/api/queries";
import { relativeTime } from "@/lib/format";
import { isSidePanelOpen, usePrefs } from "@/lib/prefs";
import {
  downloadForgeOnnx,
  downloadForgeWeights,
  useExportForgeOnnx,
  useForgeDatasets,
  useForgeRun,
  useForgeRunControl,
  useForgeRuns,
  usePublishForgeRun,
} from "@/lib/queries/forge";
import {
  Button,
  EmptyState,
  Icon,
  KpiTile,
  MetricChart,
  type MetricPoint,
  Modal,
  PageHeader,
  Panel,
  SidePanel,
  STATUS_MAP,
  StatusChip,
  type StatusKey,
  SwitcherMenu,
  Thumbnail,
} from "@/ui";

function runStatusMeta(run: ForgeRun): { key: StatusKey; label: string } {
  if (run.paused) return { key: "paused", label: "Paused" };
  switch (run.state) {
    case "running":
      return { key: "running", label: "Running" };
    case "queued":
      return { key: "waiting", label: "Queued" };
    case "succeeded":
      return { key: "finished", label: run.model_id ? "Published" : "Done" };
    case "failed":
      return { key: "failed", label: "Failed" };
    case "cancelled":
      return { key: "waiting", label: "Stopped" };
  }
}

function estimateRemaining(run: ForgeRun): { value: string; unit: string; note: string } {
  if (run.paused) {
    return { value: "Paused", unit: "", note: `Step ${run.step} of ${run.total_steps}` };
  }
  if (run.state === "succeeded") {
    return { value: "Done", unit: "", note: run.finished_at ? relativeTime(run.finished_at) : "Completed" };
  }
  if (run.state === "failed" || run.state === "cancelled") {
    return { value: STATUS_MAP[runStatusMeta(run).key].label, unit: "", note: `Stopped at ${run.step}` };
  }
  if (!run.started_at || run.step <= 0 || run.total_steps <= run.step) {
    return { value: "Starting", unit: "", note: `Device: ${run.device}` };
  }
  const elapsedMs = Math.max(1_000, Date.now() - new Date(run.started_at).getTime());
  const msPerStep = elapsedMs / run.step;
  const remMin = Math.max(1, Math.round(((run.total_steps - run.step) * msPerStep) / 60_000));
  if (remMin >= 60) {
    const h = Math.floor(remMin / 60);
    const m = remMin % 60;
    return { value: `${h} h ${m}`, unit: "min", note: `On ${run.device}` };
  }
  return { value: String(remMin), unit: "min", note: `On ${run.device}` };
}

interface LogEntry {
  id: string;
  time: string;
  title: string;
  detail: string;
  tone: "normal" | "gold" | "warn" | "bad";
}

function buildLogEntries(
  run: ForgeRun,
  metrics: ReadonlyArray<ForgeMetric>,
  jobEvents: ReadonlyArray<JobEvent>,
): LogEntry[] {
  const entries: LogEntry[] = [];
  if (run.error) {
    const msg = typeof run.error.detail === "string" ? run.error.detail : "Training run failed";
    entries.push({ id: "err", time: "Now", title: "Run failed", detail: msg, tone: "bad" });
  }
  if (run.paused) {
    entries.push({
      id: "paused",
      time: "Now",
      title: "Paused",
      detail: `Waiting at step ${run.step}`,
      tone: "warn",
    });
  }
  const reversedNotes = [...(run.notes ?? [])].reverse();
  reversedNotes.forEach((note, idx) => {
    entries.push({
      id: `note-${idx}`,
      time: `Log ${reversedNotes.length - idx}`,
      title: note,
      detail: run.project_name,
      tone: "normal",
    });
  });

  for (const evt of [...jobEvents].reverse().slice(0, 8)) {
    const tone = evt.event === "failed" ? "bad" : evt.event === "retry" ? "warn" : "normal";
    entries.push({
      id: `job-evt-${evt.id}`,
      time: relativeTime(evt.created_at),
      title: `Job ${evt.event}`,
      detail: run.project_name,
      tone,
    });
  }

  const valMetrics = [...metrics].filter((m) => m.kind === "val" && m.psnr !== null).reverse();
  for (const m of valMetrics.slice(0, 12)) {
    const isBest = run.best_step === m.step;
    entries.push({
      id: `val-${m.step}`,
      time: `#${m.step}`,
      title: isBest
        ? `New best: ${(m.psnr ?? 0).toFixed(2)} dB`
        : `Validation: ${(m.psnr ?? 0).toFixed(2)} dB`,
      detail: m.ssim != null ? `SSIM ${m.ssim.toFixed(4)}` : "Held-out validation",
      tone: isBest ? "gold" : "normal",
    });
  }

  if (run.started_at) {
    entries.push({
      id: "started",
      time: relativeTime(run.started_at),
      title: "Run started",
      detail: `${run.settings.steps.toLocaleString()} steps · ${run.settings.precision}`,
      tone: "normal",
    });
  }
  return entries;
}

export function TrainingPage() {
  const { run: searchRunId } = useSearch({ from: "/training" });
  const sideOpen = usePrefs((s) => isSidePanelOpen(s.sidePanel, "training"));
  const toggleSidePanel = usePrefs((s) => s.toggleSidePanel);
  const setSidePanel = usePrefs((s) => s.setSidePanel);
  const setMobileNavOpen = usePrefs((s) => s.setMobileNavOpen);

  const { data: rawRuns } = useForgeRuns();
  const { data: rawDatasets } = useForgeDatasets();
  const runs = Array.isArray(rawRuns) ? rawRuns : [];
  const datasets = Array.isArray(rawDatasets) ? rawDatasets : [];

  const [selectedRunId, setSelectedRunId] = useState<string>(searchRunId ?? "");
  useEffect(() => {
    if (searchRunId) setSelectedRunId(searchRunId);
  }, [searchRunId]);

  const listActiveRun = runs.find((r) => r.id === selectedRunId) ?? runs[0];
  const { data: runDetail } = useForgeRun(listActiveRun?.id);
  const activeRun = runDetail?.run ?? listActiveRun;
  const { data: rawJobEvents } = useJobEvents(activeRun?.job_id);
  const jobEvents = Array.isArray(rawJobEvents) ? rawJobEvents : [];
  const metrics = useMemo(
    () => (Array.isArray(runDetail?.metrics) ? runDetail.metrics : []),
    [runDetail?.metrics],
  );

  const runControl = useForgeRunControl();
  const exportOnnx = useExportForgeOnnx();
  const publishRun = usePublishForgeRun();

  const [publishOpen, setPublishOpen] = useState(false);
  const [publishName, setPublishName] = useState("");
  const [publishSummary, setPublishSummary] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const openPublishModal = () => {
    if (!activeRun) return;
    setPublishName(activeRun.project_name);
    setPublishSummary(
      activeRun.best_psnr != null
        ? `Forge ×${activeRun.scale} model (${activeRun.best_psnr.toFixed(1)} dB validation PSNR)`
        : `Forge ×${activeRun.scale} model`,
    );
    setPublishOpen(true);
  };

  const chartSeries: MetricPoint[] = useMemo(() => {
    const valPoints = metrics.filter((m) => m.kind === "val" && m.psnr !== null);
    const source = valPoints.length > 0 ? valPoints : metrics.filter((m) => m.psnr !== null);
    return source.map((m) => ({ x: m.step, y: Number((m.psnr ?? 0).toFixed(2)) }));
  }, [metrics]);

  const latestPsnr = chartSeries[chartSeries.length - 1]?.y ?? activeRun?.best_psnr ?? null;
  const statusMeta = activeRun ? runStatusMeta(activeRun) : null;
  const isActiveState = activeRun?.state === "running" || activeRun?.state === "queued";
  const remaining = activeRun ? estimateRemaining(activeRun) : null;
  const dataset = activeRun?.dataset_id ? datasets.find((d) => d.id === activeRun.dataset_id) : undefined;
  const logEntries = useMemo(
    () => (activeRun ? buildLogEntries(activeRun, metrics, jobEvents) : []),
    [activeRun, jobEvents, metrics],
  );

  const psnrDelta =
    activeRun?.best_psnr != null && activeRun.bicubic_psnr != null
      ? activeRun.best_psnr - activeRun.bicubic_psnr
      : null;

  const yTicks = useMemo(() => {
    const vals = [...chartSeries.map((p) => p.y)];
    if (activeRun?.bicubic_psnr != null) vals.push(activeRun.bicubic_psnr);
    if (vals.length === 0) return [24, 28, 32, 36];
    const min = Math.floor(Math.min(...vals) - 1);
    const max = Math.ceil(Math.max(...vals) + 1);
    const mid1 = Math.round(min + (max - min) / 3);
    const mid2 = Math.round(min + ((max - min) * 2) / 3);
    return Array.from(new Set([min, mid1, mid2, max])).sort((a, b) => a - b);
  }, [activeRun?.bicubic_psnr, chartSeries]);

  const xTicks = useMemo(() => {
    const total = activeRun?.total_steps ?? 1000;
    return [0, Math.round(total / 3), Math.round((total * 2) / 3), total];
  }, [activeRun?.total_steps]);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <PageHeader
        title="Training"
        onOpenMobileNav={() => setMobileNavOpen(true)}
        sidePanelOpen={sideOpen}
        onToggleSidePanel={() => toggleSidePanel("training")}
        leading={
          <div className="flex items-center gap-2.5">
            <SwitcherMenu
              aria-label="Training run"
              placeholder="No runs yet"
              value={activeRun?.id ?? ""}
              onChange={(id) => {
                setSelectedRunId(id);
                setNotice(null);
              }}
              items={runs.map((r) => {
                const meta = runStatusMeta(r);
                return {
                  id: r.id,
                  label: r.project_name,
                  subtitle: `Step ${r.step} of ${r.total_steps}${r.best_psnr != null ? ` · ${r.best_psnr.toFixed(1)} dB` : ""}`,
                  badge: meta.label,
                };
              })}
            />
            {statusMeta ? <StatusChip status={statusMeta.key} label={statusMeta.label} /> : null}
          </div>
        }
        subtitle={
          notice ? (
            <span className="text-gold">{notice}</span>
          ) : (
            <Link to="/designer" className="text-xs text-gold no-underline hover:underline">
              Open Model designer
            </Link>
          )
        }
        trailing={
          activeRun ? (
            <div className="flex items-center gap-2">
              {isActiveState ? (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={runControl.isPending}
                    onClick={() =>
                      runControl.mutate({
                        id: activeRun.id,
                        action: activeRun.paused ? "resume" : "pause",
                      })
                    }
                  >
                    {activeRun.paused ? "Resume now" : "Pause"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={runControl.isPending}
                    onClick={() => runControl.mutate({ id: activeRun.id, action: "stop" })}
                  >
                    Stop
                  </Button>
                </>
              ) : null}
              <Button
                size="sm"
                variant="secondary"
                disabled={activeRun.best_step === null}
                loading={exportOnnx.isPending}
                onClick={() =>
                  exportOnnx.mutate(activeRun.id, {
                    onSuccess: () => setNotice("ONNX export job started."),
                  })
                }
              >
                Export ONNX
              </Button>
              <Button
                size="sm"
                variant="ai"
                disabled={activeRun.best_step === null}
                onClick={openPublishModal}
              >
                Publish to Enhance
              </Button>
            </div>
          ) : null
        }
      />

      {!activeRun ? (
        <div className="flex-1 min-h-0 grid place-items-center p-6">
          <EmptyState
            icon="training"
            title="No training runs yet"
            description="Design a model in the Model designer and start training on one of your datasets."
            action={
              <Link to="/designer">
                <Button variant="ai">Open Model designer</Button>
              </Link>
            }
          />
        </div>
      ) : (
        <div
          className={
            sideOpen
              ? "flex-1 min-h-0 p-4 grid grid-cols-[minmax(0,1fr)_18.75rem] max-lg:grid-cols-1 gap-4 overflow-hidden"
              : "flex-1 min-h-0 p-4 grid grid-cols-[minmax(0,1fr)] gap-4 overflow-hidden"
          }
        >
          <section
            aria-label="Run"
            className="min-w-0 min-h-0 grid grid-rows-[auto_minmax(0,1fr)_auto] gap-3.5 overflow-hidden"
          >
            <div className="grid grid-cols-4 max-md:grid-cols-2 gap-3">
              <KpiTile
                label="Step"
                value={activeRun.step.toLocaleString()}
                unit={`of ${activeRun.total_steps.toLocaleString()}`}
                note={
                  activeRun.best_step !== null
                    ? `Best checkpoint at step ${activeRun.best_step.toLocaleString()}`
                    : "Waiting for checkpoint"
                }
              />
              <KpiTile
                label="Quality (PSNR)"
                value={activeRun.best_psnr != null ? activeRun.best_psnr.toFixed(1) : "–"}
                unit="dB"
                note={
                  psnrDelta != null
                    ? `${psnrDelta >= 0 ? "+" : ""}${psnrDelta.toFixed(1)} dB vs bicubic`
                    : "Validation PSNR"
                }
              />
              <KpiTile
                label="Loss"
                value={activeRun.last_loss != null ? activeRun.last_loss.toFixed(4) : "–"}
                unit={activeRun.settings.loss.toUpperCase()}
                note={
                  activeRun.best_ssim != null
                    ? `Best SSIM ${activeRun.best_ssim.toFixed(4)}`
                    : `Scale ×${activeRun.scale} · ${activeRun.color.toUpperCase()}`
                }
              />
              <KpiTile
                label="Time left"
                value={remaining?.value ?? "–"}
                unit={remaining?.unit}
                note={remaining?.note}
              />
            </div>

            <Panel
              title="Image quality while training"
              subtitle="Validation PSNR (dB) per step"
              scrollable={false}
              className="min-h-0"
              actions={
                <div className="flex items-center gap-3.5 text-xs text-fg-2">
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden="true" className="w-4 h-0.5 bg-gold inline-block" />
                    This run
                  </span>
                  {activeRun.bicubic_psnr != null ? (
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="w-4 border-t-2 border-dashed border-fg-3 inline-block"
                      />
                      Bicubic ({activeRun.bicubic_psnr.toFixed(1)} dB)
                    </span>
                  ) : null}
                </div>
              }
            >
              <div className="h-full min-h-0 flex items-center">
                {chartSeries.length > 0 ? (
                  <MetricChart
                    ariaLabel={`PSNR curve reaching ${latestPsnr?.toFixed(1) ?? "unknown"} dB at step ${activeRun.step}`}
                    series={chartSeries}
                    baseline={activeRun.bicubic_psnr ?? undefined}
                    xTicks={xTicks}
                    yTicks={yTicks}
                    xMax={activeRun.total_steps}
                    forecast={isActiveState}
                    nowLabel={latestPsnr != null ? `${latestPsnr.toFixed(1)} dB now` : undefined}
                    className="h-full w-full"
                  />
                ) : (
                  <EmptyState
                    icon="training"
                    title="Waiting for the first validation check"
                    description={`Validation runs every ${activeRun.settings.val_every} steps.`}
                  />
                )}
              </div>
            </Panel>

            <Panel padding="sm" scrollable={false}>
              <div className="flex items-center gap-4 max-md:flex-col max-md:items-stretch">
                <div className="flex flex-col gap-0.5 w-40 shrink-0 max-md:w-auto">
                  <span className="eyebrow">
                    Sample · step {(activeRun.best_step ?? activeRun.step).toLocaleString()}
                  </span>
                  <span className="text-xs text-fg-2">
                    {activeRun.sample_url
                      ? "Bicubic input, best model checkpoint, and ground truth."
                      : "Preview appears after the first validation step."}
                  </span>
                </div>

                {activeRun.sample_url ? (
                  <figure className="m-0 flex-1 min-w-0 flex flex-col gap-1">
                    <Thumbnail
                      src={`${activeRun.sample_url}?step=${activeRun.best_step ?? 0}`}
                      alt="Low-res input, model output, and ground truth side by side"
                      aspect="16/9"
                      className="h-24 w-full max-w-xl"
                    />
                    <figcaption className="text-xs text-fg-3">
                      Low-res input · Model output · Ground truth
                    </figcaption>
                  </figure>
                ) : (
                  <div className="flex-1 min-w-0 grid grid-cols-3 gap-3">
                    {(["Low-res input", "Model output", "Ground truth"] as const).map((label) => (
                      <figure key={label} className="m-0 flex flex-col gap-1 min-w-0">
                        <Thumbnail alt={label} aspect="16/9" className="h-20 w-full" />
                        <figcaption className="text-xs text-fg-3 truncate">{label}</figcaption>
                      </figure>
                    ))}
                  </div>
                )}
              </div>
            </Panel>
          </section>

          <SidePanel
            open={sideOpen}
            onClose={() => setSidePanel("training", false)}
            title="What happened"
            subtitle="Newest first"
            footer={
              <div className="flex flex-col gap-2 text-xs">
                <span className="eyebrow">Settings of this run</span>
                <span className="text-fg-2">
                  Dataset:{" "}
                  {dataset
                    ? `${dataset.name} · ${dataset.train_crops.toLocaleString()} crops`
                    : (activeRun.dataset_id ?? "Deleted dataset")}
                </span>
                <span className="text-fg-2">
                  Batch {activeRun.batch} · {activeRun.settings.patch} px · lr {activeRun.settings.lr} ·{" "}
                  {activeRun.settings.loss.toUpperCase()}
                </span>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={activeRun.best_step === null}
                    onClick={() => void downloadForgeWeights(activeRun)}
                  >
                    Download weights
                  </Button>
                  {activeRun.onnx ? (
                    <Button size="sm" variant="ghost" onClick={() => void downloadForgeOnnx(activeRun)}>
                      Download ONNX
                    </Button>
                  ) : null}
                </div>
              </div>
            }
          >
            {logEntries.length === 0 ? (
              <p className="m-0 text-xs text-fg-3">No events recorded yet.</p>
            ) : (
              <ol className="list-none m-0 p-0 flex flex-col">
                {logEntries.map((entry) => (
                  <li key={entry.id} className="flex gap-2.5 py-2.5 border-b border-line last:border-b-0">
                    <span className="font-mono text-xs text-fg-3 w-12 shrink-0 truncate pt-0.5">
                      {entry.time}
                    </span>
                    <span className="flex flex-col gap-0.5 min-w-0">
                      <span
                        className={
                          entry.tone === "gold"
                            ? "text-xs font-medium text-gold"
                            : entry.tone === "warn"
                              ? "text-xs font-medium text-warn"
                              : entry.tone === "bad"
                                ? "text-xs font-medium text-bad"
                                : "text-xs font-medium text-fg"
                        }
                      >
                        {entry.title}
                      </span>
                      <span className="text-xs text-fg-3">{entry.detail}</span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </SidePanel>
        </div>
      )}

      <Modal open={publishOpen} onClose={() => setPublishOpen(false)} aria-label="Publish model to Enhance">
        <form
          className="p-5 flex flex-col gap-3.5 w-[min(28rem,100%)]"
          onSubmit={(e) => {
            e.preventDefault();
            if (!activeRun || !publishName.trim()) return;
            publishRun.mutate(
              {
                id: activeRun.id,
                name: publishName.trim(),
                summary: publishSummary.trim() || `Trained in Forge (×${activeRun.scale})`,
              },
              {
                onSuccess: () => {
                  setPublishOpen(false);
                  setNotice("Publishing job queued — the model will appear in Enhance and Models.");
                },
              },
            );
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="m-0 font-serif text-xl font-normal text-fg">Publish to Enhance</h2>
            <Button size="sm" variant="ghost" onClick={() => setPublishOpen(false)}>
              Cancel
            </Button>
          </div>
          <div className="flex flex-col gap-1.5 text-xs text-fg-2">
            <label htmlFor="publish-model-name">Model name</label>
            <input
              id="publish-model-name"
              type="text"
              value={publishName}
              onChange={(e) => setPublishName(e.target.value)}
              required
              className="h-[var(--control-h-sm)] px-2.5 rounded-[var(--radius-nav)] border border-line-2 bg-sunk text-fg text-xs w-full box-border"
            />
          </div>
          <div className="flex flex-col gap-1.5 text-xs text-fg-2">
            <label htmlFor="publish-model-summary">Summary</label>
            <input
              id="publish-model-summary"
              type="text"
              value={publishSummary}
              onChange={(e) => setPublishSummary(e.target.value)}
              className="h-[var(--control-h-sm)] px-2.5 rounded-[var(--radius-nav)] border border-line-2 bg-sunk text-fg text-xs w-full box-border"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="submit"
              variant="ai"
              loading={publishRun.isPending}
              icon={<Icon name="sparkles" size={14} />}
            >
              Publish model
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
