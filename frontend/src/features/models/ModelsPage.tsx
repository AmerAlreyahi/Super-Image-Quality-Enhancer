import { clsx } from "clsx";
import { CheckCircle2, Package, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Chip } from "@/components/ui/Chip";
import { Spinner } from "@/components/ui/Spinner";
import { AddModel } from "@/features/ailab/AddModel";
import { useModels } from "@/features/ailab/api";
import { ModelCard, TASKS } from "@/features/ailab/Models";
import type { ModelTask } from "@/lib/api/client";
import { formatBytes } from "@/lib/format";

type FilterKind = "all" | "installed" | ModelTask;

export function ModelsPage() {
  const { data: models, isLoading } = useModels();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterKind>("all");

  const list = models ?? [];
  const installedCount = list.filter((m) => m.status === "installed").length;
  const installedBytes = list
    .filter((m) => m.status === "installed")
    .reduce((sum, m) => sum + m.size_bytes, 0);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return list.filter((m) => {
      if (filter === "installed" && m.status !== "installed") return false;
      if (filter !== "all" && filter !== "installed" && m.task !== filter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q)
      );
    });
  }, [list, filter, query]);

  return (
    <div className="mx-auto flex h-full min-h-0 max-w-[1440px] flex-col gap-3 p-4 max-md:h-auto md:p-5">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-l-4 border-line/80 border-l-gold bg-panel/92 px-4 py-3 shadow-widget backdrop-blur-md">
        <div className="min-w-0">
          <div className="eyebrow flex items-center gap-1.5 text-gold">
            <Package className="size-3.5" aria-hidden="true" />
            Model Registry &amp; Weights
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-[19px] font-medium text-fg">Models</h2>
            <Chip tone="gold" icon={<CheckCircle2 />}>
              {installedCount} installed · {formatBytes(installedBytes)}
            </Chip>
          </div>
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
              placeholder="Search models…"
              aria-label="Search models"
              className="h-8 w-52 rounded-xl border border-line-2 bg-bg pr-3 pl-8 text-[12.5px] text-fg outline-none transition focus:border-gold"
            />
          </label>
        </div>
      </header>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-0.5">
        {(
          [
            { id: "all", label: `All (${list.length})` },
            { id: "installed", label: `Installed (${installedCount})` },
            ...TASKS.map((t) => ({ id: t.id, label: t.label })),
          ] as { id: FilterKind; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={filter === tab.id}
            onClick={() => setFilter(tab.id)}
            className={clsx(
              "rounded-xl border px-3 py-1 text-[12px] transition",
              filter === tab.id
                ? "border-gold/60 bg-gold-soft font-medium text-gold"
                : "border-line bg-panel/80 text-fg-2 hover:border-line-2 hover:text-fg",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
        {isLoading ? (
          <div className="grid place-items-center p-12">
            <Spinner label="Loading model registry" className="size-6 text-gold" />
          </div>
        ) : visible.length === 0 ? (
          <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-line-2 bg-panel/60 p-8 text-center">
            <p className="text-[13px] text-fg-2">No models match this filter or search query.</p>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3">
            {visible.map((m) => (
              <ModelCard key={m.id} model={m} />
            ))}
          </ul>
        )}
        <div className="rounded-2xl border border-line/80 bg-panel/92 p-4 shadow-widget">
          <AddModel />
        </div>
      </div>
    </div>
  );
}
