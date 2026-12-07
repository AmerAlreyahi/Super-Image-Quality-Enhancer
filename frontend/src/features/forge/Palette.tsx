import { Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import type { ForgeBlockType } from "@/lib/api/client";
import { DRAG_TYPE } from "./graph";

const ORDER: ForgeBlockType["category"][] = ["layers", "blocks", "merge", "resize", "io"];

/** Layers and blocks: click to add after the selected block, or drag onto the canvas. */
export function Palette({ catalog, onAdd }: { catalog: ForgeBlockType[]; onAdd: (type: string) => void }) {
  const [query, setQuery] = useState("");
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const match = (b: ForgeBlockType) =>
      b.type !== "input" && (!q || b.label.toLowerCase().includes(q) || b.summary.toLowerCase().includes(q));
    return ORDER.map((category) => ({
      category,
      label: catalog.find((b) => b.category === category)?.category_label ?? category,
      blocks: catalog.filter((b) => b.category === category && match(b)),
    })).filter((g) => g.blocks.length > 0);
  }, [catalog, query]);

  return (
    <nav aria-label="Blocks" className="grid w-full min-w-0 content-start gap-3">
      <label className="relative block min-w-0">
        <Search
          className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted"
          aria-hidden="true"
        />
        <input
          className="h-8 w-full min-w-0 rounded-xl border border-line-2 bg-panel-2/75 pr-2.5 pl-8 text-[12px] text-fg outline-none focus:border-cyan"
          placeholder="Find a block"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Find a block"
        />
      </label>
      {groups.map((group) => (
        <section key={group.category} className="grid min-w-0 gap-1">
          <h3 className="eyebrow">{group.label}</h3>
          {group.blocks.map((block) => (
            <button
              key={block.type}
              type="button"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(DRAG_TYPE, block.type);
                e.dataTransfer.effectAllowed = "copy";
              }}
              onClick={() => onAdd(block.type)}
              title={block.summary}
              className="group flex w-full min-w-0 items-center gap-2 rounded-xl border border-transparent px-2.5 py-1.5 text-left text-[12px] text-fg-2 transition hover:border-line-2 hover:bg-panel-2/80 hover:text-fg"
              aria-label={`Add ${block.label}`}
            >
              <span
                aria-hidden="true"
                className={
                  block.category === "io"
                    ? "size-2 shrink-0 rounded-full bg-fg-2"
                    : "size-2 shrink-0 rounded-[2px] bg-cyan"
                }
              />
              <span className="min-w-0 flex-1 truncate">{block.label}</span>
              <Plus
                className="size-3.5 shrink-0 opacity-0 transition group-hover:opacity-100"
                aria-hidden="true"
              />
            </button>
          ))}
        </section>
      ))}
    </nav>
  );
}
