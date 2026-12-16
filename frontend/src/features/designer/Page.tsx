import { isSidePanelOpen, usePrefs } from "@/lib/prefs";
import { Button, Icon, PageHeader, Panel, SidePanel, StatusChip, Tag } from "@/ui";

export function DesignerPage() {
  const sideOpen = usePrefs((s) => isSidePanelOpen(s.sidePanel, "designer"));
  const toggleSidePanel = usePrefs((s) => s.toggleSidePanel);
  const setSidePanel = usePrefs((s) => s.setSidePanel);
  const setMobileNavOpen = usePrefs((s) => s.setMobileNavOpen);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <PageHeader
        title="Model designer"
        subtitle="Forge architecture canvas"
        onOpenMobileNav={() => setMobileNavOpen(true)}
        sidePanelOpen={sideOpen}
        onToggleSidePanel={() => toggleSidePanel("designer")}
        trailing={
          <div className="flex items-center gap-2">
            <StatusChip status="ready" label="Shape check ready" />
            <Button size="sm" variant="ai" icon={<Icon name="designer" size={14} />}>
              Check graph
            </Button>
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
        <Panel scrollable={false} bodyClassName="dot-grid grid place-items-center bg-sunk">
          <div className="flex flex-col items-center gap-2.5 text-center max-w-md p-6 rounded-[var(--radius-card)] bg-panel border border-line">
            <Tag tone="gold">Forge · PyTorch graph</Tag>
            <h2 className="m-0 font-serif text-2xl font-normal text-fg">Architecture node canvas</h2>
            <p className="m-0 text-sm text-fg-2">
              Live tensor shape inference, skip connections, and generated PyTorch code arrive in F2.
            </p>
          </div>
        </Panel>

        <SidePanel
          open={sideOpen}
          onClose={() => setSidePanel("designer", false)}
          title="Layer inspector"
          subtitle="Shapes & parameters"
        >
          <p className="m-0 text-sm text-fg-2">
            Select a layer node to adjust channels, kernel size, and inspect output tensor dimensions.
          </p>
        </SidePanel>
      </div>
    </div>
  );
}
