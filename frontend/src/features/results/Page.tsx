import { Link, useNavigate } from "@tanstack/react-router";
import { clsx } from "clsx";
import { useMemo, useState } from "react";
import { useCancelJob, useJobEvents, useJobs } from "@/lib/api/queries";
import { useAssets } from "@/lib/api/shared";
import { formatBytes, relativeTime } from "@/lib/format";
import { getCollectionView, isSidePanelOpen, usePrefs } from "@/lib/prefs";
import {
  Button,
  Collection,
  type CollectionViewMode,
  type DataTableColumn,
  EmptyState,
  GridCard,
  ListRow,
  PageHeader,
  Panel,
  SearchField,
  SidePanel,
  StatusChip,
  Thumbnail,
  ViewSwitcher,
} from "@/ui";
import {
  buildResultFilters,
  filterResultRows,
  mapJobToResultRow,
  RESULT_BOARD_COLUMNS,
  type ResultRow,
  type ResultStatusFilterId,
} from "./resultsData";

export function ResultsPage() {
  const navigate = useNavigate();
  const sideOpen = usePrefs((s) => isSidePanelOpen(s.sidePanel, "results"));
  const toggleSidePanel = usePrefs((s) => s.toggleSidePanel);
  const setSidePanel = usePrefs((s) => s.setSidePanel);
  const viewMode = usePrefs((s) => getCollectionView(s.view, "results", "table")) as CollectionViewMode;
  const setView = usePrefs((s) => s.setView);
  const setMobileNavOpen = usePrefs((s) => s.setMobileNavOpen);

  const { data: jobs } = useJobs(200);
  const { data: assets } = useAssets();
  const cancelJob = useCancelJob();

  const [filter, setFilter] = useState<ResultStatusFilterId>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checkedKeys, setCheckedKeys] = useState<Set<string>>(() => new Set());

  const jobList = jobs ?? [];
  const filters = useMemo(() => buildResultFilters(jobList), [jobList]);
  const allRows = useMemo(() => jobList.map((job) => mapJobToResultRow(job)), [jobList]);
  const visibleRows = useMemo(() => filterResultRows(allRows, filter, query), [allRows, filter, query]);

  const selected = visibleRows.find((r) => r.id === selectedId) ?? visibleRows[0] ?? null;
  const { data: rawSelectedEvents } = useJobEvents(selected?.id);
  const selectedEvents = Array.isArray(rawSelectedEvents) ? rawSelectedEvents : [];
  const selectedAsset = useMemo(
    () => (selected?.outputAssetId ? (assets ?? []).find((a) => a.id === selected.outputAssetId) : undefined),
    [assets, selected?.outputAssetId],
  );

  const toggleCheck = (key: string) => {
    setCheckedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAll = () => {
    setCheckedKeys((prev) => {
      const allSelected = visibleRows.length > 0 && visibleRows.every((r) => prev.has(r.id));
      if (allSelected) return new Set();
      return new Set(visibleRows.map((r) => r.id));
    });
  };

  const downloadableChecked = visibleRows.filter((r) => checkedKeys.has(r.id) && r.downloadUrl);

  const handleDownloadSelected = () => {
    const targets =
      downloadableChecked.length > 0 ? downloadableChecked : selected?.downloadUrl ? [selected] : [];
    for (const item of targets) {
      if (!item.downloadUrl) continue;
      const anchor = document.createElement("a");
      anchor.href = item.downloadUrl;
      anchor.download = item.filename;
      anchor.click();
    }
  };

  const columns: DataTableColumn<ResultRow>[] = [
    {
      key: "result",
      header: "Result",
      widthClass: "w-2/5",
      render: (row) => (
        <div className="flex items-center gap-2.5 min-w-40">
          <div className="w-11 flex-none">
            <Thumbnail src={row.thumbUrl} alt={row.filename} aspect="3/2" />
          </div>
          <div className="min-w-0 flex-1 flex flex-col">
            <span className="font-medium text-fg truncate">{row.filename}</span>
            <span className="text-xs text-fg-3 truncate">{row.when}</span>
          </div>
        </div>
      ),
    },
    { key: "task", header: "Task", render: (row) => <span>{row.task}</span> },
    { key: "model", header: "Model", render: (row) => <span className="text-fg-2">{row.model}</span> },
    { key: "source", header: "Source", render: (row) => <span className="text-fg-2">{row.source}</span> },
    {
      key: "took",
      header: "Took",
      align: "right",
      render: (row) => <span className="whitespace-nowrap tabular-nums">{row.took}</span>,
    },
    { key: "status", header: "Status", render: (row) => <StatusChip status={row.status} /> },
  ];

  const boardColumns = RESULT_BOARD_COLUMNS.map((col) => ({
    key: col.id,
    status: col.status,
    label: col.label,
    emptyText: "Nothing here",
  }));

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <PageHeader
        title="Jobs and results"
        subtitle="From this app, connected apps, the CLI and flows"
        onOpenMobileNav={() => setMobileNavOpen(true)}
        sidePanelOpen={sideOpen}
        onToggleSidePanel={() => toggleSidePanel("results")}
        trailing={
          <div className="flex items-center gap-2">
            <SearchField
              size="sm"
              aria-label="Filter by file or model"
              placeholder="File or model"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <Button
              size="sm"
              variant="secondary"
              disabled={downloadableChecked.length === 0 && !selected?.downloadUrl}
              onClick={handleDownloadSelected}
            >
              Download selected
            </Button>
          </div>
        }
      />

      <div className="flex-none flex items-center justify-between gap-3 px-5 py-2.5 border-b border-line flex-wrap">
        <fieldset aria-label="Status" className="m-0 p-0 border-0 flex items-center gap-1.5 flex-wrap">
          {filters.map((item) => {
            const active = item.id === filter;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(item.id)}
                className={clsx(
                  "inline-flex items-center gap-1.5 h-7 px-3 rounded-[var(--radius-pill)] text-xs font-medium cursor-pointer",
                  "transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)]",
                  active
                    ? "bg-raised text-fg border border-line-2"
                    : "bg-transparent text-fg-2 border border-line hover:text-fg",
                )}
              >
                <span>{item.label}</span>
                <span className="font-mono text-fg-3">{item.count}</span>
              </button>
            );
          })}
        </fieldset>

        <ViewSwitcher
          aria-label="Results view mode"
          value={viewMode}
          onChange={(next) => setView("results", next)}
        />
      </div>

      <div
        className={
          sideOpen
            ? "flex-1 min-h-0 p-4 grid grid-cols-[minmax(0,1fr)_20rem] max-lg:grid-cols-1 gap-4 overflow-hidden"
            : "flex-1 min-h-0 p-4 grid grid-cols-[minmax(0,1fr)] gap-4 overflow-hidden"
        }
      >
        <Panel
          aria-label="Results"
          padding="none"
          scrollable={viewMode !== "board"}
          bodyClassName={viewMode === "board" ? "h-full overflow-hidden" : "overflow-x-auto"}
        >
          <Collection
            view={viewMode}
            items={visibleRows}
            getKey={(row) => row.id}
            selectedKey={selected?.id}
            onSelect={(row) => setSelectedId(row.id)}
            onDoubleClick={(row) => {
              if (row.outputAssetId) {
                void navigate({ to: "/enhance", search: { asset: row.outputAssetId } });
              }
            }}
            selectable
            checkedKeys={checkedKeys}
            onToggleCheck={toggleCheck}
            onToggleAll={toggleAll}
            columns={columns}
            renderListRow={(row, isSelected) => (
              <ListRow
                selected={isSelected}
                onClick={() => setSelectedId(row.id)}
                leading={
                  <div className="w-16 flex-none">
                    <Thumbnail src={row.thumbUrl} alt={row.filename} aspect="3/2" />
                  </div>
                }
                title={row.filename}
                subtitle={`${row.task} · ${row.model} · ${row.source}`}
                meta={row.when}
                trailing={<StatusChip status={row.status} />}
              />
            )}
            renderGridCard={(row, isSelected) => (
              <GridCard
                selected={isSelected}
                onClick={() => setSelectedId(row.id)}
                thumbnail={<Thumbnail src={row.thumbUrl} alt={row.filename} aspect="16/10" />}
                title={row.filename}
                subtitle={row.task}
                footer={<StatusChip status={row.status} />}
              />
            )}
            boardColumns={boardColumns}
            getBoardGroup={(row) => row.bucket}
            renderBoardCard={(row, isSelected) => (
              <GridCard
                selected={isSelected}
                onClick={() => setSelectedId(row.id)}
                thumbnail={<Thumbnail src={row.thumbUrl} alt={row.filename} aspect="16/10" />}
                title={row.filename}
                subtitle={row.task}
                footer={<span className="text-xs text-fg-3">{row.when}</span>}
              />
            )}
            empty={
              <EmptyState
                icon="results"
                title="No jobs or results yet"
                description="Enhancements, flows, and training runs appear here as soon as they start."
                action={
                  <Link to="/enhance" className="no-underline">
                    <Button variant="ai">Open Enhance</Button>
                  </Link>
                }
              />
            }
          />
        </Panel>

        <SidePanel
          open={sideOpen}
          onClose={() => setSidePanel("results", false)}
          title="Details"
          subtitle={selected?.source ?? "Select a result"}
          footer={
            selected ? (
              <div className="flex items-center gap-2 flex-wrap">
                {selected.outputAssetId ? (
                  <Link
                    to={`/enhance?asset=${encodeURIComponent(selected.outputAssetId)}`}
                    className="no-underline"
                  >
                    <Button size="sm" variant="primary">
                      Open in Enhance
                    </Button>
                  </Link>
                ) : null}
                {selected.downloadUrl ? (
                  <a href={selected.downloadUrl} download={selected.filename} className="no-underline">
                    <Button size="sm" variant="secondary">
                      Download
                    </Button>
                  </a>
                ) : null}
                {selected.bucket === "running" || selected.bucket === "waiting" ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={cancelJob.isPending}
                    onClick={() => cancelJob.mutate(selected.id)}
                  >
                    Cancel
                  </Button>
                ) : null}
              </div>
            ) : undefined
          }
        >
          {!selected ? (
            <EmptyState
              icon="results"
              title="Nothing selected"
              description="Click any job or result to inspect its model, timing, and output."
            />
          ) : (
            <div className="flex flex-col gap-3.5">
              {selected.thumbUrl ? (
                <Thumbnail src={selected.thumbUrl} alt={selected.filename} aspect="16/10" />
              ) : null}
              <div className="flex flex-col gap-1.5">
                <h2 className="m-0 font-serif text-xl font-normal text-fg break-words">
                  {selected.filename}
                </h2>
                <StatusChip status={selected.status} className="self-start" />
              </div>

              <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3.5 gap-y-1.5 text-xs">
                <dt className="text-fg-2">Task</dt>
                <dd className="m-0 text-fg">{selected.task}</dd>
                <dt className="text-fg-2">Model</dt>
                <dd className="m-0 text-fg">{selected.model}</dd>
                <dt className="text-fg-2">Took</dt>
                <dd className="m-0 text-fg tabular-nums">{selected.took}</dd>
                <dt className="text-fg-2">Size</dt>
                <dd className="m-0 text-fg tabular-nums">
                  {selectedAsset ? formatBytes(selectedAsset.size_bytes) : "–"}
                </dd>
                <dt className="text-fg-2">Source</dt>
                <dd className="m-0 text-fg">{selected.source}</dd>
                <dt className="text-fg-2">When</dt>
                <dd className="m-0 text-fg">{selected.when}</dd>
              </dl>

              {selected.failureReason ? (
                <div className="p-3 rounded-[var(--radius-nav)] border border-[var(--bad-line)] bg-[var(--bad-soft)] flex flex-col gap-1 text-xs">
                  <strong className="text-bad font-semibold">{selected.failureReason}</strong>
                  {selected.failureFix ? <span className="text-fg-2">{selected.failureFix}</span> : null}
                </div>
              ) : null}

              {(selectedEvents ?? []).length > 0 ? (
                <div className="flex flex-col gap-1.5 pt-2 border-t border-line">
                  <span className="eyebrow">Lifecycle</span>
                  <ol className="list-none m-0 p-0 flex flex-col gap-1 text-xs">
                    {(selectedEvents ?? []).map((evt) => (
                      <li key={evt.id} className="flex items-center justify-between gap-2 text-fg-2">
                        <span className="font-mono text-fg">{evt.event}</span>
                        <span className="text-fg-3">{relativeTime(evt.created_at)}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}
            </div>
          )}
        </SidePanel>
      </div>
    </div>
  );
}
