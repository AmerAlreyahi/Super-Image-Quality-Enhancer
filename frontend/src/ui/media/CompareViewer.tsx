import { clsx } from "clsx";
import { type ReactNode, useState } from "react";
import { Button } from "../Button";
import { Segmented, type SegmentedOption } from "../controls/Segmented";
import { Slider } from "../controls/Slider";
import { Thumbnail } from "../data/Thumbnail";
import { EmptyState } from "../EmptyState";
import { IconButton } from "../IconButton";
import { Icon } from "../icons";

export type CompareMode = "split" | "side" | "diff";

export interface FilmstripItem {
  id: string;
  name: string;
  src?: string | null;
  selected?: boolean;
}

export interface CompareViewerProps {
  beforeUrl?: string | null;
  afterUrl?: string | null;
  beforeLabel?: string;
  afterLabel?: string;
  mode?: CompareMode;
  defaultMode?: CompareMode;
  onModeChange?: (mode: CompareMode) => void;
  split?: number;
  onSplitChange?: (split: number) => void;
  zoom?: number;
  onZoomChange?: (zoom: number) => void;
  filmstrip?: ReadonlyArray<FilmstripItem>;
  onSelectFilmstrip?: (id: string) => void;
  onAddImage?: () => void;
  addLabel?: string;
  overlay?: ReactNode;
  emptySlot?: ReactNode;
  className?: string;
}

const MODE_OPTIONS: ReadonlyArray<SegmentedOption<CompareMode>> = [
  { value: "split", label: "Split" },
  { value: "side", label: "Side by side" },
  { value: "diff", label: "What changed" },
];

const MIN_ZOOM = 25;
const MAX_ZOOM = 400;
const ZOOM_STEP = 25;

