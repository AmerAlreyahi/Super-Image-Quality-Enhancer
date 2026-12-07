import { clsx } from "clsx";
import {
  AlertTriangle,
  ChevronsLeftRight,
  Download,
  Maximize,
  Minus,
  Plus,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type OpenSeadragon from "openseadragon";
import { type CSSProperties, type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import { openContextMenu } from "@/components/ui/ContextMenu";
import { Spinner } from "@/components/ui/Spinner";
import type { Asset } from "@/lib/api/client";

export type CompareMode = "split" | "side" | "before" | "after";

type OSDModule = typeof OpenSeadragon;

/** Set once the library has loaded (it is split out of the main bundle). */
let OSD: OSDModule | null = null;

function makeViewer(
  lib: OSDModule,
  element: HTMLElement,
  tileSources: OpenSeadragon.TileSourceOptions[] | string,
) {
  return lib({
    element,
    tileSources: tileSources as never,
    // Clipping the "before" layer needs the canvas drawer.
    drawer: "canvas",
    showNavigationControl: false,
    showNavigator: false,
    maxZoomPixelRatio: 8,
    visibilityRatio: 0.5,
    gestureSettingsMouse: { clickToZoom: false, dblClickToZoom: true },
    crossOriginPolicy: false,
    imageLoaderLimit: 6,
  } as OpenSeadragon.Options);
}

/**
 * Full-resolution before/after viewer over both images' deep-zoom tiles. Both layers are
 * scaled to the same width, so a ×4 result lines up pixel for pixel with its source.
 */
function downloadAsset(url: string, name: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
}

export function DeepCompare({
  before,
  after,
  mode,
  onModeChange,
  floatingChrome = false,
  toolsOpen = false,
  filmstripOpen = false,
}: {
  before: Asset;
  after: Asset | null;
  mode: CompareMode;
  onModeChange?: (mode: CompareMode) => void;
  floatingChrome?: boolean;
  toolsOpen?: boolean;
  filmstripOpen?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const leftHost = useRef<HTMLDivElement>(null);
  const rightHost = useRef<HTMLDivElement>(null);
  const viewers = useRef<OpenSeadragon.Viewer[]>([]);
  const [split, setSplit] = useState(0.5);
  const splitRef = useRef(0.5);
  const [zoom, setZoom] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const userMovedRef = useRef(false);
  const side = mode === "side" && after !== null;

  /** Clip the top ("before") layer to the left of the divider, in screen space. */
  const applyClip = useCallback(() => {
    const v = viewers.current[0];
    if (!v || side || !OSD) return;
    const top = after ? v.world.getItemAt(1) : null;
    if (!top) return;
    const size = top.getContentSize();
    if (mode === "split") {
      const width = v.container.clientWidth;
      const point = v.viewport.pointFromPixel(new OSD.Point(width * splitRef.current, 0), true);
      const x = Math.max(0, Math.min(size.x, top.viewportToImageCoordinates(point).x));
      top.setClip(new OSD.Rect(0, 0, x, size.y));
      top.setOpacity(1);
    } else {
      top.setClip(null as never);
      top.setOpacity(mode === "before" ? 1 : 0);
    }
  }, [after, mode, side]);

  // Viewers are rebuilt only when the images or the layout change; mode changes reuse them.
  // biome-ignore lint/correctness/useExhaustiveDependencies: applyClip is wired through viewer handlers
  useEffect(() => {
    let disposed = false;
    let observer: ResizeObserver | undefined;
    userMovedRef.current = false;
    setError(null);
    setZoom(null);
    void import("openseadragon")
      .then(({ default: lib }) => {
        if (disposed) return;
        OSD = lib;
        const report = (v: OpenSeadragon.Viewer, item: number) => () => {
          const image = v.world.getItemAt(item);
          if (image) setZoom(image.viewportToImageZoom(v.viewport.getZoom(true)) * window.devicePixelRatio);
        };
        const markUserMoved = () => {
          userMovedRef.current = true;
        };
        const fail = () => setError("The zoom tiles couldn't be loaded.");
        if (side && leftHost.current && rightHost.current && after?.dzi_url && before.dzi_url) {
          const left = makeViewer(lib, leftHost.current, before.dzi_url);
          const right = makeViewer(lib, rightHost.current, after.dzi_url);
          let syncing = false;
          const mirror = (from: OpenSeadragon.Viewer, to: OpenSeadragon.Viewer) => () => {
            if (syncing) return;
            syncing = true;
            to.viewport.zoomTo(from.viewport.getZoom(), undefined, true);
            to.viewport.panTo(from.viewport.getCenter(), true);
            syncing = false;
          };
          left.addHandler("viewport-change", mirror(left, right));
          right.addHandler("viewport-change", mirror(right, left));
          right.addHandler("zoom", report(right, 0));
          right.addHandler("open", report(right, 0));
          for (const v of [left, right]) {
            v.addHandler("canvas-drag", markUserMoved);
            v.addHandler("canvas-scroll", markUserMoved);
            v.addHandler("canvas-pinch", markUserMoved);
          }
          left.addHandler("open-failed", fail);
          right.addHandler("open-failed", fail);
          viewers.current = [left, right];
        } else if (host.current && before.dzi_url) {
          const layers = after?.dzi_url
            ? [
                { tileSource: after.dzi_url, x: 0, y: 0, width: 1 },
                { tileSource: before.dzi_url, x: 0, y: 0, width: 1 },
              ]
            : before.dzi_url;
          const v = makeViewer(lib, host.current, layers as never);
          v.addHandler("zoom", report(v, 0));
          v.addHandler("open", () => {
            report(v, 0)();
            applyClip();
          });
          v.addHandler("canvas-drag", markUserMoved);
          v.addHandler("canvas-scroll", markUserMoved);
          v.addHandler("canvas-pinch", markUserMoved);
          v.addHandler("update-viewport", applyClip);
          v.addHandler("open-failed", fail);
          viewers.current = [v];
        }

        const observeTarget = side ? leftHost.current : host.current;
        if (observeTarget && typeof ResizeObserver !== "undefined") {
          observer = new ResizeObserver(() => {
            if (userMovedRef.current) return;
            for (const v of viewers.current) v.viewport.goHome(true);
            applyClip();
          });
          observer.observe(observeTarget);
        }
      })
      .catch(() => setError("The viewer couldn't start."));
    return () => {
      disposed = true;
      observer?.disconnect();
      for (const v of viewers.current) v.destroy();
      viewers.current = [];
    };
  }, [before.dzi_url, after?.dzi_url, side]);

  useEffect(() => {
    splitRef.current = split;
    applyClip();
    viewers.current[0]?.forceRedraw();
  }, [split, applyClip]);

  const dragging = useRef(false);
  const dragFrom = (event: PointerEvent<HTMLDivElement>) => {
    const box = host.current?.getBoundingClientRect();
    if (box) setSplit(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)));
  };

  const zoomBy = (factor: number) => {
    userMovedRef.current = true;
    for (const v of viewers.current.slice(0, 1)) v.viewport.zoomBy(factor);
  };
  const home = () => {
    userMovedRef.current = false;
    for (const v of viewers.current) v.viewport.goHome();
  };
  const actual = () => {
    userMovedRef.current = true;
    const v = viewers.current.at(-1);
    const image = v?.world.getItemAt(0);
    if (v && image) v.viewport.zoomTo(image.imageToViewportZoom(1 / window.devicePixelRatio));
  };

  const tool =
    "grid size-7 place-items-center rounded-xl text-fg-2 transition hover:bg-panel-2/80 hover:text-fg active:scale-95 [&_svg]:size-3.5";
  const checker = after?.has_alpha ? "checker" : "bg-stage";
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: viewer context menu mirrors zoom, compare, and download toolbar controls
    <div
      className="relative h-full min-h-0 min-w-0"
      onContextMenu={(e) => {
        const modeItems =
          after && onModeChange
            ? [
                { type: "separator" as const },
                {
                  id: "mode-split",
                  label: "Split view",
                  checked: mode === "split",
                  onSelect: () => onModeChange("split"),
                },
                {
                  id: "mode-side",
                  label: "Side by side",
                  checked: mode === "side",
                  onSelect: () => onModeChange("side"),
                },
                {
                  id: "mode-before",
                  label: "Original only",
                  checked: mode === "before",
                  onSelect: () => onModeChange("before"),
                },
                {
                  id: "mode-after",
                  label: "Result only",
                  checked: mode === "after",
                  onSelect: () => onModeChange("after"),
                },
              ]
            : [];
        openContextMenu(e, [
          { id: "zoom-in", label: "Zoom in", icon: <ZoomIn />, onSelect: () => zoomBy(1.5) },
          { id: "zoom-out", label: "Zoom out", icon: <ZoomOut />, onSelect: () => zoomBy(1 / 1.5) },
          { id: "actual", label: "Actual size (1:1)", onSelect: actual },
          { id: "fit", label: "Fit to view", icon: <Maximize />, onSelect: home },
          ...modeItems,
          { type: "separator" },
          {
            id: "dl-before",
            label: "Download original",
            icon: <Download />,
            onSelect: () => downloadAsset(before.original_url, before.original_name),
          },
          ...(after
            ? [
                {
                  id: "dl-after",
                  label: "Download result",
                  icon: <Download />,
                  onSelect: () => downloadAsset(after.original_url, after.original_name),
                },
              ]
            : []),
        ]);
      }}
    >
      {side ? (
        <div className="grid size-full grid-cols-2 gap-0.5 bg-line">
          <div ref={leftHost} className={clsx("relative min-h-0", "bg-stage")} data-testid="compare-before" />
          <div ref={rightHost} className={clsx("relative min-h-0", checker)} data-testid="compare-after" />
        </div>
      ) : (
        <div ref={host} className={clsx("absolute inset-0", checker)} data-testid="compare" />
      )}

      {after && (mode === "split" || side) && (
        <>
          <span
            className={clsx(
              "liquid-glass pointer-events-none absolute left-3 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-medium tracking-wider text-fg uppercase",
              floatingChrome ? "top-16 max-lg:top-14" : "top-3",
            )}
          >
            Before
          </span>
          <span
            className={clsx(
              "liquid-glass pointer-events-none absolute rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-medium tracking-wider text-gold uppercase transition-all duration-200",
              floatingChrome ? "top-16 max-lg:top-14" : "top-3",
              side
                ? "left-[calc(50%+12px)]"
                : floatingChrome && toolsOpen
                  ? "lg:right-[368px] right-3"
                  : "right-3",
            )}
          >
            After
          </span>
        </>
      )}
      {after && mode === "split" && (
        <div
          aria-hidden="true"
          className="absolute top-0 bottom-0 w-6 -translate-x-1/2 cursor-ew-resize touch-none"
          style={{ left: `${split * 100}%` }}
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => dragging.current && dragFrom(e)}
          onPointerUp={() => {
            dragging.current = false;
          }}
        >
          <div className="absolute top-0 bottom-0 left-1/2 w-0.5 -translate-x-1/2 bg-gold" />
          <span className="absolute top-1/2 left-1/2 grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-gold bg-bg text-gold">
            <ChevronsLeftRight className="size-4" />
          </span>
        </div>
      )}

      <div
        className={clsx(
          "liquid-glass absolute bottom-3 flex items-center gap-0.5 rounded-2xl border p-1 transition-all duration-200",
          floatingChrome && toolsOpen ? "right-3 lg:right-[368px]" : "right-3",
        )}
      >
        <span className="px-2 font-mono text-[11px] font-medium text-fg tabular-nums">
          {zoom ? `${Math.round(zoom * 100)}%` : "…"}
        </span>
        <button type="button" className={tool} onClick={() => zoomBy(1 / 1.5)} aria-label="Zoom out">
          <Minus />
        </button>
        <button type="button" className={tool} onClick={() => zoomBy(1.5)} aria-label="Zoom in">
          <Plus />
        </button>
        <button
          type="button"
          className="h-7 rounded-xl px-2 text-[11.5px] font-medium text-fg-2 transition hover:bg-panel-2/80 hover:text-fg"
          onClick={actual}
          title="Show result pixels at 100%"
        >
          1:1
        </button>
        <button type="button" className={tool} onClick={home} aria-label="Fit to the view">
          <Maximize />
        </button>
      </div>
      {after && mode === "split" && (
        <label
          className={clsx(
            "liquid-glass absolute left-3 flex items-center gap-2.5 rounded-2xl border px-3 py-1.5 text-[11px] font-medium text-fg transition-all duration-200",
            floatingChrome && filmstripOpen ? "bottom-3 lg:bottom-[94px]" : "bottom-3",
          )}
        >
          Divider
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(split * 100)}
            onChange={(e) => setSplit(Number(e.target.value) / 100)}
            className="range w-28"
            style={{ "--from": "0%", "--to": `${split * 100}%` } as CSSProperties}
          />
        </label>
      )}
      {!zoom && !error && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <Spinner label="Loading tiles" className="size-6 text-cyan" />
        </div>
      )}
      {error && (
        <p className="absolute inset-0 flex items-center justify-center gap-2 text-[13px] text-err">
          <AlertTriangle className="size-4" aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}
