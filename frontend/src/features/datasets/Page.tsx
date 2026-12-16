import { useSearch } from "@tanstack/react-router";
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import type { Degradation, ForgeDataset } from "@/lib/api/client";
import { formatBytes } from "@/lib/format";
import { isSidePanelOpen, usePrefs } from "@/lib/prefs";
import {
  uploadDatasetZip,
  useCreateForgeDataset,
  useForgeDatasetPreview,
  useForgeDatasets,
  useForgeRuns,
  useRebuildForgeDataset,
  useSetDatasetDegradation,
} from "@/lib/queries/forge";
import {
  Button,
  EmptyState,
  Modal,
  PageHeader,
  Panel,
  PathField,
  Segmented,
  Select,
  SidePanel,
  Slider,
  StatusChip,
  type StatusKey,
  SwitcherMenu,
  Thumbnail,
} from "@/ui";

const DEFAULT_DEGRADATION: Degradation = {
  blur: { low: 0.2, high: 1.5 },
  noise: { low: 0, high: 8 },
  jpeg: { low: 60, high: 95 },
  blur_chance: 0.7,
  noise_chance: 0.5,
  jpeg_chance: 0.6,
};

function datasetSourceLabel(ds: ForgeDataset): string {
  const kind = ds.source?.kind;
  const folder = ds.source?.folder;
  if (kind === "folder" && typeof folder === "string" && folder) return `Folder ${folder}`;
  if (kind === "zip") return "Zip upload";
  return `${ds.images} images`;
}

function datasetStatusKey(state: ForgeDataset["state"]): { key: StatusKey; label: string } {
  switch (state) {
    case "queued":
      return { key: "waiting", label: "Queued" };
    case "running":
      return { key: "running", label: "Building crops" };
    case "succeeded":
      return { key: "ready", label: "Ready" };
    case "failed":
      return { key: "failed", label: "Failed" };
    case "cancelled":
      return { key: "paused", label: "Cancelled" };
  }
}

