import { Handle, type Node, type NodeProps, Position } from "@xyflow/react";
import { clsx } from "clsx";
import { Icon, type IconName } from "../../icons";
import type { StatusKey } from "../../status";

export interface FlowNodePort {
  id: string;
  label?: string;
}

export interface FlowNodeData extends Record<string, unknown> {
  kind: string;
  title: string;
  icon?: IconName;
  ai?: boolean;
  status?: StatusKey;
  rows?: ReadonlyArray<{ label: string; value: string }>;
  hasInput?: boolean;
  outputs?: ReadonlyArray<FlowNodePort>;
}

export type FlowCanvasNode = Node<FlowNodeData, "flow">;

const STATUS_DOT: Record<StatusKey, string> = {
  running: "bg-gold",
  waiting: "bg-fg-3",
  finished: "bg-good",
  paused: "bg-warn",
  failed: "bg-bad",
  ready: "bg-good",
};

/** React Flow custom node for Flows matching Flows.dc.html (header icon, gold AI mode, key/value rows, named ports). */
export function FlowNode({ data, selected }: NodeProps<FlowCanvasNode>) {
  const outputs = data.outputs ?? [{ id: "out" }];
  const hasMultipleOutputs = outputs.length > 1;

  return (
    <div
      className={clsx(
        "relative w-[230px] rounded-[var(--radius-tile)] bg-panel text-fg border box-border transition-shadow duration-[var(--dur-fast)] ease-[var(--ease-out)]",
        selected
          ? "border-gold shadow-[0_0_0_3px_var(--gold-soft),var(--shadow-float)]"
          : "border-line-2 shadow-[var(--shadow-float)]",
      )}
    >
      {data.hasInput !== false ? (
        <Handle
          type="target"
          position={Position.Left}
          className="!w-2.5 !h-2.5 !bg-sunk !border-2 !border-fg-3"
        />
      ) : null}

      <div
        className={clsx(
          "flex items-center gap-2.5 px-3 py-2 border-b border-line",
          data.ai && "bg-gold-soft rounded-t-[12px]",
        )}
      >
        <span
          className={clsx(
            "flex-none grid place-items-center w-6 h-6 rounded-[7px]",
            data.ai
              ? "bg-gold text-on-primary"
              : "bg-raised text-fg-2 shadow-[inset_0_0_0_1px_var(--line-2)]",
          )}
        >
          <Icon name={data.icon ?? (data.ai ? "sparkles" : "flows")} size={13} strokeWidth={1.9} />
        </span>

        <span className="flex-1 min-w-0 flex flex-col">
          <span className={clsx("eyebrow truncate", data.ai && "text-gold")}>{data.kind}</span>
          <span className="text-[12.5px] font-semibold text-fg truncate">{data.title}</span>
        </span>

        {data.status ? (
          <span
            role="img"
            aria-label={data.status}
            title={data.status}
            className={clsx("w-[7px] h-[7px] rounded-full flex-none", STATUS_DOT[data.status])}
          />
        ) : null}
      </div>

      {data.rows && data.rows.length > 0 ? (
        <div className="flex flex-col gap-0.5 px-3 pt-2 pb-2.5">
          {data.rows.map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-2 text-[11.5px]">
              <span className="text-fg-3 truncate">{row.label}</span>
              <span className="text-fg-2 truncate text-right">{row.value}</span>
            </div>
          ))}
        </div>
      ) : null}

      {outputs.map((out, idx) => {
        const topPct = hasMultipleOutputs
          ? `${Math.round(((idx + 1) / (outputs.length + 1)) * 100)}%`
          : "50%";
        return (
          <div key={out.id}>
            <Handle
              id={out.id}
              type="source"
              position={Position.Right}
              style={{ top: topPct }}
              className="!w-2.5 !h-2.5 !bg-sunk !border-2 !border-fg-3"
            />
            {out.label ? (
              <span
                style={{ top: topPct }}
                className="absolute -right-[26px] -translate-y-1/2 px-1 rounded-[var(--radius-tag)] bg-panel border border-line-2 font-mono text-[10px] leading-[14px] text-fg-2 pointer-events-none"
              >
                {out.label}
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
