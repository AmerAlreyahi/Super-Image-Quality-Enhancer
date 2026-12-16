import { useState } from "react";
import { isSidePanelOpen, usePrefs } from "@/lib/prefs";
import { Button, Icon, PageHeader, Panel, Segmented, SidePanel, Switch } from "@/ui";

export function DatasetsPage() {
  const sideOpen = usePrefs((s) => isSidePanelOpen(s.sidePanel, "datasets"));
  const toggleSidePanel = usePrefs((s) => s.toggleSidePanel);
  const setSidePanel = usePrefs((s) => s.setSidePanel);
  const setMobileNavOpen = usePrefs((s) => s.setMobileNavOpen);

  const [previewMode, setPreviewMode] = useState("clean");
  const [applyDegradation, setApplyDegradation] = useState(true);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <PageHeader
        title="Datasets"
        subtitle="Clean crops & degradation chains"
        onOpenMobileNav={() => setMobileNavOpen(true)}
        sidePanelOpen={sideOpen}
        onToggleSidePanel={() => toggleSidePanel("datasets")}
        trailing={
          <div className="flex items-center gap-2">
            <Segmented
              aria-label="Crop preview mode"
              size="sm"
              value={previewMode}
              onChange={setPreviewMode}
              options={[
                { value: "clean", label: "Clean" },
                { value: "degraded", label: "As model sees it" },
              ]}
            />
            <Button size="sm" variant="primary" icon={<Icon name="datasets" size={14} />}>
              New dataset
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
        <Panel title="Crop grid" subtitle={previewMode === "clean" ? "Reference targets" : "Degraded inputs"}>
          <p className="m-0 text-sm text-fg-3">
            Select or create a dataset from a local folder or .zip archive to preview paired crops in F3.
          </p>
        </Panel>

        <SidePanel
          open={sideOpen}
          onClose={() => setSidePanel("datasets", false)}
          title="Damage settings"
          subtitle="Degradation pipeline"
        >
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-fg">Simulate JPEG &amp; blur</span>
              <Switch
                checked={applyDegradation}
                onChange={setApplyDegradation}
                aria-label="Simulate JPEG and blur"
              />
            </div>
            <p className="m-0 text-xs text-fg-3">
              Blur, noise, downscale, and compression controls connect to /api/forge/datasets in F3.
            </p>
          </div>
        </SidePanel>
      </div>
    </div>
  );
}
