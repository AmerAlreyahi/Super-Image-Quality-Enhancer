import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ChangeEvent, useMemo, useRef, useState } from "react";
import type { Job, Model } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { useJobs, useSystem } from "@/lib/api/queries";
import { uploadModel } from "@/lib/api/uploads";
import { formatBytes, usageSeverity } from "@/lib/format";
import { getCollectionView, isSidePanelOpen, usePrefs } from "@/lib/prefs";
import { useInstallModel, useModels, useRemoveModel } from "@/lib/queries/ai";
import { apiResources } from "@/lib/system";
import { pushToast } from "@/lib/toast";
import {
  Button,
  Collection,
  type CollectionBoardColumn,
  type CollectionViewMode,
  ConfirmDialog,
  type DataTableColumn,
  EmptyState,
  GridCard,
  Meter,
  Modal,
  PageHeader,
  Panel,
  Select,
  SidePanel,
  StatusChip,
  type StatusKey,
  ViewSwitcher,
} from "@/ui";

type TaskFilter = "all" | "upscale" | "restore" | "edit" | "search";

const MODEL_BOARD_COLUMNS: ReadonlyArray<CollectionBoardColumn> = [
  { key: "available", status: "waiting", label: "Not installed", emptyText: "Nothing here" },
  { key: "downloading", status: "running", label: "Downloading", emptyText: "Nothing here" },
  { key: "installed", status: "ready", label: "Installed", emptyText: "Nothing here" },
];

function modelStatusMeta(status: Model["status"]): { key: StatusKey; label: string } {
  switch (status) {
    case "installed":
      return { key: "ready", label: "Installed" };
    case "downloading":
      return { key: "running", label: "Downloading" };
    case "failed":
      return { key: "failed", label: "Failed" };
    case "available":
      return { key: "waiting", label: "Not installed" };
  }
}

function modelBoardGroup(model: Model): string {
  if (model.status === "installed") return "installed";
  if (model.status === "downloading") return "downloading";
  return "available";
}

function matchesTaskFilter(model: Model, filter: TaskFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "upscale":
      return model.task === "upscale";
    case "restore":
      return (
        model.task === "denoise" ||
        model.task === "deblur" ||
        model.task === "colorize" ||
        model.task === "face"
      );
    case "edit":
      return model.task === "erase" || model.task === "background";
    case "search":
      return model.task === "embed";
  }
}

