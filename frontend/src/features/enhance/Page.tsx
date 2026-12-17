import { useNavigate, useSearch } from "@tanstack/react-router";
import { clsx } from "clsx";
import { type ChangeEvent, type DragEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Asset, errorMessage } from "@/lib/api/client";
import { useAssetJobs, useCancelJob, useJobs, useSystem } from "@/lib/api/queries";
import { useAssets } from "@/lib/api/shared";
import { formatBytes, formatDimensions, relativeTime } from "@/lib/format";
import { isEditableTarget } from "@/lib/keyboard";
import { isSidePanelOpen, usePrefs } from "@/lib/prefs";
import { useChildren, useInstallModel, useModels, usePlan, useStartRun } from "@/lib/queries/ai";
import { pushToast } from "@/lib/toast";
import { useUploader } from "@/lib/useUploader";
import {
  Button,
  Checkbox,
  type CompareMode,
  CompareViewer,
  EmptyState,
  EraseOverlay,
  type EraseStroke,
  Icon,
  Meter,
  PageHeader,
  Panel,
  Segmented,
  Select,
  SidePanel,
  Tag,
} from "@/ui";
import {
  ENHANCE_OUTPUT_FORMATS,
  ENHANCE_SCALES,
  ENHANCE_TASKS,
  type EnhanceScale,
  type EnhanceTaskId,
  formatPlanRows,
  getEnhanceTask,
  isEnhanceTaskId,
  modelsForEnhanceTask,
  resolveAssetUrl,
} from "./enhanceData";

type EnhanceSearch = { task?: string; asset?: string; result?: string };

