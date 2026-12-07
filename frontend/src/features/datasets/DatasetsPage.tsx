import { useNavigate, useSearch } from "@tanstack/react-router";
import { Database, Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Spinner } from "@/components/ui/Spinner";
import { useDatasets } from "@/features/forge/api";
import { DatasetDetail, DatasetList, NewDatasetDialog } from "@/features/forge/Datasets";

export interface DatasetsSearch {
  dataset?: string;
}

export function DatasetsPage() {
  const search = useSearch({ from: "/datasets" }) as DatasetsSearch;
  const navigate = useNavigate({ from: "/datasets" });
  const { data: datasets, isLoading } = useDatasets();
  const [creating, setCreating] = useState(false);

  const list = datasets ?? [];
  const selected = list.find((d) => d.id === search.dataset) ?? list[0];

  return (
    <div className="mx-auto flex h-full min-h-0 max-w-[1440px] flex-col gap-3 p-4 max-md:h-auto md:p-5">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-l-4 border-line/80 border-l-cyan bg-panel/92 px-4 py-3 shadow-widget backdrop-blur-md">
        <div className="min-w-0">
          <div className="eyebrow flex items-center gap-1.5 text-cyan">
            <Database className="size-3.5" aria-hidden="true" />
            Training Data &amp; Augmentations
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-[19px] font-medium text-fg">Datasets</h2>
            <Chip tone="cyan">{list.length} datasets</Chip>
          </div>
        </div>
        <Button variant="primary" size="sm" icon={<Plus />} onClick={() => setCreating(true)}>
          New dataset
        </Button>
      </header>

      {isLoading ? (
        <div className="grid min-h-0 flex-1 place-items-center">
          <Spinner label="Loading datasets" className="size-6 text-cyan" />
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 gap-3 max-lg:overflow-y-auto lg:grid-cols-[310px_minmax(0,1fr)]">
          <aside className="rounded-2xl border border-line/80 bg-panel/92 p-3.5 shadow-widget backdrop-blur-sm lg:overflow-y-auto">
            <DatasetList
              datasets={list}
              current={selected?.id}
              onPick={(id) => void navigate({ search: { dataset: id } })}
              onNew={() => setCreating(true)}
            />
          </aside>
          <div className="min-w-0 rounded-2xl border border-line/80 bg-panel/92 p-5 shadow-widget backdrop-blur-sm lg:overflow-y-auto">
            {selected ? (
              <DatasetDetail
                key={selected.id}
                dataset={selected}
                onDeleted={() => void navigate({ search: {} })}
              />
            ) : (
              <div className="grid h-full place-items-center gap-3 p-8 text-center">
                <span className="grid size-12 place-items-center rounded-2xl border border-cyan/40 bg-cyan-soft text-cyan">
                  <Database className="size-6" aria-hidden="true" />
                </span>
                <div className="max-w-[440px]">
                  <h3 className="font-display text-[17px] font-medium text-fg">
                    Build your first training dataset
                  </h3>
                  <p className="mt-1 text-[13px] text-fg-2">
                    Cut clean training &amp; validation crops from a folder or zip archive, preview live
                    degradations, and use it in Forge.
                  </p>
                </div>
                <Button variant="primary" icon={<Plus />} onClick={() => setCreating(true)}>
                  New dataset
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      <NewDatasetDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(d) => {
          setCreating(false);
          void navigate({ search: { dataset: d.id } });
        }}
      />
    </div>
  );
}
