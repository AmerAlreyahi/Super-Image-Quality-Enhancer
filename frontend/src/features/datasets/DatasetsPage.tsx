import { useNavigate, useSearch } from "@tanstack/react-router";
import { Database, FolderInput, Layers, Plus, Sparkles } from "lucide-react";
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
    <div className="flex h-full min-h-0 flex-col gap-3 max-md:h-auto">
      <header className="liquid-glass flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-l-4 border-l-cyan px-4 py-3">
        <div className="min-w-0">
          <div className="eyebrow flex items-center gap-1.5 text-cyan">
            <Database className="size-3.5" aria-hidden="true" />
            Training Data &amp; Augmentations
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-[19px] font-semibold text-fg">Datasets</h2>
            <Chip tone="cyan">{list.length === 1 ? "1 dataset" : `${list.length} datasets`}</Chip>
          </div>
        </div>
        {list.length > 0 && (
          <Button variant="primary" size="sm" icon={<Plus />} onClick={() => setCreating(true)}>
            New dataset
          </Button>
        )}
      </header>

      {isLoading ? (
        <div className="grid min-h-0 flex-1 place-items-center">
          <Spinner label="Loading datasets" className="size-6 text-cyan" />
        </div>
      ) : list.length === 0 ? (
        <div className="grid min-h-0 flex-1 place-items-center p-4">
          <div className="liquid-glass flex max-w-[520px] flex-col items-center gap-4 rounded-3xl border p-8 text-center">
            <span className="grid size-14 place-items-center rounded-2xl border border-cyan/40 bg-cyan-soft text-cyan">
              <Database className="size-6" aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-display text-[18px] font-semibold text-fg">
                Build your first training dataset
              </h3>
              <p className="mt-1.5 text-[13px] text-fg-2">
                Prepare high-resolution training &amp; validation crops from a folder or zip archive, preview
                live degradations, and plug straight into Forge.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Chip icon={<FolderInput />}>Folder or ZIP</Chip>
              <Chip icon={<Sparkles />}>Live degradations</Chip>
              <Chip icon={<Layers />}>Auto train/val crops</Chip>
            </div>
            <Button variant="primary" icon={<Plus />} onClick={() => setCreating(true)}>
              New dataset
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 gap-3 max-lg:overflow-y-auto lg:grid-cols-[300px_minmax(0,1fr)]">
          <aside className="liquid-glass rounded-3xl border p-3.5 lg:overflow-y-auto">
            <DatasetList
              datasets={list}
              current={selected?.id}
              onPick={(id) => void navigate({ search: { dataset: id } })}
              onNew={() => setCreating(true)}
            />
          </aside>
          <div className="liquid-glass min-w-0 rounded-3xl border p-5 lg:overflow-y-auto">
            {selected && (
              <DatasetDetail
                key={selected.id}
                dataset={selected}
                onDeleted={() => void navigate({ search: {} })}
              />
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