export function ModelsPage() {
  const queryClient = useQueryClient();
  const sideOpen = usePrefs((s) => isSidePanelOpen(s.sidePanel, "models"));
  const toggleSidePanel = usePrefs((s) => s.toggleSidePanel);
  const setSidePanel = usePrefs((s) => s.setSidePanel);
  const setMobileNavOpen = usePrefs((s) => s.setMobileNavOpen);
  const storedView = usePrefs((s) => getCollectionView(s.view, "models", "table"));
  const setView = usePrefs((s) => s.setView);
  const confirmDelete = usePrefs((s) => s.confirmDelete);
  const viewMode: CollectionViewMode = storedView === "list" ? "table" : storedView;

  const { data: rawModels } = useModels();
  const { data: system } = useSystem();
  const { data: rawJobs } = useJobs();
  const models = Array.isArray(rawModels) ? rawModels : [];
  const jobs = Array.isArray(rawJobs) ? rawJobs : [];

  const installModel = useInstallModel();
  const removeModel = useRemoveModel();

  const [filter, setFilter] = useState<TaskFilter>("all");
  const [selectedId, setSelectedId] = useState<string>("");
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [onnxModalOpen, setOnnxModalOpen] = useState(false);
  const [onnxFile, setOnnxFile] = useState<File | null>(null);
  const [onnxName, setOnnxName] = useState("");
  const [onnxTask, setOnnxTask] = useState<"" | "denoise" | "deblur">("");
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const onnxInputRef = useRef<HTMLInputElement>(null);

  const filteredModels = useMemo(() => models.filter((m) => matchesTaskFilter(m, filter)), [filter, models]);
  const selectedModel =
    filteredModels.find((m) => m.id === selectedId) ??
    models.find((m) => m.id === selectedId) ??
    filteredModels[0] ??
    models[0];

  const customModels = useMemo(
    () => models.filter((m) => m.source === "forge" || m.source === "user"),
    [models],
  );

  const installedBytes = useMemo(
    () => models.filter((m) => m.status === "installed").reduce((sum, m) => sum + (m.size_bytes ?? 0), 0),
    [models],
  );
  const disk = apiResources(system)?.disk;
  const diskUsedRatio = disk && disk.total_bytes > 0 ? Math.min(1, Math.max(0, 1 - disk.free_ratio)) : 0.04;
  const diskSummary = disk
    ? `${formatBytes(installedBytes)} used · ${formatBytes(disk.free_bytes)} free`
    : `${formatBytes(installedBytes)} installed`;

  const activeJob: Job | undefined = selectedModel?.job_id
    ? jobs.find((j) => j.id === selectedModel.job_id)
    : undefined;
  const downloadPct =
    selectedModel?.status === "downloading" && selectedModel.bytes_total > 0
      ? Math.round((selectedModel.bytes_done / selectedModel.bytes_total) * 100)
      : activeJob
        ? Math.round((activeJob.progress ?? 0) * 100)
        : 0;

  const columns: ReadonlyArray<DataTableColumn<Model>> = useMemo(
    () => [
      {
        key: "name",
        header: "Model",
        render: (m) => <span className="font-medium text-fg">{m.name}</span>,
      },
      {
        key: "task",
        header: "Task",
        render: (m) => <span className="text-gold">{m.task_label}</span>,
      },
      {
        key: "size",
        header: "Download",
        align: "right",
        render: (m) => <span className="tabular-nums text-fg-2">{formatBytes(m.size_bytes)}</span>,
      },
      {
        key: "license",
        header: "Licence",
        render: (m) => <span className="text-fg-2">{m.license}</span>,
      },
      {
        key: "status",
        header: "Status",
        render: (m) => {
          const meta = modelStatusMeta(m.status);
          return <StatusChip status={meta.key} label={meta.label} />;
        },
      },
    ],
    [],
  );

  const handleOnnxFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0] ?? null;
    setOnnxFile(picked);
    if (picked && !onnxName.trim()) {
      setOnnxName(picked.name.replace(/\.onnx$/i, ""));
    }
    setUploadError(null);
  };

  const handleOnnxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onnxFile) {
      setUploadError("Choose a .onnx model file first.");
      return;
    }
    setUploadError(null);
    setUploadPct(0);
    const result = await uploadModel(
      onnxFile,
      { name: onnxName.trim() || undefined, task: onnxTask || undefined },
      (loaded) => setUploadPct(onnxFile.size > 0 ? Math.round((loaded / onnxFile.size) * 100) : 100),
    );
    setUploadPct(null);
    if (!result.ok) {
      setUploadError(result.error.message);
      return;
    }
    await queryClient.invalidateQueries({ queryKey: keys.models });
    await queryClient.invalidateQueries({ queryKey: keys.jobs });
    setOnnxModalOpen(false);
    setOnnxFile(null);
    setOnnxName("");
  };

  const filterChips: ReadonlyArray<{ id: TaskFilter; label: string }> = [
    { id: "all", label: `All ${models.length}` },
    { id: "upscale", label: "Upscale" },
    { id: "restore", label: "Restore" },
    { id: "edit", label: "Cut and erase" },
    { id: "search", label: "Search" },
  ];

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <PageHeader
        title="Models"
        subtitle="All free for commercial use · checked by SHA-256 · downloads resume"
        onOpenMobileNav={() => setMobileNavOpen(true)}
        sidePanelOpen={sideOpen}
        onToggleSidePanel={() => toggleSidePanel("models")}
        trailing={
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 text-xs text-fg-2 max-md:hidden">
              <span>Disk</span>
              <Meter
                value={Math.round(diskUsedRatio * 100)}
                tone={
                  usageSeverity(diskUsedRatio) === "err"
                    ? "bad"
                    : usageSeverity(diskUsedRatio) === "warn"
                      ? "warn"
                      : "gold"
                }
                aria-label={diskSummary}
                className="w-24"
              />
              <span className="tabular-nums whitespace-nowrap">{diskSummary}</span>
            </div>
            <Button size="sm" variant="primary" onClick={() => setOnnxModalOpen(true)}>
              Add an ONNX model
            </Button>
          </div>
        }
      />

      <div className="flex-none flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 border-b border-line bg-bg">
        <fieldset aria-label="Task" className="m-0 p-0 border-0 flex flex-wrap items-center gap-1.5">
          {filterChips.map((chip) => {
            const active = filter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(chip.id)}
                className={
                  active
                    ? "h-7 px-3 rounded-full border border-line-2 bg-raised text-fg text-xs font-medium cursor-pointer"
                    : "h-7 px-3 rounded-full border border-line bg-transparent text-fg-2 text-xs cursor-pointer hover:text-fg hover:border-line-2"
                }
              >
                {chip.label}
              </button>
            );
          })}
        </fieldset>

        <ViewSwitcher
          views={["table", "grid", "board"]}
          value={viewMode}
          onChange={(next) => setView("models", next)}
          aria-label="View"
        />
      </div>

      <div
        className={
          sideOpen
            ? "flex-1 min-h-0 p-4 grid grid-cols-[minmax(0,1fr)_20rem] max-lg:grid-cols-1 gap-4 overflow-hidden"
            : "flex-1 min-h-0 p-4 grid grid-cols-[minmax(0,1fr)] gap-4 overflow-hidden"
        }
      >
        <Panel padding="none" scrollable={false} aria-label="Catalog" className="min-h-0">
          <div className="flex-1 min-h-0 overflow-auto p-0">
            <Collection
              view={viewMode}
              items={filteredModels}
              getKey={(m) => m.id}
              selectedKey={selectedModel?.id ?? null}
              onSelect={(m) => {
                setSelectedId(m.id);
                setSidePanel("models", true);
              }}
              columns={columns}
              renderGridCard={(m, selected) => {
                const meta = modelStatusMeta(m.status);
                return (
                  <GridCard
                    selected={selected}
                    onClick={() => {
                      setSelectedId(m.id);
                      setSidePanel("models", true);
                    }}
                    subtitle={<span className="eyebrow text-gold">{m.task_label}</span>}
                    title={m.name}
                    footer={
                      <span className="flex items-center justify-between gap-2 w-full">
                        <span className="text-xs text-fg-3">{formatBytes(m.size_bytes)}</span>
                        <StatusChip status={meta.key} label={meta.label} />
                      </span>
                    }
                  />
                );
              }}
              boardColumns={MODEL_BOARD_COLUMNS}
              getBoardGroup={modelBoardGroup}
              renderBoardCard={(m, selected) => (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(m.id);
                    setSidePanel("models", true);
                  }}
                  aria-pressed={selected}
                  className={
                    selected
                      ? "flex flex-col items-start gap-1 w-full p-2.5 rounded-[var(--radius-tile)] border border-gold bg-panel text-left text-fg cursor-pointer"
                      : "flex flex-col items-start gap-1 w-full p-2.5 rounded-[var(--radius-tile)] border border-line bg-panel text-left text-fg cursor-pointer hover:border-line-2"
                  }
                >
                  <span className="eyebrow text-gold">{m.task_label}</span>
                  <span className="font-semibold text-sm text-fg">{m.name}</span>
                  <span className="flex items-center justify-between gap-2 w-full text-xs text-fg-3">
                    <span>{formatBytes(m.size_bytes)}</span>
                    <span>{m.license}</span>
                  </span>
                </button>
              )}
              empty={
                <EmptyState
                  icon="models"
                  title="No matching models"
                  description="Switch task filters or add a local ONNX model."
                />
              }
              aria-label="Model catalog"
              className={viewMode === "table" ? "border-0 rounded-none" : "p-3.5"}
            />
          </div>
        </Panel>

        <SidePanel
          open={sideOpen}
          onClose={() => setSidePanel("models", false)}
          title={selectedModel?.name ?? "Model details"}
          subtitle={selectedModel?.task_label}
          footer={
            selectedModel ? (
              <div className="flex items-center gap-2">
                {selectedModel.status === "installed" ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={removeModel.isPending}
                    onClick={() => {
                      if (confirmDelete) {
                        setConfirmRemoveId(selectedModel.id);
                      } else {
                        removeModel.mutate(selectedModel.id, {
                          onSuccess: () =>
                            pushToast({ title: "Model removed", detail: selectedModel.name, tone: "good" }),
                        });
                      }
                    }}
                  >
                    Remove
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={selectedModel.status === "downloading"}
                    loading={installModel.isPending}
                    onClick={() =>
                      installModel.mutate(selectedModel.id, {
                        onSuccess: () =>
                          pushToast({ title: "Download started", detail: selectedModel.name, tone: "good" }),
                      })
                    }
                  >
                    {selectedModel.status === "downloading" ? "Downloading…" : "Install"}
                  </Button>
                )}
                <Link to="/enhance">
                  <Button size="sm" variant="ghost">
                    Try it in Enhance
                  </Button>
                </Link>
              </div>
            ) : null
          }
        >
          {selectedModel ? (
            <div className="flex flex-col gap-3.5">
              <div className="flex items-center gap-2">
                <StatusChip
                  status={modelStatusMeta(selectedModel.status).key}
                  label={modelStatusMeta(selectedModel.status).label}
                />
                {selectedModel.recommended ? <span className="text-xs text-gold">Recommended</span> : null}
              </div>

              <p className="m-0 text-xs text-fg-2">{selectedModel.summary}</p>

              {selectedModel.status === "downloading" ? (
                <div className="flex flex-col gap-1.5">
                  <Meter value={downloadPct} tone="gold" aria-label="Download progress" />
                  <span className="text-xs text-fg-2 tabular-nums">
                    {downloadPct}% of {formatBytes(selectedModel.size_bytes)} · resumes if it stops
                  </span>
                </div>
              ) : null}

              <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5 gap-y-2 text-xs">
                <dt className="text-fg-2">Download</dt>
                <dd className="m-0 tabular-nums text-fg">{formatBytes(selectedModel.size_bytes)}</dd>
                <dt className="text-fg-2">Licence</dt>
                <dd className="m-0 text-fg">{selectedModel.license}</dd>
                <dt className="text-fg-2">Runs on</dt>
                <dd className="m-0 text-fg">
                  {selectedModel.calibrated.length > 0
                    ? `Calibrated on ${selectedModel.calibrated.join(", ")}`
                    : "GPU, or CPU when none"}
                </dd>
                <dt className="text-fg-2">Checked</dt>
                <dd className="m-0 text-fg">SHA-256 pinned</dd>
                <dt className="text-fg-2">Used by</dt>
                <dd className="m-0 text-fg">Enhance, Flows, connected apps</dd>
              </dl>

              <div className="flex flex-col gap-2 p-3 rounded-[var(--radius-tile)] border border-dashed border-line-2">
                <span className="eyebrow">Your own models</span>
                {customModels.length === 0 ? (
                  <span className="text-xs text-fg-2">No custom Forge or ONNX models added yet.</span>
                ) : (
                  customModels.map((m) => (
                    <span key={m.id} className="text-xs text-fg">
                      <strong className="font-medium">{m.name}</strong> ·{" "}
                      {m.source === "forge" ? "from Forge" : "uploaded ONNX"}
                    </span>
                  ))
                )}
                <span className="text-xs text-fg-3">
                  A new ONNX file runs once on a test image before it is offered anywhere.
                </span>
              </div>
            </div>
          ) : (
            <EmptyState
              icon="models"
              title="No model selected"
              description="Pick any model from the catalog to inspect licence, size, and status."
            />
          )}
        </SidePanel>
      </div>

      <Modal open={onnxModalOpen} onClose={() => setOnnxModalOpen(false)} aria-label="Add an ONNX model">
        <form
          className="p-5 flex flex-col gap-3.5 w-[min(30rem,100%)]"
          onSubmit={(e) => void handleOnnxSubmit(e)}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="m-0 font-serif text-xl font-normal text-fg">Add an ONNX model</h2>
            <Button size="sm" variant="ghost" onClick={() => setOnnxModalOpen(false)}>
              Cancel
            </Button>
          </div>
          <div className="flex flex-col gap-1.5 text-xs text-fg-2">
            <label htmlFor="onnx-file-input">ONNX model file</label>
            <input
              ref={onnxInputRef}
              id="onnx-file-input"
              type="file"
              accept=".onnx"
              onChange={handleOnnxFileChange}
              className="text-xs text-fg"
            />
          </div>
          <div className="flex flex-col gap-1.5 text-xs text-fg-2">
            <label htmlFor="onnx-model-name">Display name</label>
            <input
              id="onnx-model-name"
              type="text"
              value={onnxName}
              onChange={(e) => setOnnxName(e.target.value)}
              placeholder="anime-lines-x2"
              className="h-[var(--control-h-sm)] px-2.5 rounded-[var(--radius-nav)] border border-line-2 bg-sunk text-fg text-xs w-full box-border"
            />
          </div>
          <div className="flex flex-col gap-1.5 text-xs text-fg-2">
            <label htmlFor="onnx-model-task">Task (1× models only)</label>
            <Select
              id="onnx-model-task"
              aria-label="Task"
              value={onnxTask}
              onChange={(e) => setOnnxTask(e.target.value as "" | "denoise" | "deblur")}
              options={[
                { value: "", label: "Auto-detect (super-resolution)" },
                { value: "denoise", label: "Denoise" },
                { value: "deblur", label: "Deblur" },
              ]}
              className="max-w-none w-full"
            />
          </div>
          {uploadPct !== null ? <Meter value={uploadPct} tone="gold" aria-label="Upload progress" /> : null}
          {uploadError ? <p className="m-0 text-xs text-bad">{uploadError}</p> : null}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="submit" variant="primary" loading={uploadPct !== null}>
              Upload &amp; verify
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmRemoveId !== null}
        title="Remove downloaded model?"
        description="This deletes the local weights from disk. You can install the model again anytime."
        confirmLabel="Remove model"
        loading={removeModel.isPending}
        onClose={() => setConfirmRemoveId(null)}
        onConfirm={() => {
          if (!confirmRemoveId) return;
          const id = confirmRemoveId;
          setConfirmRemoveId(null);
          removeModel.mutate(id, {
            onSuccess: () => pushToast({ title: "Model removed", tone: "neutral" }),
          });
        }}
      />
    </div>
  );
}
