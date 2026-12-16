import { isSidePanelOpen, usePrefs } from "@/lib/prefs";
import { Button, Icon, PageHeader, Panel, SidePanel, Tag } from "@/ui";

export function FlowsPage() {
  const sideOpen = usePrefs((s) => isSidePanelOpen(s.sidePanel, "flows"));
  const toggleSidePanel = usePrefs((s) => s.toggleSidePanel);
  const setSidePanel = usePrefs((s) => s.setSidePanel);
  const setMobileNavOpen = usePrefs((s) => s.setMobileNavOpen);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <PageHeader
        title="Flows"
        subtitle="Batch automation canvas"
        onOpenMobileNav={() => setMobileNavOpen(true)}
        sidePanelOpen={sideOpen}
        onToggleSidePanel={() => toggleSidePanel("flows")}
        trailing={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary">
              Dry run
            </Button>
            <Button size="sm" variant="primary" icon={<Icon name="flows" size={14} />}>
              Run flow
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
        <Panel scrollable={false} bodyClassName="dot-grid grid place-items-center bg-sunk">
          <div className="flex flex-col items-center gap-2 text-center max-w-md p-6 rounded-[var(--radius-card)] bg-panel border border-line">
            <Tag tone="neutral">React Flow canvas</Tag>
            <h2 className="m-0 font-serif text-2xl font-normal text-fg">Visual flow builder</h2>
            <p className="m-0 text-sm text-fg-2">
              Full-bleed node editor for chaining edits, AI models, If branches, and exports arrives in F2.
            </p>
          </div>
        </Panel>

        <SidePanel
          open={sideOpen}
          onClose={() => setSidePanel("flows", false)}
          title="Block inspector"
          subtitle="Node properties"
        >
          <p className="m-0 text-sm text-fg-2">
            Select a flow block on the canvas to inspect its parameters and port connections.
          </p>
        </SidePanel>
      </div>
    </div>
  );
}
