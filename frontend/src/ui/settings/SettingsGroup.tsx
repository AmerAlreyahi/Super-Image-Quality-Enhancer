import type { ReactNode } from "react";
import { SettingRow, type SettingRowConfig } from "./SettingRow";

export interface SettingsGroupProps {
  title: string;
  rows?: ReadonlyArray<SettingRowConfig>;
  children?: ReactNode;
  className?: string;
}

/** Section group for Settings with an uppercase mono eyebrow and bordered panel of SettingRows. */
export function SettingsGroup({ title, rows, children, className }: SettingsGroupProps) {
  return (
    <section className={className}>
      <h3 className="m-0 mb-2 ml-1 font-mono text-[10.5px] leading-[14px] font-medium tracking-[0.12em] uppercase text-fg-3">
        {title}
      </h3>
      <div className="bg-panel border border-line rounded-[var(--radius-card)] overflow-hidden">
        {rows?.map((row, idx) => (
          <SettingRow key={row.id} row={row} bordered={idx > 0} />
        ))}
        {children}
      </div>
    </section>
  );
}
