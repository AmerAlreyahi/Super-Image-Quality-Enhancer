import { isSidePanelOpen, usePrefs } from "@/lib/prefs";
import { Button, Icon, Meter, PageHeader, Panel, SidePanel, StatusChip } from "@/ui";

export function TrainingPage() {
  const sideOpen = usePrefs((s) => isSidePanelOpen(s.sidePanel, "training"));
  const toggleSidePanel = usePrefs((s) => s.toggleSidePanel);
  const setSidePanel = usePrefs((s) => s.setSidePanel);
  const setMobileNavOpen = usePrefs((s) => s.setMobileNavOpen);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <PageHeader
        title="Training"
        subtitle="Forge training runs"
        onOpenMobileNav={() => setMobileNavOpen(true)}
        sidePanelOpen={sideOpen}
        onToggleSidePanel={() => toggleSidePanel("training")}
        trailing={
          <div className="flex items-center gap-2">
            <StatusChip status="waiting" label="No active run" />
            <Button size="sm" variant="ai" icon={<Icon name="training" size={14} />}>
              Start training
            </Button>
          </div>
        }
      />

      <div
        className={
          sideOpen
            ? "flex-1 min-h-0 p-4 grid grid-cols-[minmax(0,1fr)_20rem] max-lg:grid-cols-1 gap-4 overflow-hidden"
            : "flex-1 min-h-0 p-4 grid grid-cols-[minmax(0,1fr)] gap-4 overflow-hidden"
        }
      >
        <div className="min-h-0 flex flex-col gap-4 overflow-hidden">
          <section aria-label="Training metrics" className="grid grid-cols-3 max-md:grid-cols-1 gap-3.5">
            <Panel scrollable={false} padding="sm">
              <span className="text-xs text-fg-2">Epoch</span>
              <div className="font-serif text-3xl text-fg tabular-nums">—</div>
              <Meter value={0} tone="gold" aria-label="Epoch progress" />
            </Panel>
            <Panel scrollable={false} padding="sm">
              <span className="text-xs text-fg-2">Validation PSNR</span>
              <div className="font-serif text-3xl text-fg tabular-nums">—</div>
              <span className="text-xs text-fg-3">Best checkpoint</span>
            </Panel>
            <Panel scrollable={false} padding="sm">
              <span className="text-xs text-fg-2">Samples</span>
              <div className="font-serif text-3xl text-fg tabular-nums">0</div>
              <span className="text-xs text-fg-3">Preview snapshots</span>
            </Panel>
          </section>

          <Panel title="Quality chart" subtitle="PSNR & loss" className="flex-1">
            <p className="m-0 text-sm text-fg-3">
              Start a Forge training run from a model and dataset to stream live charts and checkpoints in F3.
            </p>
          </Panel>
        </div>

        <SidePanel
          open={sideOpen}
          onClose={() => setSidePanel("training", false)}
          title="Event log"
          subtitle="Run output"
        >
          <p className="m-0 text-sm text-fg-2">
            Training events and checkpoint saves appear here in real time.
          </p>
        </SidePanel>
      </div>
    </div>
  );
}
