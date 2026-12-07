import { useNavigate, useSearch } from "@tanstack/react-router";
import { clsx } from "clsx";
import {
  AlertTriangle,
  ArrowRight,
  Columns2,
  Download,
  Eye,
  ImagePlus,
  Images,
  Library,
  PanelRightClose,
  PanelRightOpen,
  SlidersHorizontal,
  Sparkles,
  SplitSquareHorizontal,
  X,
} from "lucide-react";
import { type DragEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Filmstrip } from "@/components/Filmstrip";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { toast } from "@/components/ui/Toast";
import type { Asset } from "@/lib/api/client";
import { useAssets } from "@/lib/api/shared";
import { formatDimensions } from "@/lib/format";
import { useUploader } from "@/lib/useUploader";
import { useChildren, useModels } from "./api";
import { type CompareMode, DeepCompare } from "./DeepCompare";
import { EraseCanvas } from "./EraseCanvas";
import { ModelLibrary } from "./Models";
import { RunPanel } from "./RunPanel";
import { useAiLabStore } from "./store";

type Tab = "run" | "models";

const MODES: { id: CompareMode; label: string; icon: ReactNode }[] = [
  { id: "split", label: "Split", icon: <SplitSquareHorizontal /> },
  { id: "side", label: "Side by side", icon: <Columns2 /> },
  { id: "before", label: "Original", icon: <Eye /> },
  { id: "after", label: "Result", icon: <Sparkles /> },
];

/** Select each new result as soon as it is ready, so a finished run is shown straight away. */
export function useAutoSelect(results: Asset[] | undefined, select: (id: string) => void) {
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!results) return;
    const ready = results.filter((r) => r.status === "ready");
    if (seen.current === null) {
      seen.current = new Set(ready.map((r) => r.id));
      return;
    }
    const fresh = ready.find((r) => !seen.current?.has(r.id));
    for (const r of ready) seen.current.add(r.id);
    if (fresh) select(fresh.id);
  }, [results, select]);
}

