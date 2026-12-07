import { clsx } from "clsx";
import {
  AlertTriangle,
  ArrowRight,
  Copy,
  Download,
  FolderInput,
  ListChecks,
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
type HubTab = "mine" | "recipes";

const FILTERS: { id: FlowFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "ai", label: "Uses AI" },
  { id: "watching", label: "Watching folder" },
];

const TYPE_LABELS: Record<string, string> = {
  input: "Images",
  condition: "If",
  adjust: "Adjust",
  resize: "Resize",
  crop: "Crop",
  rotate: "Rotate",
  trim: "Trim",
  canvas: "Canvas",
  watermark: "Watermark",
  upscale: "Upscale",
  denoise: "Denoise",
  deblur: "Deblur",
  colorize: "Colorize",
  remove_background: "Cutout",
  restore_faces: "Faces",
  export: "Export",
};

const AI_NODE_TYPES = new Set([
  "upscale",
  "denoise",
  "deblur",
  "colorize",
  "remove_background",
  "restore_faces",
]);

function stepLabel(node: { label?: string | null; type: string }): string {
  return node.label?.trim() || TYPE_LABELS[node.type] || node.type;
}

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

function StepChain({ nodes }: { nodes: { id: string; label?: string | null; type: string }[] }) {
  const shown = nodes.slice(0, 5);
  const extra = nodes.length - shown.length;
  return (
    <div className="flex flex-wrap items-center gap-1">
      {shown.map((n, i) => {
        const isAi = AI_NODE_TYPES.has(n.type);
        return (
          <span key={n.id} className="inline-flex items-center gap-1">
            {i > 0 && <ArrowRight className="size-3 shrink-0 text-muted" aria-hidden="true" />}
            <span
              className={clsx(
                "rounded-md border px-2 py-0.5 font-mono text-[10.5px]",
                isAi
                  ? "border-gold/40 bg-gold-soft text-gold"
                  : n.type === "input" || n.type === "export"
                    ? "border-line bg-bg text-fg-2"
                    : "border-cyan/35 bg-cyan-soft/60 text-fg",
              )}
            >
              {stepLabel(n)}
            </span>
          </span>
        );
      })}
      {extra > 0 && <span className="ml-1 font-mono text-[10.5px] text-muted">+{extra} more</span>}
    </div>
  );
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
  const [tab, setTab] = useState<HubTab>("mine");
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
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-l-4 border-line/80 border-l-cyan bg-panel/92 px-4 py-3 shadow-widget backdrop-blur-md">
        <div className="min-w-0">
          <div className="eyebrow flex items-center gap-1.5 text-cyan">
            <Workflow className="size-3.5" aria-hidden="true" />
            Automation Pipelines
          </div>
          <h2 className="font-display text-[19px] font-medium text-fg">Flows</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Flows sections"
            className="flex rounded-xl border border-line-2 p-0.5"
          >
            {(
              [
                ["mine", `My flows (${flows.length})`],
                ["recipes", `Pre-made recipes (${recipes.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={clsx(
                  "rounded-lg px-3 py-1 text-[12px] font-medium transition",
                  tab === id ? "bg-cyan-soft text-cyan" : "text-fg-2 hover:text-fg",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="relative">
            <Search
              className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted"
              aria-hidden="true"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tab === "mine" ? "Filter my flows…" : "Filter recipes…"}
              aria-label="Search flows and recipes"
              className="h-8 w-44 rounded-xl border border-line-2 bg-bg pr-3 pl-8 text-[12.5px] text-fg outline-none transition focus:border-cyan"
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
                  filter === f.id ? "bg-panel-2 font-medium text-fg" : "text-fg-2 hover:text-fg",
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

      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {tab === "mine" ? (
          filteredFlows.length === 0 ? (
            <div className="grid place-items-center gap-3 rounded-2xl border border-dashed border-line-2 bg-panel/60 p-10 text-center">
              <p className="text-[13px] text-fg-2">
                {flows.length === 0
                  ? "No flows yet. Pick a pre-made recipe or create a blank pipeline."
                  : "No saved flows match your search or filter."}
              </p>
              <Button variant="primary" size="sm" onClick={() => setTab("recipes")}>
                Browse 10 pre-made recipes
              </Button>
            </div>
          ) : (
            <div className="grid gap-2.5 pb-2">
              {filteredFlows.map((flow) => {
                const nodes = flow.document.nodes ?? [];
                return (
                  // biome-ignore lint/a11y/noStaticElementInteractions: pipeline row provides desktop right-click context menu
                  <div
                    key={flow.id}
                    onContextMenu={(e) =>
                      openContextMenu(e, [
                        {
                          id: "open",
                          label: "Open canvas",
                          icon: <Workflow />,
                          onSelect: () => onOpen(flow.id),
                        },
                        {
                          id: "runs",
                          label: "View run history",
                          icon: <ListChecks />,
                          onSelect: () => onOpen(flow.id, "runs"),
                        },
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
                      "flex flex-wrap items-center gap-4 rounded-2xl border bg-panel/92 px-4 py-3.5 shadow-widget backdrop-blur-sm transition",
                      flow.ai ? "border-line/80 hover:border-gold/70" : "border-line/80 hover:border-cyan/70",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onOpen(flow.id)}
                      className="flex min-w-[220px] flex-1 items-center gap-3 text-left"
                    >
                      <span
                        className={clsx(
                          "grid size-10 shrink-0 place-items-center rounded-xl",
                          flow.ai ? "bg-gold-soft text-gold" : "bg-cyan-soft text-cyan",
                        )}
                      >
                        <Workflow className="size-5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-display text-[15px] font-medium text-fg">
                            {flow.name}
                          </span>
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
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-muted">
                          <span>{flow.description || `${nodes.length} blocks`}</span>
                          {flow.last_run ? (
                            <>
                              <span>·</span>
                              <JobStateChip state={flow.last_run.state} />
                              <span>{relativeTime(flow.last_run.created_at)}</span>
                            </>
                          ) : (
                            <span>· Updated {relativeTime(flow.updated_at)}</span>
                          )}
                        </span>
                      </span>
                    </button>

                    <div className="min-w-0 flex-1 max-md:basis-full">
                      <StepChain nodes={nodes} />
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<ListChecks />}
                        onClick={() => onOpen(flow.id, "runs")}
                      >
                        Runs
                      </Button>
                      <Button size="sm" variant="primary" onClick={() => onOpen(flow.id)}>
                        Open canvas
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <div className="grid grid-cols-1 gap-3 pb-2 md:grid-cols-2">
            {filteredRecipes.map((r) => (
              <div
                key={r.id}
                className={clsx(
                  "flex flex-col gap-3 rounded-2xl border bg-panel/88 p-4 shadow-widget transition",
                  r.ai ? "border-gold/40 hover:border-gold" : "border-line/80 hover:border-cyan/70",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate font-display text-[14.5px] font-medium text-fg">{r.name}</h3>
                      {r.ai ? (
                        <Chip tone="gold" icon={<Sparkles />}>
                          AI
                        </Chip>
                      ) : (
                        <Chip>Edit</Chip>
                      )}
                    </div>
                    <p className="mt-1 text-[12px] text-fg-2">{r.summary}</p>
                  </div>
                  <Button
                    size="sm"
                    variant={r.ai ? "ai" : "primary"}
                    icon={<Plus />}
                    loading={createFromRecipe.isPending}
                    onClick={() => startFromRecipe(r)}
                  >
                    Use recipe
                  </Button>
                </div>
                <StepChain nodes={r.document.nodes ?? []} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
