import { clsx } from "clsx";
import { AlertTriangle, CheckCircle2, Code2, Copy, Plus, Search, Trash2, TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { openContextMenu } from "@/components/ui/ContextMenu";
import { ForgeIcon } from "@/components/ui/Logo";
import { toast } from "@/components/ui/Toast";
import type { ForgeProject, ForgeTemplate } from "@/lib/api/client";
import { relativeTime } from "@/lib/format";
import { useCreateProject, useDeleteProject, useDuplicateProject } from "./api";
import { compact } from "./graph";

type ForgeTab = "design" | "code" | "data" | "train";
type HubTab = "mine" | "templates";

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
  const [tab, setTab] = useState<HubTab>("mine");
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
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-l-4 border-line/80 border-l-gold bg-panel/92 px-4 py-3 shadow-widget backdrop-blur-md">
        <div className="min-w-0">
          <div className="eyebrow flex items-center gap-1.5 text-gold">
            <ForgeIcon className="size-3.5" aria-hidden="true" />
            Neural Architecture Studio
          </div>
          <h2 className="font-display text-[19px] font-medium text-fg">Forge</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Forge sections"
            className="flex rounded-xl border border-line-2 p-0.5"
          >
            {(
              [
                ["mine", `My models (${projects.length})`],
                ["templates", `Architecture templates (${templates.length})`],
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
                  tab === id ? "bg-gold-soft text-gold" : "text-fg-2 hover:text-fg",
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
              placeholder={tab === "mine" ? "Filter models…" : "Filter templates…"}
              aria-label="Search models and templates"
              className="h-8 w-48 rounded-xl border border-line-2 bg-bg pr-3 pl-8 text-[12.5px] text-fg outline-none transition focus:border-gold"
            />
          </label>
          <Button variant="ai" size="sm" icon={<Plus />} onClick={onNew}>
            New model
          </Button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {tab === "mine" ? (
          filteredProjects.length === 0 ? (
            <div className="grid place-items-center gap-3 rounded-2xl border border-dashed border-line-2 bg-panel/60 p-10 text-center">
              <p className="text-[13px] text-fg-2">
                {projects.length === 0
                  ? "No custom architectures yet. Start from one of the 10 templates or draw from scratch."
                  : "No saved models match your search."}
              </p>
              <Button variant="ai" size="sm" onClick={() => setTab("templates")}>
                Browse 10 architecture templates
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 pb-2 lg:grid-cols-2">
              {filteredProjects.map((project) => {
                const { stats, problems } = project.analysis;
                const broken = problems.length > 0;
                const layerCount = project.graph.blocks?.length ?? 0;
                return (
                  // biome-ignore lint/a11y/noStaticElementInteractions: card wrapper provides desktop right-click context actions
                  <div
                    key={project.id}
                    onContextMenu={(e) =>
                      openContextMenu(e, [
                        {
                          id: "open",
                          label: "Open architecture canvas",
                          icon: <ForgeIcon className="size-3.5" />,
                          onSelect: () => onOpen(project.id),
                        },
                        {
                          id: "code",
                          label: "Inspect PyTorch code",
                          icon: <Code2 />,
                          onSelect: () => onOpen(project.id, "code"),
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
                      "flex flex-col gap-3 rounded-2xl border bg-panel/92 p-4 shadow-widget backdrop-blur-sm transition",
                      broken ? "border-warn/45 hover:border-warn" : "border-gold/30 hover:border-gold",
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onOpen(project.id)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gold-soft text-gold">
                          <ForgeIcon className="size-5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-display text-[15px] font-medium text-fg">
                            {project.name}
                          </span>
                          <span className="text-[11.5px] text-muted">
                            Updated {relativeTime(project.updated_at)}
                            {project.best_psnr !== null ? ` · Best ${project.best_psnr.toFixed(2)} dB` : ""}
                          </span>
                        </span>
                      </button>
                      {broken ? (
                        <Chip tone="warn" icon={<AlertTriangle />}>
                          {problems.length} {problems.length === 1 ? "issue" : "issues"}
                        </Chip>
                      ) : (
                        <Chip tone="ok" icon={<CheckCircle2 />}>
                          Valid graph
                        </Chip>
                      )}
                    </div>

                    <dl className="grid grid-cols-4 gap-2 rounded-xl border border-line/70 bg-bg/65 p-2.5 text-left">
                      <div>
                        <dt className="eyebrow text-[9.5px]">Scale</dt>
                        <dd className="mt-0.5 font-mono text-[13px] font-semibold text-gold">
                          {(stats.scale ?? 1) > 1 ? `×${stats.scale}` : "×1"}
                        </dd>
                      </div>
                      <div>
                        <dt className="eyebrow text-[9.5px]">Params</dt>
                        <dd className="mt-0.5 font-mono text-[13px] font-semibold text-fg">
                          {compact(stats.params)}
                        </dd>
                      </div>
                      <div>
                        <dt className="eyebrow text-[9.5px]">Compute</dt>
                        <dd className="mt-0.5 font-mono text-[13px] font-semibold text-fg">
                          {stats.gmacs_per_megapixel.toFixed(1)}{" "}
                          <span className="text-[10px] text-muted">GM/MP</span>
                        </dd>
                      </div>
                      <div>
                        <dt className="eyebrow text-[9.5px]">Blocks</dt>
                        <dd className="mt-0.5 font-mono text-[13px] font-semibold text-fg">{layerCount}</dd>
                      </div>
                    </dl>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={<Code2 />}
                          onClick={() => onOpen(project.id, "code")}
                        >
                          PyTorch
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={<TrendingUp />}
                          onClick={() => onOpen(project.id, "train")}
                        >
                          Train
                        </Button>
                      </div>
                      <Button size="sm" variant="ai" onClick={() => onOpen(project.id)}>
                        Open blueprint
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <div className="grid grid-cols-1 gap-3 pb-2 md:grid-cols-2 xl:grid-cols-3">
            {filteredTemplates.map((t) => (
              <div
                key={t.id}
                className="flex flex-col gap-3 rounded-2xl border border-gold/35 bg-panel/88 p-4 shadow-widget transition hover:border-gold"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-display text-[14.5px] font-medium text-fg">{t.name}</h3>
                    <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-gold">
                      <span>{(t.scale ?? 1) > 1 ? `×${t.scale} upscaler` : "×1 restoration"}</span>
                      <span className="text-muted">·</span>
                      <span className="text-fg-2">{compact(t.params)} params</span>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="ai"
                    icon={<Plus />}
                    loading={createFromTemplate.isPending}
                    onClick={() => startFromTemplate(t)}
                  >
                    Use template
                  </Button>
                </div>
                <p className="text-[12px] text-fg-2">{t.summary}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
