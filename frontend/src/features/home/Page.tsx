import { Link } from "@tanstack/react-router";
import { useCancelJob, useJobs, useSystem } from "@/lib/api/queries";
import { isSidePanelOpen, usePrefs } from "@/lib/prefs";
import { useModels } from "@/lib/queries/ai";
import {
  Button,
  EmptyState,
  Icon,
  KpiTile,
  Meter,
  PageHeader,
  Panel,
  SidePanel,
  StatusChip,
  Thumbnail,
} from "@/ui";
import {
  buildHomeQueue,
  deriveHomeKpis,
  extractRecentResults,
  HOME_QUICK_ACTIONS,
  pickRunningJob,
} from "./homeData";

function formatTodayHeading(): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
}

function readResultAssetId(jobResult: Record<string, unknown> | null): string | null {
  if (!jobResult) return null;
  if (typeof jobResult.output_asset_id === "string") return jobResult.output_asset_id;
  if (typeof jobResult.asset_id === "string") return jobResult.asset_id;
  return null;
}

export function HomePage() {
  const sideOpen = usePrefs((s) => isSidePanelOpen(s.sidePanel, "home"));
  const toggleSidePanel = usePrefs((s) => s.toggleSidePanel);
  const setSidePanel = usePrefs((s) => s.setSidePanel);
  const setMobileNavOpen = usePrefs((s) => s.setMobileNavOpen);

  const { data: jobs } = useJobs(50);
  const { data: models } = useModels();
  const { data: system } = useSystem();
  const cancelJob = useCancelJob();

  const jobList = jobs ?? [];
  const runningJob = pickRunningJob(jobList);
  const runningAssetId = runningJob ? readResultAssetId(runningJob.result) : null;
  const kpis = deriveHomeKpis(jobList, models, system);
  const queueItems = buildHomeQueue(jobList);
  const recentResults = extractRecentResults(jobList);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <PageHeader
        title="Home"
        trailing={<span className="text-xs text-fg-3 whitespace-nowrap">{formatTodayHeading()}</span>}
        onOpenMobileNav={() => setMobileNavOpen(true)}
        sidePanelOpen={sideOpen}
        onToggleSidePanel={() => toggleSidePanel("home")}
      />

      <div
        className={
          sideOpen
            ? "flex-1 min-h-0 p-4 grid grid-cols-[minmax(0,1fr)_20rem] max-lg:grid-cols-1 gap-4 overflow-hidden"
            : "flex-1 min-h-0 p-4 grid grid-cols-[minmax(0,1fr)] gap-4 overflow-hidden"
        }
      >
        <div className="min-h-0 flex flex-col gap-4 overflow-hidden">
          {runningJob ? (
            <Panel
              aria-labelledby="home-running-now"
              scrollable={false}
              bodyClassName="flex items-center gap-4"
            >
              <div className="w-36 flex-none">
                <Thumbnail
                  src={runningAssetId ? `/api/assets/${encodeURIComponent(runningAssetId)}/thumb` : undefined}
                  alt={runningJob.title}
                  aspect="3/2"
                />
              </div>
              <div className="min-w-0 flex-1 flex flex-col gap-2">
                <div className="flex items-center gap-2.5">
                  <span id="home-running-now" className="eyebrow text-gold">
                    Running now
                  </span>
                  <span className="text-xs text-fg-3">Interactive queue</span>
                </div>
                <h2 className="m-0 font-serif text-xl font-normal text-fg truncate">{runningJob.title}</h2>
                <div className="flex items-center gap-3">
                  <Meter
                    value={Math.round(runningJob.progress * 100)}
                    tone="gold"
                    aria-label="Active job progress"
                    className="flex-1"
                  />
                  <span className="text-sm font-medium text-fg tabular-nums">
                    {Math.round(runningJob.progress * 100)}%
                  </span>
                </div>
                <div className="text-xs text-fg-2 truncate">{runningJob.message || runningJob.kind}</div>
              </div>
              <div className="flex-none flex flex-col gap-2">
                <Link to="/enhance" className="no-underline">
                  <Button variant="secondary" size="sm" className="w-full">
                    Open
                  </Button>
                </Link>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={cancelJob.isPending}
                  onClick={() => cancelJob.mutate(runningJob.id)}
                >
                  Cancel
                </Button>
              </div>
            </Panel>
          ) : (
            <Panel
              aria-labelledby="home-running-now"
              scrollable={false}
              bodyClassName="flex items-center justify-between gap-4"
            >
              <div className="min-w-0 flex-1 flex flex-col gap-1">
                <div className="flex items-center gap-2.5">
                  <span id="home-running-now" className="eyebrow text-gold">
                    Running now
                  </span>
                  <StatusChip status="ready" label="Idle" />
                </div>
                <h2 className="m-0 font-serif text-xl font-normal text-fg truncate">
                  Ready for your next enhancement
                </h2>
                <p className="m-0 text-xs text-fg-3">
                  Drop an image in Enhance or run a batch flow to put your GPU to work.
                </p>
              </div>
              <Link to="/enhance" className="no-underline">
                <Button variant="ai" icon={<Icon name="enhance" size={14} />}>
                  Open Enhance
                </Button>
              </Link>
            </Panel>
          )}

          <section aria-label="Today" className="grid grid-cols-4 max-lg:grid-cols-2 gap-3.5">
            {kpis.map((kpi) => (
              <KpiTile
                key={kpi.id}
                label={kpi.label}
                value={kpi.value}
                unit={kpi.unit}
                note={kpi.note}
                points={kpi.points}
              />
            ))}
          </section>

          <div className="flex-1 min-h-0 grid grid-cols-2 max-lg:grid-cols-1 gap-3.5 overflow-hidden">
            <Panel
              title="Start something"
              actions={<span className="eyebrow">Gold marks AI</span>}
              padding="sm"
              bodyClassName="grid grid-cols-2 max-md:grid-cols-1 gap-2.5 content-start"
            >
              {HOME_QUICK_ACTIONS.map((action) => (
                <Link
                  key={action.id}
                  to={action.to}
                  className="flex items-center gap-2.5 p-2.5 rounded-[var(--radius-tile)] border border-line bg-raised text-fg no-underline hover:border-line-2"
                >
                  <span className="flex-none grid place-items-center size-8 rounded-[var(--radius-nav)] bg-gold-soft text-gold">
                    <Icon name={action.icon} size={16} />
                  </span>
                  <span className="min-w-0 flex flex-col">
                    <span className="font-medium text-xs text-fg whitespace-nowrap truncate">
                      {action.label}
                    </span>
                    <span className="text-xs text-fg-3 truncate">{action.note}</span>
                  </span>
                </Link>
              ))}
            </Panel>

            <Panel
              title="Latest results"
              actions={
                <Link to="/results" className="text-xs text-gold no-underline hover:text-fg">
                  See all
                </Link>
              }
            >
              {recentResults.length === 0 ? (
                <EmptyState
                  icon="image"
                  title="No results yet"
                  description="Finished enhancements appear here."
                />
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {recentResults.map((item) => (
                    <Link
                      key={item.id}
                      to={item.assetId ? `/enhance?asset=${encodeURIComponent(item.assetId)}` : "/results"}
                      className="flex flex-col gap-1.5 min-w-0 text-fg no-underline group"
                    >
                      <Thumbnail
                        src={
                          item.assetId ? `/api/assets/${encodeURIComponent(item.assetId)}/thumb` : undefined
                        }
                        alt={item.title}
                        aspect="16/10"
                      />
                      <span className="text-xs font-medium truncate group-hover:text-gold">{item.title}</span>
                      <span className="text-xs text-fg-3 truncate">
                        {item.task} · {item.when}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        </div>

        <SidePanel
          open={sideOpen}
          onClose={() => setSidePanel("home", false)}
          title="Queue"
          actions={<span className="text-xs text-fg-3 whitespace-nowrap">Interactive first</span>}
          footer={
            <div className="flex items-center justify-between text-xs text-fg-2">
              <span>Training resumes when the queue is empty</span>
              <Link to="/training" className="text-gold no-underline hover:text-fg">
                Training
              </Link>
            </div>
          }
        >
          {queueItems.length === 0 ? (
            <EmptyState
              icon="results"
              title="Queue is empty"
              description="Active and recent jobs show up here."
            />
          ) : (
            <ol className="m-0 p-0 list-none flex flex-col">
              {queueItems.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-2.5 py-2.5 border-b border-line last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-fg truncate">{item.title}</div>
                    <div className="text-xs text-fg-3 truncate">{item.detail}</div>
                  </div>
                  <StatusChip status={item.status} />
                </li>
              ))}
            </ol>
          )}
        </SidePanel>
      </div>
    </div>
  );
}
