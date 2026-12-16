import { useState } from "react";
import { jobStateToStatusKey } from "@/app/jobStatus";
import { useJobs } from "@/lib/api/queries";
import { getCollectionView, isSidePanelOpen, type PrefsView, usePrefs } from "@/lib/prefs";
import { PageHeader, Panel, SearchField, Segmented, SidePanel, StatusChip } from "@/ui";

export function ResultsPage() {
  const sideOpen = usePrefs((s) => isSidePanelOpen(s.sidePanel, "results"));
  const toggleSidePanel = usePrefs((s) => s.toggleSidePanel);
  const setSidePanel = usePrefs((s) => s.setSidePanel);
  const viewMode = usePrefs((s) => getCollectionView(s.view, "results", "table"));
  const setView = usePrefs((s) => s.setView);
  const setMobileNavOpen = usePrefs((s) => s.setMobileNavOpen);
  const { data: jobs } = useJobs(100);

  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filtered = (jobs ?? []).filter(
    (j) => !query.trim() || j.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const selected = filtered.find((j) => j.id === selectedId) ?? filtered[0];

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <PageHeader
        title="Jobs and results"
        subtitle={`${filtered.length} items`}
        onOpenMobileNav={() => setMobileNavOpen(true)}
        sidePanelOpen={sideOpen}
        onToggleSidePanel={() => toggleSidePanel("results")}
        trailing={
          <div className="flex items-center gap-2">
            <SearchField
              size="sm"
              aria-label="Filter jobs and results"
              placeholder="Filter results…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <Segmented
              aria-label="Results view mode"
              size="sm"
              value={viewMode}
              onChange={(v: PrefsView) => setView("results", v)}
              options={[
                { value: "table", label: "Table" },
                { value: "list", label: "List" },
                { value: "grid", label: "Grid" },
                { value: "board", label: "Board" },
              ]}
            />
          </div>
        }
      />

      <div
        className={
          sideOpen
            ? "flex-1 min-h-0 p-4 grid grid-cols-[minmax(0,1fr)_21rem] max-lg:grid-cols-1 gap-4 overflow-hidden"
            : "flex-1 min-h-0 p-4 grid grid-cols-[minmax(0,1fr)] gap-4 overflow-hidden"
        }
      >
        <Panel title="Runs" subtitle={`Viewing as ${viewMode}`}>
          {filtered.length === 0 ? (
            <p className="m-0 text-sm text-fg-3">No matching jobs or results yet.</p>
          ) : (
            <div className="flex flex-col gap-1">
              {filtered.map((job) => (
                <button
                  key={job.id}
                  type="button"
                  onClick={() => setSelectedId(job.id)}
                  className="flex items-center justify-between gap-3 w-full px-3 py-2 border-0 rounded-[var(--radius-nav)] bg-transparent text-left text-fg cursor-pointer hover:bg-hover"
                >
                  <span className="min-w-0 truncate text-sm font-medium">{job.title}</span>
                  <StatusChip status={jobStateToStatusKey(job.state)} />
                </button>
              ))}
            </div>
          )}
        </Panel>

        <SidePanel
          open={sideOpen}
          onClose={() => setSidePanel("results", false)}
          title={selected ? selected.title : "Details"}
          subtitle={selected?.kind ?? "Select a job"}
        >
          <p className="m-0 text-sm text-fg-2">
            {selected
              ? selected.message || "No log message recorded."
              : "Select any job to inspect its logs and outputs."}
          </p>
        </SidePanel>
      </div>
    </div>
  );
}
