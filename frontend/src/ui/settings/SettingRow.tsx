import { clsx } from "clsx";
import type { ReactNode } from "react";
import { Button, type ButtonVariant } from "../Button";
import { Segmented, type SegmentedOption } from "../controls/Segmented";
import { Slider } from "../controls/Slider";
import { Stepper } from "../controls/Stepper";
import { Switch } from "../controls/Switch";
import { PathField } from "../fields/PathField";
import { Select, type SelectOption } from "../fields/Select";
import { Tag } from "../Tag";

interface BaseSettingRow {
  id: string;
  label: string;
  help?: string;
  restart?: boolean;
  disabled?: boolean;
}

export type SettingRowConfig =
  | (BaseSettingRow & {
      type: "toggle";
      value: boolean;
      onChange: (value: boolean) => void;
    })
  | (BaseSettingRow & {
      type: "select";
      value: string;
      options: ReadonlyArray<SelectOption>;
      onChange: (value: string) => void;
    })
  | (BaseSettingRow & {
      type: "seg";
      value: string;
      options: ReadonlyArray<SegmentedOption<string> | string>;
      onChange: (value: string) => void;
    })
  | (BaseSettingRow & {
      type: "slider";
      value: number;
      min: number;
      max: number;
      step?: number;
      unit?: string;
      onChange: (value: number) => void;
    })
  | (BaseSettingRow & {
      type: "step";
      value: number;
      min: number;
      max: number;
      step?: number;
      unit?: string;
      onChange: (value: number) => void;
    })
  | (BaseSettingRow & {
      type: "path";
      value: string;
      onChange?: (value: string) => void;
      onBrowse?: () => void;
      browseLabel?: string;
      readOnly?: boolean;
    })
  | (BaseSettingRow & {
      type: "info";
      value: ReactNode;
      tone?: "neutral" | "good" | "warn" | "bad";
    })
  | (BaseSettingRow & {
      type: "action";
      buttonLabel: string;
      onAction: () => void;
      variant?: Exclude<ButtonVariant, "primary">;
      loading?: boolean;
    });

export interface SettingRowProps {
  row: SettingRowConfig;
  bordered?: boolean;
  className?: string;
}

const INFO_TONE_CLASS = {
  neutral: "text-fg-2",
  good: "text-good",
  warn: "text-warn",
  bad: "text-bad",
} as const;

function renderControl(row: SettingRowConfig): ReactNode {
  switch (row.type) {
    case "toggle":
      return (
        <Switch checked={row.value} onChange={row.onChange} aria-label={row.label} disabled={row.disabled} />
      );
    case "select":
      return (
        <Select
          value={row.value}
          options={row.options}
          onChange={(e) => row.onChange(e.target.value)}
          aria-label={row.label}
          disabled={row.disabled}
        />
      );
    case "seg": {
      const normalized: ReadonlyArray<SegmentedOption<string>> = row.options.map((o) =>
        typeof o === "string" ? { value: o, label: o } : o,
      );
      return (
        <Segmented options={normalized} value={row.value} onChange={row.onChange} aria-label={row.label} />
      );
    }
    case "slider":
      return (
        <Slider
          value={row.value}
          min={row.min}
          max={row.max}
          step={row.step}
          unit={row.unit}
          onChange={row.onChange}
          aria-label={row.label}
          disabled={row.disabled}
        />
      );
    case "step":
      return (
        <Stepper
          value={row.value}
          min={row.min}
          max={row.max}
          step={row.step}
          unit={row.unit}
          onChange={row.onChange}
          aria-label={row.label}
          disabled={row.disabled}
        />
      );
    case "path":
      return (
        <PathField
          value={row.value}
          onChange={row.onChange}
          onBrowse={row.onBrowse}
          browseLabel={row.browseLabel}
          readOnly={row.readOnly}
          aria-label={row.label}
          disabled={row.disabled}
        />
      );
    case "info":
      return (
        <span className={clsx("text-[12.5px] whitespace-nowrap", INFO_TONE_CLASS[row.tone ?? "neutral"])}>
          {row.value}
        </span>
      );
    case "action":
      return (
        <Button
          variant={row.variant ?? "secondary"}
          size="sm"
          onClick={row.onAction}
          disabled={row.disabled}
          loading={row.loading}
        >
          {row.buttonLabel}
        </Button>
      );
  }
}

/** Single data-driven settings row rendering any of the eight setting control types. */
export function SettingRow({ row, bordered = false, className }: SettingRowProps) {
  return (
    <div
      className={clsx(
        "flex items-center justify-between gap-4 min-h-[56px] px-4 py-2.5 box-border",
        bordered && "border-t border-line",
        className,
      )}
    >
      <div className="min-w-0">
        <div className="inline-flex items-center gap-2 text-[13.5px] text-fg">
          <span>{row.label}</span>
          {row.restart ? <Tag tone="warn">Restart</Tag> : null}
        </div>
        {row.help ? <p className="m-0 mt-0.5 text-[12px] leading-[17px] text-fg-3">{row.help}</p> : null}
      </div>
      <div className="flex-none">{renderControl(row)}</div>
    </div>
  );
}