export function AiLabPage() {
  const search = useSearch({ from: "/ai-lab" });
  const navigate = useNavigate({ from: "/ai-lab" });
  const { data: assets, isPending } = useAssets();
  const { data: models } = useModels();
  const [tab, setTab] = useState<Tab>("run");
  const [mode, setMode] = useState<CompareMode>("split");
  const [toolsOpen, setToolsOpen] = useState(true);
  const [filmstripOpen, setFilmstripOpen] = useState(true);
  const [dropping, setDropping] = useState(false);
  const filePicker = useRef<HTMLInputElement>(null);

  const list = assets ?? [];
  const asset = list.find((a) => a.id === search.asset) ?? list.find((a) => !a.parent_id) ?? list[0];
  const { data: children } = useChildren(asset?.id);
  const results = children ?? [];
  const result = results.find((r) => r.id === search.result && r.status === "ready");

  const select = useCallback(
    (id: string) => void navigate({ search: { asset: id }, replace: true }),
    [navigate],
  );
  const selectResult = useCallback(
    (id: string) =>
      void navigate({
        search: (s: { asset?: string; result?: string }) => ({ ...s, result: id }),
        replace: true,
      }),
    [navigate],
  );
  const putAwayResult = useCallback(
    () =>
      void navigate({
        search: (s: { asset?: string; result?: string }) => ({ asset: s.asset }),
        replace: true,
      }),
    [navigate],
  );
  useAutoSelect(children, selectResult);
  const painting = useAiLabStore((s) => s.task === "erase");
  const { upload, rejected, clearRejected, accept } = useUploader((a) => select(a.id));

  const onDropFiles = (e: DragEvent) => {
    if (!e.dataTransfer.files?.length) return;
    e.preventDefault();
    setDropping(false);
    upload(e.dataTransfer.files);
  };

  const downloadCurrent = () => {
    const target = result ?? asset;
    if (!target) return;
    const a = document.createElement("a");
    a.href = target.original_url;
    a.download = target.original_name;
    a.click();
    toast(`Downloading ${target.original_name}`, "ok");
  };

  if (isPending) {
    return (
      <div className="grid h-full place-items-center">
        <Spinner label="Loading images" className="size-6 text-gold" />
      </div>
    );
  }

  const picker = (
    <input
      ref={filePicker}
      type="file"
      multiple
      accept={accept}
      className="hidden"
      data-testid="ailab-file-input"
      onChange={(e) => {
        if (e.target.files?.length) upload(e.target.files);
        e.target.value = "";
      }}
    />
  );

  const installedCount = (models ?? []).filter((m) => m.status === "installed").length;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5 max-lg:h-auto max-lg:min-h-full" data-testid="ailab">
      {rejected.length > 0 && (
        <div
          role="alert"
          className="liquid-glass flex shrink-0 items-center gap-2 rounded-2xl border border-warn/40 bg-warn-soft px-3.5 py-2 text-[12px] text-warn"
        >
          <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">
            Skipped {rejected.join(", ")}: not a supported image type.
          </span>
          <button type="button" onClick={clearRejected} className="underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-line/70 bg-stage shadow-widget max-lg:flex max-lg:flex-col max-lg:gap-3 max-lg:overflow-visible max-lg:border-0 max-lg:bg-transparent max-lg:shadow-none">
        {/* biome-ignore lint/a11y/noStaticElementInteractions: file drop target for image upload onto AI Lab stage */}
        <div
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes("Files")) {
              e.preventDefault();
              setDropping(true);
            }
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
          }}
          onDrop={onDropFiles}
          className="relative h-full w-full min-h-0 max-lg:h-[58vh] max-lg:overflow-hidden max-lg:rounded-2xl max-lg:border max-lg:border-line/70 max-lg:bg-stage"
        >
          {dropping && (
            <div className="pointer-events-none absolute inset-3 z-30 grid place-items-center rounded-2xl border-2 border-dashed border-cyan bg-panel/85 backdrop-blur-md">
              <div className="flex items-center gap-2 text-[14px] font-medium text-cyan">
                <ImagePlus className="size-5" aria-hidden="true" />
                Drop images to open in AI Lab
              </div>
            </div>
          )}

          {asset?.status === "ready" && painting && !result ? (
            <EraseCanvas key={asset.id} asset={asset} floatingChrome filmstripOpen={filmstripOpen} />
          ) : asset?.status === "ready" ? (
            <DeepCompare
              key={`${asset.id}:${result?.id ?? ""}`}
              before={asset}
              after={result ?? null}
              mode={result ? mode : "before"}
              onModeChange={setMode}
              floatingChrome
              toolsOpen={toolsOpen}
              filmstripOpen={filmstripOpen}
            />
          ) : asset ? (
            <div className="grid size-full place-items-center bg-stage text-[12.5px] text-fg-2">
              <span className="flex items-center gap-2">
                <Spinner className="size-3.5" /> Preparing the image
              </span>
            </div>
          ) : (
            <div
              className={clsx(
                "grid size-full place-items-center bg-stage p-6 transition-all duration-200",
                toolsOpen && "lg:pr-[368px]",
              )}
            >
              {picker}
              <div className="liquid-glass grid max-w-[440px] justify-items-center gap-3 rounded-3xl border p-7 text-center">
                <span className="grid size-12 place-items-center rounded-2xl border border-gold/40 bg-gold-soft text-gold">
                  <Sparkles className="size-6" aria-hidden="true" />
                </span>
                <h2 className="font-display text-[19px] font-semibold text-fg">
                  Add an image to try the models
                </h2>
                <p className="text-[13px] text-fg-2">
                  Upscale, denoise or cut out the subject. Results become new images; your original never
                  changes.
                </p>
                <Button variant="primary" icon={<ImagePlus />} onClick={() => filePicker.current?.click()}>
                  Choose images
                </Button>
              </div>
            </div>
          )}

          {/* Floating top-left file info + download pill */}
          <div className="liquid-glass absolute top-3 left-3 z-20 flex max-w-[min(420px,calc(100%-148px))] items-center gap-2 rounded-2xl border px-3 py-1.5 text-[12.5px]">
            {asset ? (
              <>
                <span className="truncate font-semibold text-fg" title={asset.original_name}>
                  {asset.original_name}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-muted max-sm:hidden">
                  {formatDimensions(asset.width, asset.height)}
                </span>
                {result && (
                  <>
                    <ArrowRight className="size-3.5 shrink-0 text-gold" aria-hidden="true" />
                    <span
                      className="truncate font-medium text-gold max-xl:hidden"
                      title={result.original_name}
                    >
                      {result.original_name}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-muted max-sm:hidden">
                      {formatDimensions(result.width, result.height)}
                    </span>
                  </>
                )}
                {asset.status === "ready" && (
                  <button
                    type="button"
                    onClick={downloadCurrent}
                    aria-label={result ? "Download result" : "Download image"}
                    title={result ? "Download AI result" : "Download original image"}
                    className="ml-0.5 grid size-6 shrink-0 place-items-center rounded-xl text-fg-2 transition hover:bg-panel-2/80 hover:text-fg"
                  >
                    <Download className="size-3.5" aria-hidden="true" />
                  </button>
                )}
              </>
            ) : (
              <span className="text-fg-2">AI Lab Stage</span>
            )}
          </div>

          {/* Floating top-center compare mode pill */}
          {result && (
            <fieldset className="liquid-glass absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-0.5 rounded-2xl border p-1 max-lg:top-14 max-lg:left-3 max-lg:translate-x-0">
              <legend className="sr-only">Compare</legend>
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={mode === m.id}
                  onClick={() => setMode(m.id)}
                  title={m.label}
                  className={clsx(
                    "flex h-7 items-center gap-1.5 rounded-xl px-2.5 text-[12px] transition [&_svg]:size-3.5",
                    mode === m.id
                      ? "bg-gold-soft font-medium text-gold shadow-widget"
                      : "text-fg-2 hover:bg-panel-2/70 hover:text-fg",
                  )}
                >
                  {m.icon}
                  <span className="max-2xl:sr-only">{m.label}</span>
                </button>
              ))}
            </fieldset>
          )}

          {/* Floating top-right widget toggle pill */}
          <div className="liquid-glass absolute top-3 right-3 z-20 flex items-center gap-0.5 rounded-2xl border p-1">
            <button
              type="button"
              onClick={() => setFilmstripOpen((v) => !v)}
              aria-pressed={filmstripOpen}
              aria-label={filmstripOpen ? "Hide images strip" : "Show images strip"}
              title={filmstripOpen ? "Hide images strip" : "Show images strip"}
              className={clsx(
                "flex h-7 items-center gap-1.5 rounded-xl px-2.5 text-[12px] font-medium transition max-lg:hidden [&_svg]:size-3.5",
                filmstripOpen ? "bg-cyan-soft text-cyan" : "text-fg-2 hover:bg-panel-2/70 hover:text-fg",
              )}
            >
              <Images aria-hidden="true" />
              <span className="max-xl:sr-only">Images</span>
            </button>
            <button
              type="button"
              onClick={() => setToolsOpen((v) => !v)}
              aria-pressed={toolsOpen}
              aria-label={toolsOpen ? "Hide AI tools" : "Show AI tools"}
              title={toolsOpen ? "Hide AI tools" : "Show AI tools"}
              className={clsx(
                "flex h-7 items-center gap-1.5 rounded-xl px-2.5 text-[12px] font-medium transition [&_svg]:size-3.5",
                toolsOpen ? "bg-gold-soft text-gold" : "text-fg-2 hover:bg-panel-2/70 hover:text-fg",
              )}
            >
              <span className="max-lg:hidden">
                {toolsOpen ? <PanelRightClose aria-hidden="true" /> : <PanelRightOpen aria-hidden="true" />}
              </span>
              <span className="lg:hidden">
                <SlidersHorizontal aria-hidden="true" />
              </span>
              <span className="max-xl:sr-only">Tools</span>
            </button>
          </div>
        </div>

        {/* Floating right AI Tools widget (stacked below stage on mobile/tablet) */}
        <aside
          className={clsx(
            "liquid-glass-strong flex min-h-0 flex-col overflow-hidden rounded-3xl border",
            "lg:absolute lg:top-16 lg:right-3 lg:bottom-3 lg:z-20 lg:w-[344px]",
            !toolsOpen && "hidden",
          )}
          aria-label="AI tools"
        >
          <div className="flex shrink-0 items-center gap-1.5 border-b border-line/70 bg-panel-2/35 p-2">
            <div role="tablist" aria-label="AI tools" className="flex min-w-0 flex-1 gap-1">
              {(
                [
                  ["run", "Run", <Sparkles key="r" />],
                  ["models", `Models (${installedCount})`, <Library key="m" />],
                ] as const
              ).map(([id, label, icon]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`ai-tab-${id}`}
                  aria-selected={tab === id}
                  aria-controls="ai-panel"
                  onClick={() => setTab(id)}
                  className={clsx(
                    "flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-[12.5px] font-medium transition [&_svg]:size-3.5",
                    tab === id
                      ? "bg-gold-soft text-gold shadow-widget"
                      : "text-muted hover:bg-panel-2/60 hover:text-fg",
                  )}
                >
                  {icon}
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setToolsOpen(false)}
              className="grid size-7 shrink-0 place-items-center rounded-xl text-muted transition hover:bg-panel-2/80 hover:text-fg"
              aria-label="Close AI tools"
              title="Close AI tools"
            >
              <X className="size-3.5" />
            </button>
          </div>
          <div
            id="ai-panel"
            role="tabpanel"
            aria-labelledby={`ai-tab-${tab}`}
            className="min-h-0 flex-1 overflow-y-auto p-3.5"
          >
            {!models ? (
              <Spinner label="Loading models" className="size-5 text-gold" />
            ) : tab === "models" ? (
              <ModelLibrary models={models} />
            ) : asset ? (
              <RunPanel
                key={asset.id}
                asset={asset}
                models={models}
                results={results}
                selectedResult={result?.id}
                onSelectResult={selectResult}
                onPaint={putAwayResult}
              />
            ) : (
              <p className="text-[12.5px] text-muted">Add an image first.</p>
            )}
          </div>
        </aside>

        {/* Floating bottom-left Filmstrip dock (stacked on mobile/tablet) */}
        <div
          className={clsx(
            "transition-all duration-200",
            "lg:absolute lg:bottom-3 lg:left-3 lg:z-20",
            toolsOpen ? "lg:max-w-[calc(100%-584px)]" : "lg:max-w-[calc(100%-240px)]",
            !filmstripOpen && "lg:hidden",
          )}
        >
          <Filmstrip
            assets={list}
            selectedId={asset?.id}
            onSelect={select}
            onFiles={upload}
            accept={accept}
            compact
            onClose={() => setFilmstripOpen(false)}
          />
        </div>
      </div>
    </div>
  );
}
