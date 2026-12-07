import { Handle, type NodeProps, Position } from "@xyflow/react";
import { clsx } from "clsx";
import { AlertTriangle } from "lucide-react";
import { memo } from "react";
import { type BlockNode, NODE_WIDTH, shapeLabel } from "./graph";

const HANDLE =
  "!size-3.5 !rounded-full !border-2 !border-line-2 !bg-bg transition hover:!scale-110 hover:!border-cyan hover:!bg-cyan-soft";

/** A layer or block of the model on the Forge canvas; red marks problems. */
export const Block = memo(function Block({ data, selected }: NodeProps<BlockNode>) {
  const { block, spec, problems, shape, summary } = data;
  const io = spec?.category === "io";
  const merge = spec?.category === "merge";
  const broken = problems.length > 0 || !spec;
  const badge = shapeLabel(shape);
  return (
    <div
      className={clsx(
        "rounded-xl border bg-panel text-left shadow-widget transition-[border-color,box-shadow] duration-150",
        broken ? "border-err" : "border-line-2 hover:border-cyan/60",
        selected && !broken && "border-cyan ring-2 ring-cyan/35",
        selected && broken && "ring-2 ring-err/40",
      )}
      style={{ width: NODE_WIDTH }}
      data-testid={`forge-block-${block.id}`}
    >
      {(spec?.inputs ?? 1) > 0 && (
        <Handle
          type="target"
          position={Position.Left}
          id="in"
          className={clsx(HANDLE, merge && "!h-7 !rounded-md")}
          style={{ top: 22 }}
        />
      )}
      <div className="flex items-center gap-2 border-b border-line/50 px-3 pt-2.5 pb-1.5">
        <span
          aria-hidden="true"
          className={clsx("size-2 shrink-0", io ? "rounded-full bg-fg-2" : "rounded-[3px] bg-cyan")}
        />
        <b className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-fg">
          {block.label || spec?.label || block.type}
        </b>
        {badge && (
          <span className="shrink-0 rounded-md border border-line bg-panel-2 px-1.5 py-0.5 font-mono text-[10px] text-fg-2">
            {badge}
          </span>
        )}
      </div>
      <p className="truncate px-3 py-2 text-[11.5px] text-muted">{summary}</p>
      {(spec?.has_output ?? true) && (
        <Handle type="source" position={Position.Right} id="out" className={HANDLE} style={{ top: 22 }} />
      )}
      {broken && (
        <div className="flex items-start gap-1.5 rounded-b-xl border-t border-err/40 bg-err-soft px-3 py-1.5 text-[10.5px] text-err">
          <AlertTriangle className="mt-px size-3 shrink-0" aria-hidden="true" />
          <span className="line-clamp-3">
            {spec ? problems[0] : "This block type doesn't exist in this version."}
          </span>
        </div>
      )}
    </div>
  );
});