/** Before/after comparison stage with Split, Side-by-side, and Difference modes, zoom bar, and filmstrip. */
export function CompareViewer({
  beforeUrl,
  afterUrl,
  beforeLabel = "Original",
  afterLabel = "Result",
  mode: controlledMode,
  defaultMode = "split",
  onModeChange,
  split: controlledSplit,
  onSplitChange,
  zoom: controlledZoom,
  onZoomChange,
  filmstrip,
  onSelectFilmstrip,
  onAddImage,
  addLabel = "Add",
  overlay,
  emptySlot,
  className,
}: CompareViewerProps) {
  const [internalMode, setInternalMode] = useState<CompareMode>(defaultMode);
  const [internalSplit, setInternalSplit] = useState(50);
  const [internalZoom, setInternalZoom] = useState(100);

  const mode = controlledMode ?? internalMode;
  const split = controlledSplit ?? internalSplit;
  const zoom = controlledZoom ?? internalZoom;

  const setMode = (next: CompareMode) => {
    if (controlledMode === undefined) setInternalMode(next);
    onModeChange?.(next);
  };

  const setSplit = (next: number) => {
    const clamped = Math.min(95, Math.max(5, next));
    if (controlledSplit === undefined) setInternalSplit(clamped);
    onSplitChange?.(clamped);
  };

  const setZoom = (next: number) => {
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    if (controlledZoom === undefined) setInternalZoom(clamped);
    onZoomChange?.(clamped);
  };

  const showFilmstrip = Boolean((filmstrip && filmstrip.length > 0) || onAddImage);

  return (
    <div className={clsx("flex flex-col min-h-0 min-w-0 flex-1 overflow-hidden", className)}>
      {/* Controls bar */}
      <div className="flex-none flex items-center justify-between gap-2.5 px-3.5 py-2.5 border-b border-line bg-panel">
        <Segmented aria-label="View" options={MODE_OPTIONS} value={mode} onChange={setMode} size="sm" />

        {mode === "split" ? (
          <Slider aria-label="Move the divider" min={5} max={95} value={split} unit="%" onChange={setSplit} />
        ) : null}

        <div className="flex items-center gap-1">
          <IconButton
            size="sm"
            variant="ghost"
            aria-label="Zoom out"
            disabled={!beforeUrl || zoom <= MIN_ZOOM}
            onClick={() => setZoom(zoom - ZOOM_STEP)}
          >
            <Icon name="minus" size={14} />
          </IconButton>
          <span className="w-[44px] text-center text-[12px] text-fg-2 tabular-nums select-none">{zoom}%</span>
          <IconButton
            size="sm"
            variant="ghost"
            aria-label="Zoom in"
            disabled={!beforeUrl || zoom >= MAX_ZOOM}
            onClick={() => setZoom(zoom + ZOOM_STEP)}
          >
            <Icon name="plus" size={14} />
          </IconButton>
          <Button
            size="sm"
            variant="ghost"
            disabled={!beforeUrl || zoom === 100}
            onClick={() => setZoom(100)}
          >
            Fit
          </Button>
        </div>
      </div>

      {/* Stage */}
      <div className="relative flex-1 min-h-0 overflow-hidden bg-sunk">
        {!beforeUrl ? (
          <div className="h-full grid place-items-center">
            {emptySlot ?? (
              <EmptyState
                icon="image"
                title="No image loaded"
                description="Open an image to preview, plan, and compare results."
              />
            )}
          </div>
        ) : (
          <div
            className="relative w-full h-full"
            style={{
              transform: zoom !== 100 ? `scale(${zoom / 100})` : undefined,
              transformOrigin: "center center",
            }}
          >
            {mode === "split" ? (
              <>
                {afterUrl ? (
                  <>
                    <img
                      src={afterUrl}
                      alt={afterLabel}
                      className="absolute inset-0 w-full h-full object-contain select-none"
                    />
                    <img
                      src={beforeUrl}
                      alt={beforeLabel}
                      style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
                      className="absolute inset-0 w-full h-full object-contain select-none"
                    />
                    <div
                      aria-hidden="true"
                      style={{ left: `${split}%` }}
                      className="absolute top-0 bottom-0 w-[2px] -ml-[1px] bg-gold pointer-events-none"
                    />
                    <span className="eyebrow absolute top-3 left-3 px-2 py-1 rounded-[var(--radius-tag)] bg-glass text-fg pointer-events-none">
                      {beforeLabel}
                    </span>
                    <span className="eyebrow absolute top-3 right-3 px-2 py-1 rounded-[var(--radius-tag)] bg-glass text-gold pointer-events-none">
                      {afterLabel}
                    </span>
                  </>
                ) : (
                  <>
                    <img
                      src={beforeUrl}
                      alt={beforeLabel}
                      className="absolute inset-0 w-full h-full object-contain select-none"
                    />
                    <span className="eyebrow absolute top-3 left-3 px-2 py-1 rounded-[var(--radius-tag)] bg-glass text-fg pointer-events-none">
                      {beforeLabel}
                    </span>
                  </>
                )}
              </>
            ) : null}

            {mode === "side" ? (
              <div className="absolute inset-0 grid grid-cols-2 gap-[2px] bg-line-2">
                <div className="relative min-w-0 min-h-0 bg-sunk overflow-hidden">
                  <img
                    src={beforeUrl}
                    alt={beforeLabel}
                    className="w-full h-full object-contain select-none"
                  />
                  <span className="eyebrow absolute top-3 left-3 px-2 py-1 rounded-[var(--radius-tag)] bg-glass text-fg pointer-events-none">
                    {beforeLabel}
                  </span>
                </div>
                <div className="relative min-w-0 min-h-0 bg-sunk overflow-hidden">
                  {afterUrl ? (
                    <>
                      <img
                        src={afterUrl}
                        alt={afterLabel}
                        className="w-full h-full object-contain select-none"
                      />
                      <span className="eyebrow absolute top-3 right-3 px-2 py-1 rounded-[var(--radius-tag)] bg-glass text-gold pointer-events-none">
                        {afterLabel}
                      </span>
                    </>
                  ) : (
                    <div className="h-full grid place-items-center p-4 text-center text-[12.5px] text-fg-3">
                      Run a model to see the result here.
                    </div>
                  )}
                </div>
              </div>
            ) : null}

            {mode === "diff" ? (
              <div className="relative w-full h-full bg-sunk overflow-hidden">
                <img
                  src={beforeUrl}
                  alt={beforeLabel}
                  className="absolute inset-0 w-full h-full object-contain select-none"
                />
                {afterUrl ? (
                  <img
                    src={afterUrl}
                    alt={`${afterLabel} difference`}
                    className="absolute inset-0 w-full h-full object-contain select-none mix-blend-difference"
                  />
                ) : null}
                <span className="absolute bottom-3.5 left-3.5 px-2.5 py-1 rounded-[var(--radius-tag)] bg-glass text-[12px] text-fg-2 pointer-events-none">
                  Bright = changed most.
                </span>
              </div>
            ) : null}
          </div>
        )}

        {overlay ? <div className="absolute inset-0 z-10">{overlay}</div> : null}
      </div>

      {/* Filmstrip */}
      {showFilmstrip ? (
        <div className="flex-none h-[76px] flex items-center gap-2 px-3.5 border-t border-line bg-panel overflow-x-auto">
          {filmstrip?.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-label={item.name}
              aria-pressed={Boolean(item.selected)}
              onClick={() => onSelectFilmstrip?.(item.id)}
              className={clsx(
                "flex-none w-[76px] h-[50px] p-0 rounded-[var(--radius-nav)] bg-transparent overflow-hidden cursor-pointer",
                item.selected ? "border-2 border-gold" : "border border-line hover:border-line-2",
              )}
            >
              <Thumbnail src={item.src} alt={item.name} aspect="3/2" className="w-full h-full border-0" />
            </button>
          ))}
          {onAddImage ? (
            <button
              type="button"
              onClick={onAddImage}
              className="flex-none w-[76px] h-[50px] rounded-[var(--radius-nav)] border border-dashed border-line-2 bg-transparent text-fg-2 text-[12px] font-medium cursor-pointer hover:border-gold hover:text-fg"
            >
              {addLabel}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
