import { Link } from "@tanstack/react-router";
import { jobStateToStatusKey } from "@/app/jobStatus";
import { useJobs } from "@/lib/api/queries";
import { isSidePanelOpen, usePrefs } from "@/lib/prefs";
import { Button, Icon, type IconName, Meter, PageHeader, Panel, SidePanel, StatusChip } from "@/ui";

const QUICK_ACTIONS: readonly { label: string; note: string; icon: IconName }[] = [
  { label: "Upscale", note: "×2, ×3 or ×4", icon: "enhance" },
  { label: "Restore faces", note: "Old and blurry photos", icon: "sparkles" },
  { label: "Remove background", note: "Clean cut-outs", icon: "designer" },
  { label: "Erase objects", note: "Paint what to remove", icon: "close" },
  { label: "Denoise and deblur", note: "Sharper low-light shots", icon: "training" },
  { label: "Colorize", note: "Black and white to colour", icon: "general" },
];

export function HomePage() {
  const sideOpen = usePrefs((s) => isSidePanelOpen(s.sidePanel, "home"));
  const toggleSidePanel = usePrefs((s) => s.toggleSidePanel);
  const setSidePanel = usePrefs((s) => s.setSidePanel);
  const setMobileNavOpen = usePrefs((s) => s.setMobileNavOpen);
  const { data: jobs } = useJobs(20);

  const jobList = jobs ?? [];
  const runningJob = jobList.find((j) => j.state === "running");
  const finishedCount = jobList.filter((j) => j.state === "succeeded").length;
  const failedCount = jobList.filter((j) => j.state === "failed").length;

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <PageHeader
        title="Home"
        subtitle="SIQE Studio"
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
          <Panel
            aria-labelledby="home-running-now"
            scrollable={false}
            bodyClassName="flex items-center justify-between gap-4"
          >
            <div className="min-w-0 flex-1 flex flex-col gap-2">
              <div className="flex items-center gap-2.5">
                <span id="home-running-now" className="font-mono text-xs tracking-widest uppercase text-gold">
                  Running now
                </span>
                <StatusChip
                  status={runningJob ? "running" : "ready"}
                  label={runningJob ? "Running" : "Idle"}
                />
              </div>
              <h2 className="m-0 font-serif text-xl font-normal text-fg truncate">
                {runningJob ? runningJob.title : "Ready for your next enhancement"}
              </h2>
              <Meter
                value={runningJob ? Math.round((runningJob.progress ?? 0) * 100) : 0}
                tone="gold"
                aria-label="Active job progress"
              />
            </div>
            <Link to="/enhance" className="no-underline">
              <Button variant="ai" icon={<Icon name="enhance" size={14} />}>
                Open Enhance
              </Button>
            </Link>
          </Panel>

          <section aria-label="Server summary" className="grid grid-cols-3 max-md:grid-cols-1 gap-3.5">
            <Panel scrollable={false} padding="sm">
              <span className="text-xs text-fg-2">Recent jobs</span>
              <div className="font-serif text-3xl text-fg tabular-nums">{jobList.length}</div>
              <span className="text-xs text-fg-3">
                {finishedCount} finished · {failedCount} failed
              </span>
            </Panel>
            <Panel scrollable={false} padding="sm">
              <span className="text-xs text-fg-2">Active queue</span>
              <div className="font-serif text-3xl text-fg tabular-nums">
                {jobList.filter((j) => j.state === "running" || j.state === "queued").length}
              </div>
              <span className="text-xs text-fg-3">Interactive priority</span>
            </Panel>
            <Panel scrollable={false} padding="sm">
              <span className="text-xs text-fg-2">API</span>
              <div className="font-serif text-3xl text-fg">v1</div>
              <span className="text-xs text-fg-3">Ready for connected apps</span>
            </Panel>
          </section>

          <div className="flex-1 min-h-0 grid grid-cols-2 max-lg:grid-cols-1 gap-3.5 overflow-hidden">
            <Panel
              title="Start something"
              subtitle="Gold marks AI"
              bodyClassName="grid grid-cols-2 max-md:grid-cols-1 gap-2.5 content-start"
            >
              {QUICK_ACTIONS.map((action) => (
                <Link
                  key={action.label}
                  to="/enhance"
                  className="flex items-center gap-3 p-3 rounded-[var(--radius-tile)] border border-line bg-raised text-fg no-underline hover:border-line-2"
                >
                  <span className="flex-none grid place-items-center size-8 rounded-[var(--radius-nav)] bg-gold-soft text-gold">
                    <Icon name={action.icon} size={16} />
                  </span>
                  <span className="min-w-0 flex flex-col">
                    <span className="font-medium text-sm truncate">{action.label}</span>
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
              {jobList.length === 0 ? (
                <p className="m-0 text-sm text-fg-3">
                  No recent results yet. Upload an image in Enhance to begin.
                </p>
              ) : (
                <ul className="m-0 p-0 list-none flex flex-col gap-2">
                  {jobList.slice(0, 6).map((job) => (
                    <li
                      key={job.id}
                      className="flex items-center justify-between gap-2 py-2 border-b border-line last:border-b-0"
                    >
                      <span className="text-sm text-fg truncate">{job.title}</span>
                      <StatusChip status={jobStateToStatusKey(job.state)} />
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>

        <SidePanel
          open={sideOpen}
          onClose={() => setSidePanel("home", false)}
          title="Queue"
          subtitle="Interactive first"
          footer={
            <div className="flex items-center justify-between text-xs text-fg-2">
              <span>Training resumes when idle</span>
              <Link to="/training" className="text-gold no-underline hover:text-fg">
                Training
              </Link>
            </div>
          }
        >
          {jobList.length === 0 ? (
            <p className="m-0 text-sm text-fg-3">Queue is empty.</p>
          ) : (
            <ol className="m-0 p-0 list-none flex flex-col">
              {jobList.slice(0, 10).map((job) => (
                <li
                  key={job.id}
                  className="flex items-center justify-between gap-2 py-2.5 border-b border-line"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-fg truncate">{job.title}</div>
                    <div className="text-xs text-fg-3 truncate">{job.kind}</div>
                  </div>
                  <StatusChip status={jobStateToStatusKey(job.state)} />
                </li>
              ))}
            </ol>
          )}
        </SidePanel>
      </div>
    </div>
  );
}
