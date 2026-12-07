import { clsx } from "clsx";
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Copy,
  Database,
  Plus,
  Search,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { openContextMenu } from "@/components/ui/ContextMenu";
import { toast } from "@/components/ui/Toast";
import type { ForgeProject, ForgeTemplate } from "@/lib/api/client";
import { relativeTime } from "@/lib/format";
import { useCreateProject, useDeleteProject, useDuplicateProject } from "./api";
import { compact } from "./graph";

type ForgeTab = "design" | "data" | "train";

export function ForgeHub({
  projects,
  templates,
  onOpen,
  onNew,
}: {
  projects: ForgeProject[];
  templates: ForgeTemplate[];
  onOpen: (id: string, tab?: ForgeTab) => void;
  onNew: () => void;
}) {
  const [query, setQuery] = useState("");
  const createFromTemplate = useCreateProject();
  const duplicate = useDuplicateProject();
  const remove = useDeleteProject();

  const q = query.trim().toLowerCase();
  const filteredProjects = useMemo(
    () => projects.filter((p) => !q || p.name.toLowerCase().includes(q)),
    [projects, q],
  );
  const filteredTemplates = useMemo(
    () =>
      templates.filter((t) => !q || t.name.toLowerCase().includes(q) || t.summary.toLowerCase().includes(q)),
    [templates, q],
  );

  const startFromTemplate = (t: ForgeTemplate) => {
    createFromTemplate.mutate(
      { name: t.name, template: t.id },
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
          <h2 className="font-display text-[19px] font-medium text-fg">Forge</h2>
          <p className="text-[12.5px] text-fg-2">
            Pick a model to edit its architecture, datasets, or training, or spin up a ready architecture
            template.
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
              placeholder="Search models & templates…"
              aria-label="Search models and templates"
              className="h-8 w-56 rounded-xl border border-line-2 bg-bg pr-3 pl-8 text-[12.5px] text-fg outline-none transition focus:border-cyan"
            />
          </label>
          <Button variant="primary" size="sm" icon={<Plus />} onClick={onNew}>
            New model
          </Button>
        </div>
      </header>

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto pr-1">
        <section aria-labelledby="your-models-heading" className="grid gap-2.5">
          <h3 id="your-models-heading" className="eyebrow px-0.5">
            Your models ({filteredProjects.length})
          </h3>
          {filteredProjects.length === 0 ? (
            <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-line-2 bg-panel/60 p-8 text-center">
              <p className="text-[13px] text-fg-2">
                {projects.length === 0
                  ? "No models yet. Choose an architecture template below or start blank."
                  : "No saved models match your search."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredProjects.map((project) => {
                const { stats, problems } = project.analysis;
                const broken = problems.length > 0;
                return (
                  // biome-ignore lint/a11y/noStaticElementInteractions: card wrapper provides desktop right-click context actions
                  <div
                    key={project.id}
                    onContextMenu={(e) =>
                      openContextMenu(e, [
                        {
                          id: "open",
                          label: "Open designer",
                          icon: <Boxes />,
                          onSelect: () => onOpen(project.id),
                        },
                        {
                          id: "data",
                          label: "Open datasets",
                          icon: <Database />,
                          onSelect: () => onOpen(project.id, "data"),
                        },
                        {
                          id: "train",
                          label: "Open training",
                          icon: <TrendingUp />,
                          onSelect: () => onOpen(project.id, "train"),
                        },
                        {
                          id: "dup",
                          label: "Duplicate",
                          icon: <Copy />,
                          onSelect: () =>
                            duplicate.mutate(project.id, {
                              onSuccess: (copy) => {
                                toast(`Duplicated "${copy.name}"`, "ok");
                                onOpen(copy.id);
                              },
                            }),
                        },
                        { type: "separator" },
                        {
                          id: "del",
                          label: "Delete model",
                          icon: <Trash2 />,
                          danger: true,
                          onSelect: () =>
                            remove.mutate(project.id, {
                              onSuccess: () => toast(`Deleted "${project.name}"`, "info"),
                            }),
                        },
                      ])
                    }
                    className={clsx(
                      "group flex flex-col gap-2.5 rounded-2xl border bg-panel/92 p-4 shadow-widget backdrop-blur-sm transition hover:-translate-y-0.5 hover:shadow-float",
                      broken ? "border-warn/45 hover:border-warn" : "border-line/80 hover:border-cyan/60",
                    )}
                  >
                    <button type="button" onClick={() => onOpen(project.id)} className="grid gap-2 text-left">
                      <div className="flex items-start justify-between gap-2">
                        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-cyan-soft text-cyan">
                          <Boxes className="size-[18px]" aria-hidden="true" />
                        </span>
                        {broken ? (
                          <Chip tone="warn" icon={<AlertTriangle />}>
                            {problems.length} {problems.length === 1 ? "issue" : "issues"}
                          </Chip>
                        ) : (
                          <Chip tone="ok" icon={<CheckCircle2 />}>
                            Ready
                          </Chip>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate font-display text-[14.5px] font-medium text-fg group-hover:text-cyan">
                          {project.name}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-2.5 gap-y-1 font-mono text-[11.5px] text-fg-2">
                          <span>{(stats.scale ?? 1) > 1 ? `×${stats.scale}` : "denoise"}</span>
                          <span>{compact(stats.params)} params</span>
                          <span>{stats.gmacs_per_megapixel.toFixed(1)} GMAC/MP</span>
                        </div>
                      </div>
                    </button>
                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-line/60 pt-2 text-[11px] text-muted">
                      <span>Updated {relativeTime(project.updated_at)}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpen(project.id, "data")}
                          className="rounded-md px-2 py-0.5 text-fg-2 transition hover:bg-panel-2 hover:text-fg"
                        >
                          Data
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpen(project.id, "train")}
                          className="rounded-md px-2 py-0.5 text-fg-2 transition hover:bg-panel-2 hover:text-fg"
                        >
                          Train
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section aria-labelledby="templates-heading" className="grid gap-2.5 pb-2">
          <h3 id="templates-heading" className="eyebrow px-0.5">
            Architecture templates ({filteredTemplates.length})
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {filteredTemplates.map((t) => (
              <button
                key={t.id}
                type="button"
                disabled={createFromTemplate.isPending}
                onClick={() => startFromTemplate(t)}
                className="group flex flex-col gap-2 rounded-2xl border border-dashed border-line-2 bg-panel/70 p-3.5 text-left transition hover:border-solid hover:border-cyan/70 hover:bg-panel hover:shadow-widget disabled:opacity-60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-display text-[13.5px] font-medium text-fg">{t.name}</span>
                  <span className="shrink-0 rounded-md border border-line bg-panel-2 px-1.5 py-0.5 font-mono text-[9.5px] text-fg-2">
                    {(t.scale ?? 1) > 1 ? `×${t.scale}` : "×1"} · {compact(t.params)}
                  </span>
                </div>
                <p className="line-clamp-2 text-[11.5px] text-fg-2">{t.summary}</p>
                <span className="mt-auto inline-flex items-center gap-1 text-[11.5px] font-medium text-cyan opacity-85 group-hover:opacity-100">
                  <Plus className="size-3.5" aria-hidden="true" />
                  Use template
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
