import { Handle, type Node, type NodeProps, Position } from "@xyflow/react";
import { clsx } from "clsx";

export type ModelNodeCategory = "io" | "layer" | "block" | "merge" | "resize";

export interface ModelNodeData extends Record<string, unknown> {
  category: ModelNodeCategory;
  title: string;
  detail?: string;
  outputShape?: string;
  error?: boolean;
  hasInput?: boolean;
  hasOutput?: boolean;
  skipSource?: boolean;
  skipTarget?: boolean;
}

export type ModelCanvasNode = Node<ModelNodeData, "model">;

const CATEGORY_TEXT: Record<ModelNodeCategory, string> = {
  io: "text-fg-3",
  layer: "text-fg-2",
  block: "text-gold",
  merge: "text-fg-2",
  resize: "text-fg-2",
};

/** React Flow custom node for Forge Model designer matching Designer.dc.html (category tag, detail, sunk shape footer, skip handles). */
export function ModelNode({ data, selected }: NodeProps<ModelCanvasNode>) {
  const borderClass = data.error
    ? "border-bad shadow-[0_0_0_3px_var(--bad-soft),var(--shadow-float)]"
    : selected
      ? "border-gold shadow-[0_0_0_3px_var(--gold-soft),var(--shadow-float)]"
      : "border-line-2 shadow-[var(--shadow-float)]";

  return (
    <div
      className={clsx(
        "relative w-[240px] flex flex-col rounded-[var(--radius-tile)] bg-panel text-fg border box-border overflow-visible transition-shadow duration-[var(--dur-fast)] ease-[var(--ease-out)]",
        borderClass,
      )}
    >
      {data.hasInput !== false ? (
        <Handle
          type="target"
          position={Position.Left}
          style={data.skipTarget ? { top: "36%" } : undefined}
          className="!w-2.5 !h-2.5 !bg-sunk !border-2 !border-fg-3"
        />
      ) : null}

      <div className="flex items-center gap-2 px-3 pt-2 pb-1.5">
        <span
          className={clsx(
            "flex-none px-1.5 py-[1px] rounded-[5px] border border-line-2 font-mono text-[10.5px] leading-[14px]",
            CATEGORY_TEXT[data.category],
          )}
        >
          {data.category}
        </span>
        <span className="flex-1 text-[12.5px] font-semibold text-fg truncate">{data.title}</span>
      </div>

      {data.detail ? (
        <span className="px-3 pb-[7px] text-[11.5px] text-fg-2 truncate">{data.detail}</span>
      ) : null}

      <div className="mt-auto flex items-center justify-between px-3 py-1.5 border-t border-line bg-sunk rounded-b-[12px] font-mono text-[11px]">
        <span className="text-fg-3">out</span>
        <span className={clsx(data.error ? "text-bad" : "text-fg")}>{data.outputShape ?? "–"}</span>
      </div>

      {data.hasOutput !== false ? (
        <Handle
          type="source"
          position={Position.Right}
          style={data.skipSource ? { top: "36%" } : undefined}
          className="!w-2.5 !h-2.5 !bg-sunk !border-2 !border-fg-3"
        />
      ) : null}

      {data.skipSource ? (
        <Handle
          id="skip-out"
          type="source"
          position={Position.Right}
          style={{ top: "74%" }}
          className="!w-2.5 !h-2.5 !bg-sunk !border-2 !border-gold"
        />
      ) : null}

      {data.skipTarget ? (
        <Handle
          id="skip-in"
          type="target"
          position={Position.Left}
          style={{ top: "74%" }}
          className="!w-2.5 !h-2.5 !bg-sunk !border-2 !border-gold"
        />
      ) : null}
    </div>
  );
}