export function DatasetsPage() {
  const { dataset: searchDatasetId } = useSearch({ from: "/datasets" });
  const sideOpen = usePrefs((s) => isSidePanelOpen(s.sidePanel, "datasets"));
  const toggleSidePanel = usePrefs((s) => s.toggleSidePanel);
  const setSidePanel = usePrefs((s) => s.setSidePanel);
  const setMobileNavOpen = usePrefs((s) => s.setMobileNavOpen);

  const { data: rawDatasets } = useForgeDatasets();
  const { data: rawRuns } = useForgeRuns();
  const datasets = Array.isArray(rawDatasets) ? rawDatasets : [];
  const runs = Array.isArray(rawRuns) ? rawRuns : [];

  const [selectedId, setSelectedId] = useState<string>(searchDatasetId ?? "");
  useEffect(() => {
    if (searchDatasetId) setSelectedId(searchDatasetId);
  }, [searchDatasetId]);

  const activeDataset = datasets.find((d) => d.id === selectedId) ?? datasets[0];

  const [viewMode, setViewMode] = useState<"clean" | "damaged">("clean");
  const [previewSeed, setPreviewSeed] = useState(0);
  const [downscaler, setDownscaler] = useState("bicubic");
  const [cropsPerImage, setCropsPerImage] = useState(8);
  const [degDraft, setDegDraft] = useState<Degradation>(DEFAULT_DEGRADATION);
  const [degDirty, setDegDirty] = useState(false);

  const syncedDatasetRef = useRef<string | null>(null);
  useEffect(() => {
    if (!activeDataset) {
      syncedDatasetRef.current = null;
      return;
    }
    if (syncedDatasetRef.current === activeDataset.id) return;
    syncedDatasetRef.current = activeDataset.id;
    setDegDraft(structuredClone(activeDataset.degradation));
    setCropsPerImage(activeDataset.settings.crops_per_image);
    setDegDirty(false);
  }, [activeDataset]);

  const createDataset = useCreateForgeDataset();
  const setDegradation = useSetDatasetDegradation();
  const rebuildDataset = useRebuildForgeDataset();

  const { data: previewUrl } = useForgeDatasetPreview(
    activeDataset,
    viewMode === "damaged" ? 4 : 1,
    previewSeed,
  );

  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [folderPath, setFolderPath] = useState("/photos");
  const [zipUploading, setZipUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);

  const usedByRun = useMemo(
    () => (activeDataset ? runs.find((r) => r.dataset_id === activeDataset.id) : undefined),
    [activeDataset, runs],
  );

  const handleZipChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setZipUploading(true);
    setNotice(null);
    try {
      const uploaded = await uploadDatasetZip(file);
      const baseName = file.name.replace(/\.zip$/i, "") || "Uploaded dataset";
      const created = await createDataset.mutateAsync({
        name: baseName,
        source: { kind: "zip", zip_key: uploaded.zip_key },
        degradation: degDraft,
      });
      setSelectedId(created.id);
      setNotice(`Imported ${uploaded.images} images from ${file.name}.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not upload zip archive.");
    } finally {
      setZipUploading(false);
    }
  };

  const handleCreateFromFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderName.trim() || !folderPath.trim()) return;
    setNotice(null);
    createDataset.mutate(
      {
        name: folderName.trim(),
        source: { kind: "folder", folder: folderPath.trim() },
        degradation: degDraft,
      },
      {
        onSuccess: (created) => {
          setFolderModalOpen(false);
          setSelectedId(created.id);
          setFolderName("");
        },
        onError: (err) => {
          setNotice(err instanceof Error ? err.message : "Could not create dataset.");
        },
      },
    );
  };

  const handleRebuild = async () => {
    if (!activeDataset) return;
    setNotice(null);
    try {
      if (degDirty) {
        await setDegradation.mutateAsync({ id: activeDataset.id, degradation: degDraft });
        setDegDirty(false);
      }
      await rebuildDataset.mutateAsync(activeDataset.id);
      setPreviewSeed((s) => s + 1);
      setNotice("Dataset crop rebuild queued.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not rebuild crops.");
    }
  };

  const updateDeg = (patch: Partial<Degradation>) => {
    setDegDraft((prev) => ({ ...prev, ...patch }));
    setDegDirty(true);
  };

  const statusMeta = activeDataset ? datasetStatusKey(activeDataset.state) : null;
  const cropSampleIndices = useMemo(() => Array.from({ length: 12 }, (_, i) => i + 1), []);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip,application/zip"
        aria-label="Upload a zip file"
        className="sr-only"
        onChange={(e) => void handleZipChange(e)}
      />

      <PageHeader
        title="Datasets"
        onOpenMobileNav={() => setMobileNavOpen(true)}
        sidePanelOpen={sideOpen}
        onToggleSidePanel={() => toggleSidePanel("datasets")}
        leading={
          <SwitcherMenu
            aria-label="Dataset"
            placeholder="No datasets yet"
            value={activeDataset?.id ?? ""}
            onChange={(id) => {
              setSelectedId(id);
              setNotice(null);
            }}
            items={datasets.map((d) => ({
              id: d.id,
              label: d.name,
              subtitle: `${datasetSourceLabel(d)} · ${d.train_crops.toLocaleString()} crops · ${d.settings.crop} px`,
              badge: d.state === "succeeded" ? undefined : datasetStatusKey(d.state).label,
            }))}
          />
        }
        subtitle={
          notice ? <span className="text-gold">{notice}</span> : "Training pictures for Forge, cut into crops"
        }
        trailing={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              loading={zipUploading}
              onClick={() => zipInputRef.current?.click()}
            >
              Upload a zip
            </Button>
            <Button size="sm" variant="primary" onClick={() => setFolderModalOpen(true)}>
              New from a folder
            </Button>
          </div>
        }
      />

      {!activeDataset ? (
        <div className="flex-1 min-h-0 grid place-items-center p-6">
          <EmptyState
            icon="datasets"
            title="No datasets yet"
            description="Upload a zip of photos or point Forge at a folder on disk to cut clean training crops."
            action={
              <Button variant="primary" onClick={() => setFolderModalOpen(true)}>
                New from a folder
              </Button>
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
          <Panel
            aria-label="Crops"
            title={activeDataset.name}
            subtitle={`${activeDataset.train_crops.toLocaleString()} train · ${activeDataset.val_crops.toLocaleString()} val · ${activeDataset.settings.crop} px · ${formatBytes(activeDataset.size_bytes)}${usedByRun ? ` · used by ${usedByRun.project_name}` : ""}`}
            actions={
              <div className="flex items-center gap-2.5">
                {statusMeta && activeDataset.state !== "succeeded" ? (
                  <StatusChip status={statusMeta.key} label={statusMeta.label} />
                ) : null}
                <Segmented
                  aria-label="Show"
                  size="sm"
                  value={viewMode}
                  onChange={setViewMode}
                  options={[
                    { value: "clean", label: "Clean" },
                    { value: "damaged", label: "As the model sees it" },
                  ]}
                />
              </div>
            }
          >
            {activeDataset.state === "running" || activeDataset.state === "queued" ? (
              <EmptyState
                icon="datasets"
                title="Cutting training crops"
                description={`Processing ${activeDataset.images} images into ${activeDataset.settings.crop} px crops.`}
              />
            ) : activeDataset.state === "failed" ? (
              <EmptyState
                icon="datasets"
                title="Dataset build failed"
                description={
                  typeof activeDataset.error?.detail === "string"
                    ? activeDataset.error.detail
                    : "Check the folder path or archive contents and rebuild."
                }
              />
            ) : (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2 text-xs text-fg-2">
                  <span>
                    {viewMode === "clean"
                      ? `High-resolution target crops (${activeDataset.images} source images)`
                      : `Simulated damage: blur ≤ ${degDraft.blur.high.toFixed(1)} px · noise ≤ ${degDraft.noise.high} · JPEG ≥ ${degDraft.jpeg.low}`}
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => setPreviewSeed((s) => s + 1)}>
                    Refresh sample
                  </Button>
                </div>

                {previewUrl ? (
                  <div className="rounded-[var(--radius-tile)] border border-line bg-sunk p-2.5">
                    <Thumbnail
                      src={previewUrl}
                      alt={`${activeDataset.name} ${viewMode} crop preview`}
                      aspect="16/9"
                      className={
                        viewMode === "damaged" ? "max-h-56 w-full blur-xs contrast-95" : "max-h-56 w-full"
                      }
                    />
                  </div>
                ) : null}

                <div className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2.5">
                  {cropSampleIndices.map((idx) => (
                    <figure key={idx} className="m-0 flex flex-col gap-1">
                      <Thumbnail
                        src={previewUrl}
                        alt={`${activeDataset.name} crop ${idx}`}
                        aspect="square"
                        className={viewMode === "damaged" ? "w-full blur-xs opacity-90" : "w-full"}
                      />
                      <figcaption className="text-xs text-fg-3 truncate">
                        Crop {idx} · {viewMode === "clean" ? "Clean" : "Damaged"}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </div>
            )}
          </Panel>

          <SidePanel
            open={sideOpen}
            onClose={() => setSidePanel("datasets", false)}
            title="How crops are damaged"
            footer={
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-fg-3">
                  {degDirty ? "Unsaved changes" : "Takes about 2 min on the CPU"}
                </span>
                <Button
                  size="sm"
                  variant={degDirty ? "primary" : "secondary"}
                  loading={setDegradation.isPending || rebuildDataset.isPending}
                  onClick={() => void handleRebuild()}
                >
                  Rebuild crops
                </Button>
              </div>
            }
          >
            <div className="flex flex-col gap-4">
              <p className="m-0 text-xs text-fg-2">
                The model learns to undo exactly this. Match it to the photos you plan to fix.
              </p>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs text-fg">
                  <span>Blur</span>
                  <span className="font-mono text-fg-2 tabular-nums">
                    {degDraft.blur.low.toFixed(1)} – {degDraft.blur.high.toFixed(1)} px
                  </span>
                </div>
                <Slider
                  aria-label="Blur"
                  min={0}
                  max={4}
                  step={0.1}
                  unit="px"
                  value={degDraft.blur.high}
                  onChange={(val) => updateDeg({ blur: { ...degDraft.blur, high: val } })}
                />
                <span className="text-xs text-fg-3">Soft focus and camera shake.</span>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs text-fg">
                  <span>Noise</span>
                  <span className="font-mono text-fg-2 tabular-nums">up to {degDraft.noise.high}</span>
                </div>
                <Slider
                  aria-label="Noise"
                  min={0}
                  max={30}
                  step={1}
                  value={degDraft.noise.high}
                  onChange={(val) => updateDeg({ noise: { ...degDraft.noise, high: val } })}
                />
                <span className="text-xs text-fg-3">Grain from high ISO.</span>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs text-fg">
                  <span>JPEG quality</span>
                  <span className="font-mono text-fg-2 tabular-nums">
                    {degDraft.jpeg.low} – {degDraft.jpeg.high}
                  </span>
                </div>
                <Slider
                  aria-label="JPEG quality"
                  min={30}
                  max={100}
                  step={5}
                  value={degDraft.jpeg.low}
                  onChange={(val) => updateDeg({ jpeg: { ...degDraft.jpeg, low: val } })}
                />
                <span className="text-xs text-fg-3">Blocky artefacts from compression.</span>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs text-fg">
                  <span>Crops per picture</span>
                  <span className="font-mono text-fg-2 tabular-nums">{cropsPerImage}</span>
                </div>
                <Slider
                  aria-label="Crops per picture"
                  min={1}
                  max={32}
                  step={1}
                  value={cropsPerImage}
                  onChange={setCropsPerImage}
                />
                <span className="text-xs text-fg-3">More crops, more variety, longer to build.</span>
              </div>

              <div className="flex flex-col gap-1.5 text-xs text-fg-2">
                <label htmlFor="datasets-downscaler">Make the low-res copy with</label>
                <Select
                  id="datasets-downscaler"
                  aria-label="Make the low-res copy with"
                  value={downscaler}
                  onChange={(e) => setDownscaler(e.target.value)}
                  options={[
                    { value: "bicubic", label: "Bicubic, ×4" },
                    { value: "bilinear", label: "Bilinear, ×4" },
                    { value: "random", label: "Random mix" },
                  ]}
                  className="max-w-none w-full"
                />
              </div>
            </div>
          </SidePanel>
        </div>
      )}

      <Modal
        open={folderModalOpen}
        onClose={() => setFolderModalOpen(false)}
        aria-label="New dataset from a folder"
      >
        <form className="p-5 flex flex-col gap-3.5 w-[min(30rem,100%)]" onSubmit={handleCreateFromFolder}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="m-0 font-serif text-xl font-normal text-fg">New dataset from a folder</h2>
            <Button size="sm" variant="ghost" onClick={() => setFolderModalOpen(false)}>
              Cancel
            </Button>
          </div>
          <div className="flex flex-col gap-1.5 text-xs text-fg-2">
            <label htmlFor="folder-dataset-name">Dataset name</label>
            <input
              id="folder-dataset-name"
              type="text"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              placeholder="Harbour scans"
              required
              className="h-[var(--control-h-sm)] px-2.5 rounded-[var(--radius-nav)] border border-line-2 bg-sunk text-fg text-xs w-full box-border"
            />
          </div>
          <div className="flex flex-col gap-1.5 text-xs text-fg-2">
            <span>Folder on disk</span>
            <PathField
              aria-label="Folder on disk"
              value={folderPath}
              onChange={setFolderPath}
              placeholder="/photos"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="submit" variant="primary" loading={createDataset.isPending}>
              Create dataset
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
