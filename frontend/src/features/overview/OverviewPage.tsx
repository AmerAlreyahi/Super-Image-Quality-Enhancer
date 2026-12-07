import { Link } from "@tanstack/react-router";
import { clsx } from "clsx";
import {
  ArrowRight,
  CheckCircle2,
  Database,
  ListChecks,
  Package,
  Plus,
  Sparkles,
  Workflow,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { JobStateChip } from "@/components/ui/JobStateChip";
import { ForgeIcon } from "@/components/ui/Logo";
import { Panel } from "@/components/ui/Panel";
import { useModels } from "@/features/ailab/api";
import { useFlows } from "@/features/flows/api";
import { useDatasets, useProjects } from "@/features/forge/api";
import { useJobs, useSystem } from "@/lib/api/queries";
import { useEventsStore } from "@/lib/events";
import { relativeTime } from "@/lib/format";
import { isAvailable, visibleWorkspaces } from "../../app/workspaces";
import { SelfTestPanel } from "./SelfTestPanel";
import { AttentionIcon, attentionCount, GpuPanel, ResourcesPanel, ServicesPanel } from "./SystemPanels";

function KpiBar() {
  const { data: models } = useModels();
  const { data: flows } = useFlows();
  const { data: projects } = useProjects();
  const { data: datasets } = useDatasets();
  const { data: jobs } = useJobs();

  const installedModels = (models ?? []).filter((m) => m.status === "installed").length;
  const totalModels = (models ?? []).length;
  const flowList = flows ?? [];
  const watchingFlows = flowList.filter((f) => f.watch_enabled).length;
  const activeJobs = (jobs ?? []).filter((j) => j.state === "running" || j.state === "queued").length;

  const tiles = [
    {
      to: "/models",
      label: "AI Models",
      value: totalModels ? `${installedModels} / ${totalModels}` : "—",
      sub: "weights ready locally",
      icon: Package,
      ai: true,
    },
    {
      to: "/flows",
      label: "Automation Flows",
      value: flows ? String(flowList.length) : "—",
      sub: watchingFlows > 0 ? `${watchingFlows} watching folders` : "10 pre-made recipes",
      icon: Workflow,
      ai: false,
    },
    {
      to: "/forge",
      label: "Forge Blueprints",
      value: projects ? String(projects.length) : "—",
      sub: datasets ? `${datasets.length} training datasets` : "custom neural nets",
      icon: ForgeIcon,
      ai: true,
    },
    {
      to: "/jobs",
      label: "Jobs & Logs",
      value: activeJobs > 0 ? `${activeJobs} active` : String((jobs ?? []).length),
      sub: activeJobs > 0 ? "running in background" : "recorded runs",
      icon: ListChecks,
      ai: false,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map((t) => (
        <Link
          key={t.to}
          to={t.to}
          className={clsx(
            "group flex items-center gap-3 rounded-2xl border bg-panel/92 p-3.5 shadow-widget transition hover:-translate-y-0.5 hover:shadow-float",
            t.ai ? "border-gold/30 hover:border-gold" : "border-line/80 hover:border-cyan/60",
          )}
        >
          <span
            className={clsx(
              "grid size-10 shrink-0 place-items-center rounded-xl",
              t.ai ? "bg-gold-soft text-gold" : "bg-cyan-soft text-cyan",
            )}
          >
            <t.icon className="size-5" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="eyebrow block truncate text-[10px]">{t.label}</span>
            <span className="block font-display text-[19px] leading-tight font-medium text-fg tabular-nums">
              {t.value}
            </span>
            <span className="block truncate text-[11.5px] text-muted">{t.sub}</span>
          </span>
        </Link>
      ))}
    </div>
  );
}

function RecentJobs() {
  const { data, isLoading } = useJobs();
  const jobs = (data ?? []).slice(0, 6);
  return (
    <Panel
      title="Recent jobs"
      eyebrow="Activity"
      actions={
        <Link to="/jobs" className="flex items-center gap-1 text-[12px] text-cyan hover:underline">
          All jobs <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      }
    >
      {isLoading ? (
        <p className="text-[13px] text-muted">Loading…</p>
      ) : jobs.length === 0 ? (
        <p className="text-[13px] text-muted">
          Nothing has run yet. Jobs you start in any workspace appear here with live progress.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {jobs.map((job) => (
            <li key={job.id} className="flex items-center gap-3 py-2">
              <JobStateChip state={job.state} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] text-fg">{job.title}</div>
                <div className="truncate text-[11.5px] text-muted">{job.message}</div>
              </div>
              <span className="shrink-0 text-[11.5px] text-muted">{relativeTime(job.created_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function WorkspaceCards({ legacy }: { legacy: boolean }) {
  const workspaces = visibleWorkspaces(legacy);
  return (
    <section aria-labelledby="ws-heading" className="grid gap-2.5">
      <h2 id="ws-heading" className="eyebrow">
        Workspaces
      </h2>
      <div
        className={clsx(
          "grid grid-cols-1 gap-3 sm:grid-cols-2",
          workspaces.length > 3 ? "xl:grid-cols-5" : "xl:grid-cols-3",
        )}
      >
        {workspaces.map((w) => (
          <Link
            key={w.id}
            to={w.path}
            className="group grid min-w-0 gap-2 rounded-2xl border border-line/80 bg-panel/92 p-4 shadow-widget transition hover:-translate-y-0.5 hover:border-line-2 hover:shadow-float"
          >
            <div className="flex items-center justify-between">
              <span
                className={clsx(
                  "grid size-9 place-items-center rounded-[10px]",
                  w.ai ? "bg-gold-soft text-gold" : "bg-cyan-soft text-cyan",
                )}
              >
                <w.icon className="size-[18px]" />
              </span>
              {isAvailable(w) ? (
                <Chip tone="ok" icon={<CheckCircle2 />}>
                  Ready
                </Chip>
              ) : (
                <Chip>Phase {w.phase}</Chip>
              )}
            </div>
            <h3 className="font-display text-[15px] font-medium text-fg">{w.label}</h3>
            <p className="text-[12.5px] text-fg-2">{w.summary}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function OverviewPage() {
  const { data: system } = useSystem();
  const live = useEventsStore((s) => s.status === "open");
  const issues = attentionCount(system, live);
  const legacy = system?.legacy_workspaces ?? true;
  return (
    <div className="h-full min-h-0 overflow-y-auto max-md:h-auto max-md:overflow-visible">
      <div className="mx-auto grid max-w-[1440px] gap-4 p-4 md:p-5">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line/80 bg-panel/92 px-4 py-3.5 shadow-widget backdrop-blur-md">
          <div>
            <div className="eyebrow mb-0.5">SIQE Studio {system ? `v${system.version}` : ""}</div>
            <h2 className="flex items-center gap-2.5 font-display text-[21px] font-medium text-fg md:text-[23px]">
              <AttentionIcon count={issues} />
              {!system
                ? "Connecting…"
                : issues === 0
                  ? "Everything is running"
                  : `${issues} ${issues === 1 ? "thing needs" : "things need"} attention`}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/ai-lab">
              <Button size="sm" variant="ai" icon={<Sparkles />}>
                Open AI Lab
              </Button>
            </Link>
            <Link to="/flows">
              <Button size="sm" variant="primary" icon={<Plus />}>
                Flows hub
              </Button>
            </Link>
            <Link to="/forge">
              <Button size="sm" variant="ghost" icon={<ForgeIcon className="size-3.5" />}>
                Forge hub
              </Button>
            </Link>
            <Link to="/datasets">
              <Button size="sm" variant="ghost" icon={<Database />}>
                Datasets
              </Button>
            </Link>
          </div>
        </header>

        <KpiBar />

        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-3">
          <GpuPanel system={system} />
          <ResourcesPanel system={system} />
          <ServicesPanel system={system} />
        </div>

        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
          <SelfTestPanel />
          <RecentJobs />
        </div>

        <WorkspaceCards legacy={legacy} />
      </div>
    </div>
  );
}
