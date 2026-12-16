import { clsx } from "clsx";

export interface MetricPoint {
  x: number;
  y: number;
}

export interface MetricChartProps {
  series: ReadonlyArray<MetricPoint>;
  baseline?: number;
  xTicks?: ReadonlyArray<number>;
  yTicks?: ReadonlyArray<number>;
  xMax?: number;
  forecast?: boolean;
  nowLabel?: string;
  ariaLabel: string;
  className?: string;
}

const VIEW_W = 640;
const VIEW_H = 240;
const PLOT_LEFT = 40;
const PLOT_RIGHT = 630;
const PLOT_TOP = 24;
const PLOT_BOTTOM = 208;
const PLOT_W = PLOT_RIGHT - PLOT_LEFT;
const PLOT_H = PLOT_BOTTOM - PLOT_TOP;

function computeAutoTicks(min: number, max: number, count: number): number[] {
  if (count <= 1 || max <= min) return [min];
  const step = (max - min) / (count - 1);
  return Array.from({ length: count }, (_, i) => Number((min + step * i).toFixed(2)));
}

/** Responsive SVG line-and-area chart matching Ground Station Training metrics. */
export function MetricChart({
  series,
  baseline,
  xTicks,
  yTicks,
  xMax,
  forecast = true,
  nowLabel,
  ariaLabel,
  className,
}: MetricChartProps) {
  const xCandidates = [...series.map((p) => p.x), ...(xTicks ?? []), ...(xMax !== undefined ? [xMax] : [])];
  const minX = xCandidates.length > 0 ? Math.min(...xCandidates) : 0;
  const maxX = xCandidates.length > 0 ? Math.max(...xCandidates) : 1;
  const spanX = maxX - minX || 1;

  const yCandidates = [
    ...series.map((p) => p.y),
    ...(yTicks ?? []),
    ...(baseline !== undefined ? [baseline] : []),
  ];
  const rawMinY = yCandidates.length > 0 ? Math.min(...yCandidates) : 0;
  const rawMaxY = yCandidates.length > 0 ? Math.max(...yCandidates) : 1;
  const padY = yTicks ? 0 : (rawMaxY - rawMinY || 1) * 0.08;
  const minY = rawMinY - padY;
  const maxY = rawMaxY + padY;
  const spanY = maxY - minY || 1;

  const toX = (x: number) => PLOT_LEFT + ((x - minX) / spanX) * PLOT_W;
  const toY = (y: number) => PLOT_BOTTOM - ((y - minY) / spanY) * PLOT_H;

  const resolvedYTicks = yTicks ?? computeAutoTicks(rawMinY, rawMaxY, 4);
  const resolvedXTicks = xTicks ?? computeAutoTicks(minX, maxX, 4);

  const coords = series.map((pt) => ({ x: toX(pt.x), y: toY(pt.y) }));
  const linePath =
    coords.length > 0 ? `M${coords.map((c) => `${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" L")}` : "";
  const firstCoord = coords[0];
  const lastCoord = coords[coords.length - 1];
  const areaPath =
    firstCoord && lastCoord
      ? `${linePath} L${lastCoord.x.toFixed(1)} ${PLOT_BOTTOM} L${firstCoord.x.toFixed(1)} ${PLOT_BOTTOM}Z`
      : "";

  const lastPoint = series[series.length - 1];
  const showForecast = forecast && lastPoint && lastCoord && xMax !== undefined && lastPoint.x < xMax;
  const forecastPath =
    showForecast && lastCoord
      ? `M${lastCoord.x.toFixed(1)} ${lastCoord.y.toFixed(1)} L${PLOT_RIGHT} ${Math.max(PLOT_TOP, lastCoord.y - 8).toFixed(1)}`
      : "";

  const baselineY = baseline !== undefined ? toY(baseline) : null;

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      role="img"
      aria-label={ariaLabel}
      className={clsx("w-full h-full block", className)}
    >
      {/* Horizontal gridlines */}
      <g strokeDasharray="3 5" style={{ stroke: "var(--line-2)" }}>
        {resolvedYTicks.map((tick) => {
          const y = toY(tick);
          return <path key={`gy-${tick}`} d={`M${PLOT_LEFT} ${y.toFixed(1)} H${PLOT_RIGHT}`} />;
        })}
      </g>

      {/* Axis tick labels */}
      <g className="font-mono text-[10.5px]" style={{ fill: "var(--fg-3)" }}>
        {resolvedYTicks.map((tick) => (
          <text key={`ly-${tick}`} x={4} y={toY(tick) + 4}>
            {tick}
          </text>
        ))}
        {resolvedXTicks.map((tick) => {
          const x = toX(tick);
          const anchor = x > PLOT_RIGHT - 20 ? "end" : "start";
          return (
            <text key={`lx-${tick}`} x={x} y={228} textAnchor={anchor}>
              {tick}
            </text>
          );
        })}
      </g>

      {/* Baseline reference */}
      {baselineY !== null ? (
        <path
          d={`M${PLOT_LEFT} ${baselineY.toFixed(1)} H${PLOT_RIGHT}`}
          strokeWidth={1.5}
          strokeDasharray="6 5"
          fill="none"
          style={{ stroke: "var(--fg-3)" }}
        />
      ) : null}

      {/* Area + curve */}
      {areaPath ? <path d={areaPath} style={{ fill: "var(--gold-soft)" }} /> : null}
      {linePath ? <path d={linePath} strokeWidth={2} fill="none" style={{ stroke: "var(--gold)" }} /> : null}

      {/* Forecast tail */}
      {forecastPath ? (
        <path
          d={forecastPath}
          strokeWidth={1.5}
          strokeDasharray="2 5"
          fill="none"
          style={{ stroke: "var(--gold)" }}
        />
      ) : null}

      {/* Current point marker & label */}
      {lastCoord ? (
        <>
          <circle cx={lastCoord.x} cy={lastCoord.y} r={4} style={{ fill: "var(--gold)" }} />
          {nowLabel ? (
            <text
              x={lastCoord.x > PLOT_RIGHT - 110 ? lastCoord.x - 10 : lastCoord.x + 10}
              y={Math.max(PLOT_TOP + 4, lastCoord.y - 8)}
              textAnchor={lastCoord.x > PLOT_RIGHT - 110 ? "end" : "start"}
              className="text-[12px] font-medium"
              style={{ fill: "var(--fg)" }}
            >
              {nowLabel}
            </text>
          ) : null}
        </>
      ) : (
        <text
          x={(PLOT_LEFT + PLOT_RIGHT) / 2}
          y={(PLOT_TOP + PLOT_BOTTOM) / 2}
          textAnchor="middle"
          className="text-[12.5px]"
          style={{ fill: "var(--fg-3)" }}
        >
          No metrics recorded yet
        </text>
      )}
    </svg>
  );
}
