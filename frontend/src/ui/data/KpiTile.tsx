import { clsx } from "clsx";
import { Sparkline, type SparklineTone } from "./Sparkline";

export interface KpiTileProps {
  label: string;
  value: string | number;
  unit?: string;
  note?: string;
  points?: ReadonlyArray<number>;
  tone?: SparklineTone;
  className?: string;
}

/** Dashboard KPI card with serif tabular figure, optional sparkline, and footnote. */
export function KpiTile({ label, value, unit, note, points, tone = "gold", className }: KpiTileProps) {
  return (
    <div
      className={clsx(
        "bg-panel border border-line rounded-[var(--radius-card)] px-3.5 py-3 flex flex-col gap-0.5 min-w-0",
        className,
      )}
    >
      <span className="text-[12px] text-fg-2 truncate">{label}</span>
      <div className="flex items-baseline justify-between gap-2">
        <span className="flex items-baseline gap-1.5 min-w-0">
          <span className="font-serif text-[28px] leading-[30px] text-fg tabular-nums truncate">{value}</span>
          {unit ? <span className="text-[11.5px] text-fg-3 whitespace-nowrap">{unit}</span> : null}
        </span>
        {points ? <Sparkline points={points.length > 0 ? points : [0.08, 0.08]} tone={tone} /> : null}
      </div>
      {note ? <span className="text-[11.5px] text-fg-3 truncate">{note}</span> : null}
    </div>
  );
}