export function EnhancePage() {
  const search = useSearch({ from: "/enhance" });
  const navigate = useNavigate({ from: "/enhance" });

  const sideOpen = usePrefs((s) => isSidePanelOpen(s.sidePanel, "enhance"));
  const toggleSidePanel = usePrefs((s) => s.toggleSidePanel);
  const setSidePanel = usePrefs((s) => s.setSidePanel);
  const setMobileNavOpen = usePrefs((s) => s.setMobileNavOpen);

  const { data: assets } = useAssets();
  const { data: models } = useModels();
  const { data: system } = useSystem();
  const { data: jobs } = useJobs(30);
  const cancelJob = useCancelJob();
  const installModel = useInstallModel();
  const startRun = useStartRun();

  const taskId: EnhanceTaskId = isEnhanceTaskId(search.task) ? search.task : "upscale";
  const taskSpec = getEnhanceTask(taskId);

  const rootAssets = useMemo(() => (assets ?? []).filter((a) => !a.parent_id), [assets]);
  const asset: Asset | undefined = rootAssets.find((a) => a.id === search.asset) ?? rootAssets[0];

  const { data: children } = useChildren(asset?.id);
  const { data: rawAssetJobs } = useAssetJobs(asset?.id);
  const assetJobs = Array.isArray(rawAssetJobs) ? rawAssetJobs : [];
  const readyResults = useMemo(() => (children ?? []).filter((c) => c.status === "ready"), [children]);
  const result = readyResults.find((r) => r.id === search.result) ?? readyResults[0] ?? null;

  const taskModels = useMemo(() => modelsForEnhanceTask(models, taskId), [models, taskId]);
  const [selectedModelId, setSelectedModelId] = useState<string>("");
  const [scale, setScale] = useState<EnhanceScale>(4);
  const [outputFormat, setOutputFormat] = useState<string>("png");
  const [stripLocation, setStripLocation] = useState(true);
  const [compareMode, setCompareMode] = useState<CompareMode>("split");
  const [strokesByAsset, setStrokesByAsset] = useState<Record<string, EraseStroke[]>>({});
  const [dragging, setDragging] = useState(false);
  const [peekingOriginal, setPeekingOriginal] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const seenResultIdsRef = useRef<Set<string> | null>(null);

  const selectedModel =
    taskModels.find((m) => m.id === selectedModelId) ??
    taskModels.find((m) => m.status === "installed" && (taskId !== "upscale" || m.scale === scale)) ??
    taskModels[0];

  // Auto-select newly completed derived result for the active asset.
  useEffect(() => {
    if (!children) return;
    const ready = children.filter((r) => r.status === "ready");
    if (seenResultIdsRef.current === null) {
      seenResultIdsRef.current = new Set(ready.map((r) => r.id));
      return;
    }
    const fresh = ready.find((r) => !seenResultIdsRef.current?.has(r.id));
    for (const r of ready) seenResultIdsRef.current.add(r.id);
    if (fresh) {
      void navigate({
        search: (prev: EnhanceSearch) => ({ ...prev, asset: asset?.id, result: fresh.id }),
        replace: true,
      });
    }
  }, [asset?.id, children, navigate]);

  const handleUploaded = useCallback(
    (uploaded: Asset) => {
      pushToast({ title: "Image ready", detail: uploaded.original_name, tone: "good" });
      void navigate({
        search: (prev: EnhanceSearch) => ({ ...prev, asset: uploaded.id, result: undefined }),
        replace: true,
      });
    },
    [navigate],
  );
  const uploader = useUploader(handleUploaded);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isEditableTarget(e.target)) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (const item of items) {
        if (item.kind === "file" && item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        uploader.upload(files);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "\\" && !isEditableTarget(e.target)) setPeekingOriginal(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "\\") setPeekingOriginal(false);
    };
    window.addEventListener("paste", onPaste);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [uploader]);

  const planRequest = useMemo(() => {
    if (!asset || !selectedModel || selectedModel.status !== "installed") return null;
    return {
      asset_id: asset.id,
      model_id: selectedModel.id,
      device: "auto" as const,
      restore_faces: false,
    };
  }, [asset, selectedModel]);

  const planQuery = usePlan(planRequest);
  const activeRunJob = useMemo(
    () =>
      (jobs ?? []).find(
        (j) =>
          j.kind === "ai.run" &&
          (j.state === "queued" || j.state === "running") &&
          (!asset || (j.params as { asset_id?: string }).asset_id === asset.id),
      ),
    [asset, jobs],
  );

  const strokes = asset ? (strokesByAsset[asset.id] ?? []) : [];

  const selectTask = (nextTask: EnhanceTaskId) => {
    setSelectedModelId("");
    void navigate({
      search: (prev: EnhanceSearch) => ({ ...prev, task: nextTask }),
      replace: true,
    });
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      uploader.upload(e.target.files);
      e.target.value = "";
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length > 0) {
      uploader.upload(e.dataTransfer.files);
    }
  };

  const handleRun = () => {
    if (!asset || !selectedModel || selectedModel.status !== "installed") return;
    startRun.mutate(
      {
        asset_id: asset.id,
        model_id: selectedModel.id,
        device: "auto",
        restore_faces: false,
        mask: taskId === "erase" ? { strokes } : undefined,
      },
      {
        onSuccess: () => {
          pushToast({
            title: `${taskSpec.label} queued`,
            detail: selectedModel.name,
            tone: "good",
          });
        },
      },
    );
  };

  const handleDownloadResult = () => {
    if (!result) return;
    const anchor = document.createElement("a");
    anchor.href = resolveAssetUrl(result, "original");
    anchor.download = result.original_name;
    anchor.click();
  };

  const canRun = Boolean(
    asset &&
      selectedModel &&
      selectedModel.status === "installed" &&
      (taskId !== "erase" || strokes.length > 0),
  );

  const planRows = planQuery.data ? formatPlanRows(planQuery.data, system) : [];

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        aria-label="Choose image to upload"
        accept={uploader.accept || "image/*"}
        onChange={handleFileChange}
        className="sr-only"
      />

      <PageHeader
        title="Enhance"
        subtitle={
          asset ? (
            <span className="inline-flex items-center gap-2 h-7 px-2.5 rounded-[var(--radius-nav)] bg-sunk border border-line text-xs text-fg">
              <span className="font-medium truncate max-w-48">{asset.original_name}</span>
              <span className="text-fg-3 tabular-nums">
                {formatDimensions(asset.width, asset.height)} · {formatBytes(asset.size_bytes)}
              </span>
            </span>
          ) : (
            "Single-image AI studio"
          )
        }
        onOpenMobileNav={() => setMobileNavOpen(true)}
        sidePanelOpen={sideOpen}
        onToggleSidePanel={() => toggleSidePanel("enhance")}
        trailing={
          <div className="flex items-center gap-2">
            <Button size="md" variant="secondary" onClick={() => fileInputRef.current?.click()}>
              Open image
            </Button>
            <Button size="md" variant="secondary" disabled={!result} onClick={handleDownloadResult}>
              Download result
            </Button>
            <Button
              size="md"
              variant="ai"
              disabled={!canRun}
              loading={startRun.isPending}
              onClick={handleRun}
            >
              Run {taskSpec.label.toLowerCase()}
            </Button>
          </div>
        }
      />

      <div
        className={
          sideOpen
            ? "flex-1 min-h-0 p-4 grid grid-cols-[minmax(0,1fr)_20rem] max-lg:grid-cols-1 gap-4 overflow-hidden"
            : "flex-1 min-h-0 p-4 grid grid-cols-[minmax(0,1fr)] gap-4 overflow-hidden"
        }
      >
        <Panel
          aria-label="Compare"
          scrollable={false}
          padding="none"
          bodyClassName="flex flex-col min-h-0 overflow-hidden"
        >
          <fieldset
            aria-label="What to do"
            className="m-0 border-0 flex-none flex items-center gap-1.5 px-3 py-2.5 border-b border-line overflow-x-auto"
          >
            {ENHANCE_TASKS.map((task) => {
              const active = task.id === taskId;
              return (
                <button
                  key={task.id}
                  type="button"
                  aria-pressed={active}
                  title={task.note}
                  onClick={() => selectTask(task.id)}
                  className={clsx(
                    "flex-none inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[var(--radius-pill)] text-xs font-medium cursor-pointer whitespace-nowrap",
                    "transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)]",
                    active
                      ? "bg-gold-soft border border-gold text-fg"
                      : "bg-transparent border border-line-2 text-fg-2 hover:text-fg hover:bg-hover",
                  )}
                >
                  <Icon name={task.icon} size={14} className="text-gold" />
                  <span>{task.label}</span>
                </button>
              );
            })}
          </fieldset>

          <section
            aria-label="Compare stage"
            className={clsx(
              "flex-1 min-h-0 flex flex-col overflow-hidden",
              dragging && "ring-2 ring-inset ring-gold",
            )}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
          >
            <CompareViewer
              beforeUrl={asset ? resolveAssetUrl(asset, "preview") : null}
              afterUrl={!peekingOriginal && result ? resolveAssetUrl(result, "preview") : null}
              beforeLabel="Original"
              afterLabel={taskId === "upscale" ? `Result ×${selectedModel?.scale ?? scale}` : "Result"}
              mode={compareMode}
              onModeChange={setCompareMode}
              overlay={
                taskId === "erase" && asset ? (
                  <EraseOverlay
                    aspectWidth={asset.width}
                    aspectHeight={asset.height}
                    strokes={strokes}
                    brushRadius={0.018}
                    onAddStroke={(stroke) =>
                      setStrokesByAsset((prev) => ({
                        ...prev,
                        [asset.id]: [...(prev[asset.id] ?? []), stroke],
                      }))
                    }
                    onUndo={() =>
                      setStrokesByAsset((prev) => ({
                        ...prev,
                        [asset.id]: (prev[asset.id] ?? []).slice(0, -1),
                      }))
                    }
                    onClear={() =>
                      setStrokesByAsset((prev) => ({
                        ...prev,
                        [asset.id]: [],
                      }))
                    }
                  />
                ) : undefined
              }
              emptySlot={
                <EmptyState
                  icon="image"
                  title="No image loaded"
                  description="Drop an image here or open one from disk to preview, plan, and enhance."
                  action={
                    <Button variant="primary" onClick={() => fileInputRef.current?.click()}>
                      Open image
                    </Button>
                  }
                />
              }
              filmstrip={rootAssets.map((item) => ({
                id: item.id,
                name: item.original_name,
                src: resolveAssetUrl(item, "thumb"),
                selected: item.id === asset?.id,
              }))}
              onSelectFilmstrip={(id) =>
                void navigate({
                  search: (prev: EnhanceSearch) => ({ ...prev, asset: id, result: undefined }),
                  replace: true,
                })
              }
              onAddImage={() => fileInputRef.current?.click()}
            />
          </section>
        </Panel>

        <SidePanel
          open={sideOpen}
          onClose={() => setSidePanel("enhance", false)}
          title={<span className="eyebrow">{taskSpec.label} options</span>}
          aria-label="Options"
        >
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5 text-xs text-fg-2">
              <label htmlFor="enhance-model-select">Model</label>
              <Select
                id="enhance-model-select"
                aria-label="Model"
                value={selectedModel?.id ?? ""}
                onChange={(e) => setSelectedModelId(e.target.value)}
                options={
                  taskModels.length > 0
                    ? taskModels.map((m) => ({
                        value: m.id,
                        label: m.status === "installed" ? m.name : `${m.name} (not installed)`,
                      }))
                    : [{ value: "", label: "No models for this task", disabled: true }]
                }
                className="max-w-none w-full"
              />
            </div>

            {selectedModel && selectedModel.status !== "installed" ? (
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-[var(--radius-nav)] border border-line-2 bg-raised">
                <span className="text-xs text-fg-2">
                  {selectedModel.status === "downloading" ? "Installing model…" : "Weights not installed"}
                </span>
                <Button
                  size="sm"
                  variant="ai"
                  loading={installModel.isPending || selectedModel.status === "downloading"}
                  onClick={() => installModel.mutate(selectedModel.id)}
                >
                  Install
                </Button>
              </div>
            ) : null}

            {taskSpec.supportsScale ? (
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-fg-2">Scale</span>
                <Segmented
                  aria-label="Scale"
                  value={String(scale)}
                  onChange={(val) => setScale(Number(val) as EnhanceScale)}
                  options={ENHANCE_SCALES.map((s) => ({ value: String(s), label: `×${s}` }))}
                />
              </div>
            ) : null}

            <div className="flex flex-col gap-1.5 text-xs text-fg-2">
              <label htmlFor="enhance-format-select">Save as</label>
              <Select
                id="enhance-format-select"
                aria-label="Save as"
                value={outputFormat}
                onChange={(e) => setOutputFormat(e.target.value)}
                options={ENHANCE_OUTPUT_FORMATS.map((fmt) => ({ value: fmt.id, label: fmt.label }))}
                className="max-w-none w-full"
              />
            </div>

            <Checkbox
              checked={stripLocation}
              onChange={setStripLocation}
              label="Remove location data"
              aria-label="Remove location data"
            />

            {activeRunJob ? (
              <div className="flex flex-col gap-2 p-3 rounded-[var(--radius-tile)] border border-[var(--gold-line)] bg-gold-soft">
                <div className="flex items-center justify-between gap-2">
                  <span className="eyebrow text-gold">Running</span>
                  <Button size="sm" variant="ghost" onClick={() => cancelJob.mutate(activeRunJob.id)}>
                    Cancel
                  </Button>
                </div>
                <Meter
                  value={Math.round(activeRunJob.progress * 100)}
                  tone="gold"
                  aria-label="Enhancement run progress"
                />
                <span className="text-xs text-fg-2 truncate">
                  {activeRunJob.message || "Processing image…"}
                </span>
              </div>
            ) : null}

            <div
              data-testid="enhance-plan"
              className="flex flex-col gap-2 p-3 rounded-[var(--radius-tile)] border border-dashed border-line-2"
            >
              <span className="eyebrow">Plan before you run</span>
              {!asset ? (
                <span className="text-xs text-fg-3">Open an image to compute memory and tile plan.</span>
              ) : planQuery.isPending ? (
                <span className="text-xs text-fg-3">Computing plan…</span>
              ) : planQuery.error ? (
                <span className="text-xs text-bad">{errorMessage(planQuery.error).message}</span>
              ) : planRows.length > 0 ? (
                <>
                  {planRows.map((row) => (
                    <div key={row.k} className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-fg-2">{row.k}</span>
                      <span className="font-medium text-fg text-right tabular-nums">{row.v}</span>
                    </div>
                  ))}
                  {planQuery.data?.warnings.map((warning) => (
                    <Tag key={warning} tone="warn" className="self-start">
                      {warning}
                    </Tag>
                  ))}
                </>
              ) : (
                <span className="text-xs text-fg-3">Install the selected model to preview a plan.</span>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="eyebrow">Earlier runs on this image</span>
              {readyResults.length === 0 && (assetJobs ?? []).length === 0 ? (
                <span className="text-xs text-fg-3">No previous runs for this image yet.</span>
              ) : (
                <div className="flex flex-col gap-1">
                  {readyResults.map((child) => (
                    <button
                      key={child.id}
                      type="button"
                      onClick={() =>
                        void navigate({
                          search: (prev: EnhanceSearch) => ({ ...prev, asset: asset?.id, result: child.id }),
                          replace: true,
                        })
                      }
                      className={clsx(
                        "flex items-center justify-between gap-2 w-full px-2.5 py-1.5 border-0 rounded-[var(--radius-nav)] text-left text-xs cursor-pointer",
                        child.id === result?.id
                          ? "bg-gold-soft text-fg"
                          : "bg-transparent text-fg-2 hover:bg-hover hover:text-fg",
                      )}
                    >
                      <span className="truncate">{child.original_name}</span>
                      <span className="flex-none text-fg-3">{relativeTime(child.created_at)}</span>
                    </button>
                  ))}
                  {readyResults.length === 0
                    ? (assetJobs ?? []).slice(0, 5).map((job) => (
                        <div
                          key={job.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[var(--radius-nav)] text-xs text-fg-2"
                        >
                          <span className="truncate">{job.title}</span>
                          <span className="flex-none text-fg-3">{job.state}</span>
                        </div>
                      ))
                    : null}
                </div>
              )}
            </div>
          </div>
        </SidePanel>
      </div>
    </div>
  );
}
