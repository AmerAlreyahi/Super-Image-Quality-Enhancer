import { clsx } from "clsx";
import { type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../Button";

export interface EraseStroke {
  radius: number;
  points: Array<[number, number]>;
}

export interface EraseOverlayProps {
  aspectWidth: number;
  aspectHeight: number;
  strokes: ReadonlyArray<EraseStroke>;
  brushRadius: number;
  onAddStroke: (stroke: EraseStroke) => void;
  onUndo?: () => void;
  onClear?: () => void;
  disabled?: boolean;
  className?: string;
}

function readGoldToken(): string {
  if (typeof document === "undefined") return "";
  return getComputedStyle(document.documentElement).getPropertyValue("--gold").trim();
}

/** Pointer-driven mask painting canvas aligned to an image's fitted aspect box. */
export function EraseOverlay({
  aspectWidth,
  aspectHeight,
  strokes,
  brushRadius,
  onAddStroke,
  onUndo,
  onClear,
  disabled = false,
  className,
}: EraseOverlayProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rect, setRect] = useState({ x: 0, y: 0, w: 0, h: 0 });
  const [drawing, setDrawing] = useState<EraseStroke | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || aspectWidth <= 0 || aspectHeight <= 0) return;

    const measure = () => {
      const { width, height } = el.getBoundingClientRect();
      if (width <= 0 || height <= 0) return;
      const scale = Math.min(width / aspectWidth, height / aspectHeight);
      const w = aspectWidth * scale;
      const h = aspectHeight * scale;
      setRect({ x: (width - w) / 2, y: (height - h) / 2, w, h });
    };

    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [aspectWidth, aspectHeight]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || rect.w <= 0 || rect.h <= 0) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.w * ratio);
    canvas.height = Math.round(rect.h * ratio);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.scale(ratio, ratio);
    ctx.clearRect(0, 0, rect.w, rect.h);
    ctx.globalAlpha = 0.55;
    const gold = readGoldToken();
    if (gold) {
      ctx.strokeStyle = gold;
      ctx.fillStyle = gold;
    }
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    const activeStrokes = drawing ? [...strokes, drawing] : strokes;
    for (const stroke of activeStrokes) {
      const r = stroke.radius * rect.w;
      const [first, ...rest] = stroke.points;
      if (!first) continue;

      ctx.beginPath();
      ctx.arc(first[0] * rect.w, first[1] * rect.h, r, 0, Math.PI * 2);
      ctx.fill();

      if (rest.length > 0) {
        ctx.lineWidth = r * 2;
        ctx.beginPath();
        ctx.moveTo(first[0] * rect.w, first[1] * rect.h);
        for (const [x, y] of rest) {
          ctx.lineTo(x * rect.w, y * rect.h);
        }
        ctx.stroke();
      }
    }
  }, [rect, strokes, drawing]);

  useEffect(draw, [draw]);

  const normalizePoint = (e: PointerEvent<HTMLCanvasElement>): [number, number] => {
    const bounds = e.currentTarget.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return [0.5, 0.5];
    return [
      Math.min(1, Math.max(0, (e.clientX - bounds.left) / bounds.width)),
      Math.min(1, Math.max(0, (e.clientY - bounds.top) / bounds.height)),
    ];
  };

  const commitStroke = (stroke: EraseStroke | null) => {
    if (stroke && stroke.points.length > 0) {
      onAddStroke(stroke);
    }
    setDrawing(null);
  };

  return (
    <div ref={hostRef} className={clsx("relative w-full h-full overflow-hidden", className)}>
      <canvas
        ref={canvasRef}
        aria-label="Erase mask canvas"
        style={{
          left: rect.x,
          top: rect.y,
          width: rect.w > 0 ? rect.w : "100%",
          height: rect.h > 0 ? rect.h : "100%",
        }}
        className={clsx("absolute touch-none", disabled ? "pointer-events-none" : "cursor-crosshair")}
        onPointerDown={(e) => {
          if (disabled) return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          setDrawing({ radius: brushRadius, points: [normalizePoint(e)] });
        }}
        onPointerMove={(e) => {
          if (!drawing || disabled) return;
          const next = normalizePoint(e);
          setDrawing((prev) => (prev ? { ...prev, points: [...prev.points, next] } : null));
        }}
        onPointerUp={() => commitStroke(drawing)}
        onPointerCancel={() => setDrawing(null)}
      />

      {onUndo || onClear ? (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2 py-1 rounded-[var(--radius-control)] bg-glass border border-line-2 backdrop-blur-md">
          {onUndo ? (
            <Button size="sm" variant="ghost" disabled={disabled || strokes.length === 0} onClick={onUndo}>
              Undo
            </Button>
          ) : null}
          {onClear ? (
            <Button size="sm" variant="ghost" disabled={disabled || strokes.length === 0} onClick={onClear}>
              Clear
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
