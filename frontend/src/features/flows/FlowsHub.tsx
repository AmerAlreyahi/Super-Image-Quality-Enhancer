import { clsx } from "clsx";
import {
  AlertTriangle,
  Copy,
  Download,
  FolderInput,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Workflow,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { openContextMenu } from "@/components/ui/ContextMenu";
import { JobStateChip } from "@/components/ui/JobStateChip";
import { toast } from "@/components/ui/Toast";
import type { Flow, Recipe } from "@/lib/api/client";
import { relativeTime } from "@/lib/format";
import { flowFile, useCreateFlow, useDeleteFlow, useDuplicateFlow } from "./api";

type FlowFilter = "all" | "ai" | "watching";

const FILTERS: { id: FlowFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "ai", label: "Uses AI" },
  { id: "watching", label: "Watching folder" },
];

async function downloadFlow(flow: Flow) {
  const file = await flowFile(flow.id);
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${flow.name.replace(/[^\w\- ]+/g, "").trim() || "flow"}.flow.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`Exported "${flow.name}"`, "ok");
}

export function FlowsHub({
  flows,
  recipes,
  onOpen,
  onNew,
}: {
  flows: Flow[];
  recipes: Recipe[];
  onOpen: (id: string, tab?: "runs") => void;
  onNew: () => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FlowFilter>("all");
  const createFromRecipe = useCreateFlow();
  const duplicate = useDuplicateFlow();
  const remove = useDeleteFlow();

  const q = query.trim().toLowerCase();
  const filteredFlows = useMemo(
    () =>
      flows.filter((f) => {
        if (filter === "ai" && !f.ai) return false;
        if (filter === "watching" && !f.watch_enabled) return false;
        if (!q) return true;
        return f.name.toLowerCase().includes(q) || f.description.toLowerCase().includes(q);
      }),
    [flows, filter, q],
  );

  const filteredRecipes = useMemo(
    () =>
      recipes.filter((r) => {
        if (filter === "ai" && !r.ai) return false;
        if (!q) return true;
        return r.name.toLowerCase().includes(q) || r.summary.toLowerCase().includes(q);
      }),
    [recipes, filter, q],
  );

  const startFromRecipe = (recipe: Recipe) => {
    createFromRecipe.mutate(
      { name: recipe.name, recipe: recipe.id },
      {
        onSuccess: (created) => {
          toast(`Created "${created.name}"`, "ok");
          onOpen(created.id);
        },
      },
    );
  };

  return (
    <div className="mx-auto flex h-full min-h-0 max-w-[1440px] flex-col gap-3 p-4 max-md:h-auto md:p-5">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line/80 bg-panel/92 px-4 py-3 shadow-widget backdrop-blur-md">
        <div className="min-w-0">
          <h2 className="font-display text-[19px] font-medium text-fg">Flows</h2>
          <p className="text-[12.5px] text-fg-2">
            Open an existing workflow to inspect or edit it, or start in one click from a pre-made recipe.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative">
            <Search
              className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted"
              aria-hidden="true"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search flows & recipes…"
              aria-label="Search flows and recipes"
              className="h-8 w-52 rounded-xl border border-line-2 bg-bg pr-3 pl-8 text-[12.5px] text-fg outline-none transition focus:border-cyan"
            />
          </label>
          <fieldset className="flex rounded-xl border border-line p-0.5">
            <legend className="sr-only">Filter flows</legend>
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={clsx(
                  "rounded-lg px-2.5 py-1 text-[12px] transition",
                  filter === f.id ? "bg-cyan-soft font-medium text-fg" : "text-fg-2 hover:text-fg",
                )}
              >
                {f.label}
              </button>
            ))}
          </fieldset>
          <Button variant="primary" size="sm" icon={<Plus />} onClick={onNew}>
            New flow
          </Button>
        </div>
      </header>

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto pr-1">
        <section aria-labelledby="your-flows-heading" className="grid gap-2.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <h3 id="your-flows-heading" className="eyebrow">
              Your flows ({filteredFlows.length})
            </h3>
          </div>
          {filteredFlows.length === 0 ? (
            <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-line-2 bg-panel/60 p-8 text-center">
              <p className="text-[13px] text-fg-2">
                {flows.length === 0
                  ? "No flows yet. Pick a recipe below or create a blank flow."
                  : "No saved flows match your search or filter."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredFlows.map((flow) => {
                const count = flow.document.nodes?.length ?? 0;
                return (
                  <button
                    key={flow.id}
                    type="button"
                    onClick={() => onOpen(flow.id)}
                    onContextMenu={(e) =>
                      openContextMenu(e, [
                        {
                          id: "open",
                          label: "Open canvas",
                          icon: <Workflow />,
                          onSelect: () => onOpen(flow.id),
                        },
                        { id: "runs", label: "View runs", onSelect: () => onOpen(flow.id, "runs") },
                        {
                          id: "dup",
                          label: "Duplicate",
                          icon: <Copy />,
                          onSelect: () =>
                            duplicate.mutate(flow.id, {
                              onSuccess: (copy) => {
                                toast(`Duplicated "${copy.name}"`, "ok");
                                onOpen(copy.id);
                              },
                            }),
                        },
                        {
                          id: "exp",
                          label: "Export .flow.json",
                          icon: <Download />,
                          onSelect: () => void downloadFlow(flow),
                        },
                        { type: "separator" },
                        {
                          id: "del",
                          label: "Delete flow",
                          icon: <Trash2 />,
                          danger: true,
                          onSelect: () =>
                            remove.mutate(flow.id, {
                              onSuccess: () => toast(`Deleted "${flow.name}"`, "info"),
                            }),
                        },
                      ])
                    }
                    className={clsx(
                      "group flex flex-col gap-2 rounded-2xl border bg-panel/92 p-4 text-left shadow-widget backdrop-blur-sm transition hover:-translate-y-0.5 hover:shadow-float",
                      flow.ai ? "border-gold/40 hover:border-gold" : "border-line/80 hover:border-cyan/60",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={clsx(
                          "grid size-9 shrink-0 place-items-center rounded-xl",
                          flow.ai ? "bg-gold-soft text-gold" : "bg-cyan-soft text-cyan",
                        )}
                      >
                        <Workflow className="size-[18px]" aria-hidden="true" />
                      </span>
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        {flow.ai && (
                          <Chip tone="gold" icon={<Sparkles />}>
                            AI
                          </Chip>
                        )}
                        {flow.watch_enabled && (
                          <Chip tone="ok" icon={<FolderInput />}>
                            Watching
                          </Chip>
                        )}
                        {flow.problems.length > 0 && (
                          <Chip tone="warn" icon={<AlertTriangle />}>
                            {flow.problems.length} {flow.problems.length === 1 ? "issue" : "issues"}
                          </Chip>
                        )}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="truncate font-display text-[14.5px] font-medium text-fg group-hover:text-cyan">
                        {flow.name}
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[12px] text-fg-2">
                        {flow.description || `${count} block${count === 1 ? "" : "s"}`}
                      </p>
                    </div>
                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-line/60 pt-2 text-[11px] text-muted">
                      <span className="font-mono">{count} blocks</span>
                      {flow.last_run ? (
                        <span className="flex items-center gap-1.5">
                          <JobStateChip state={flow.last_run.state} />
                          <span>{relativeTime(flow.last_run.created_at)}</span>
                        </span>
                      ) : (
                        <span>Updated {relativeTime(flow.updated_at)}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section aria-labelledby="recipes-heading" className="grid gap-2.5 pb-2">
          <h3 id="recipes-heading" className="eyebrow px-0.5">
            Pre-made recipes ({filteredRecipes.length})
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {filteredRecipes.map((r) => (
              <button
                key={r.id}
                type="button"
                disabled={createFromRecipe.isPending}
                onClick={() => startFromRecipe(r)}
                className={clsx(
                  "group flex flex-col gap-2 rounded-2xl border border-dashed bg-panel/70 p-3.5 text-left transition hover:border-solid hover:bg-panel hover:shadow-widget disabled:opacity-60",
                  r.ai ? "border-gold/45 hover:border-gold" : "border-line-2 hover:border-cyan/70",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-display text-[13.5px] font-medium text-fg">{r.name}</span>
                  {r.ai ? (
                    <span className="rounded-md border border-gold/40 bg-gold-soft px-1.5 py-0.5 font-mono text-[9.5px] text-gold">
                      AI
                    </span>
                  ) : (
                    <span className="rounded-md border border-line bg-panel-2 px-1.5 py-0.5 font-mono text-[9.5px] text-muted">
                      Edit
                    </span>
                  )}
                </div>
                <p className="line-clamp-2 text-[11.5px] text-fg-2">{r.summary}</p>
                <span className="mt-auto inline-flex items-center gap-1 text-[11.5px] font-medium text-cyan opacity-85 group-hover:opacity-100">
                  <Plus className="size-3.5" aria-hidden="true" />
                  Use recipe
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
