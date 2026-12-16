export type SparklineTone = "gold" | "good" | "warn" | "bad";

export interface SparklineProps {
  points: ReadonlyArray<number>;
  width?: number;
  height?: number;
  tone?: SparklineTone;
  className?: string;
}

const STROKE_VAR: Record<SparklineTone, string> = {
  gold: "var(--gold)",
  good: "var(--good)",
  warn: "var(--warn)",
  bad: "var(--bad)",
};

const AREA_VAR: Record<SparklineTone, string> = {
  gold: "var(--gold-soft)",
  good: "var(--good-soft)",
  warn: "var(--warn-soft)",
  bad: "var(--bad-soft)",
};

function buildPaths(points: ReadonlyArray<number>): { line: string; area: string } {
  if (points.length === 0) {
    return { line: "M0 24 L120 24", area: "M0 24 L120 24 L120 28 L0 28Z" };
  }
  if (points.length === 1) {
    return { line: "M0 15 L120 15", area: "M0 15 L120 15 L120 28 L0 28Z" };
  }

  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min;

  const coords = points.map((v, idx) => {
    const x = (idx * 120) / (points.length - 1);
    const norm = span > 0 ? (v - min) / span : 0.5;
    const y = 26 - norm * 22;
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  });

  const line = `M${coords.join(" L")}`;
  return { line, area: `${line} L120 28 L0 28Z` };
}

/** Compact SVG sparkline with soft area fill and hairline stroke. */
export function Sparkline({ points, width = 70, height = 22, tone = "gold", className }: SparklineProps) {
  const { line, area } = buildPaths(points);
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 120 28"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={className}
      style={{ flex: "none" }}
    >
      <path d={area} style={{ fill: AREA_VAR[tone] }} />
      <path
        d={line}
        fill="none"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
        style={{ stroke: STROKE_VAR[tone] }}
      />
    </svg>
  );
}
