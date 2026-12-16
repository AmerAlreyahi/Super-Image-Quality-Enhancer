import { clsx } from "clsx";
import { IconButton } from "../IconButton";
import { Icon } from "../icons";
import { FloatingPanel } from "../layout/Floating";

export interface ZoomControlProps {
  /** Scale factor where 1 represents 100%. */
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  paletteOpen?: boolean;
  className?: string;
}

/** Bottom-left floating canvas zoom bar that slides aside when the block palette opens. */
export function ZoomControl({
  zoom,
  onZoomIn,
  onZoomOut,
  onReset,
  paletteOpen = false,
  className,
}: ZoomControlProps) {
  return (
    <FloatingPanel
      role="region"
      aria-label="Zoom"
      className={clsx(
        "absolute bottom-3 z-10 flex items-center gap-0.5 p-1 transition-[left] duration-[var(--dur-base)] ease-[var(--ease-out)]",
        paletteOpen ? "left-[260px]" : "left-[68px]",
        className,
      )}
    >
      <IconButton size="sm" variant="ghost" aria-label="Zoom out" onClick={onZoomOut}>
        <Icon name="minus" size={14} />
      </IconButton>
      <button
        type="button"
        onClick={onReset}
        aria-label="Reset zoom"
        className="h-[var(--control-h-sm)] min-w-[52px] px-1.5 border-0 rounded-[var(--radius-tag)] bg-transparent text-fg font-mono text-[11.5px] tabular-nums cursor-pointer hover:bg-hover"
      >
        {Math.round(zoom * 100)}%
      </button>
      <IconButton size="sm" variant="ghost" aria-label="Zoom in" onClick={onZoomIn}>
        <Icon name="plus" size={14} />
      </IconButton>
    </FloatingPanel>
  );
}
