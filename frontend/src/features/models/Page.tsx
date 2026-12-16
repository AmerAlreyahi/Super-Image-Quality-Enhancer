import { useState } from "react";
import { getCollectionView, isSidePanelOpen, type PrefsView, usePrefs } from "@/lib/prefs";
import { Button, Icon, PageHeader, Panel, SearchField, Segmented, SidePanel, StatusChip, Tag } from "@/ui";

export function ModelsPage() {
  const sideOpen = usePrefs((s) => isSidePanelOpen(s.sidePanel, "models"));
  const toggleSidePanel = usePrefs((s) => s.toggleSidePanel);
  const setSidePanel = usePrefs((s) => s.setSidePanel);
  const viewMode = usePrefs((s) => getCollectionView(s.view, "models", "grid"));
  const setView = usePrefs((s) => s.setView);
  const setMobileNavOpen = usePrefs((s) => s.setMobileNavOpen);

  const [query, setQuery] = useState("");

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <PageHeader
        title="Models"
        subtitle="Catalog & ONNX imports"
        onOpenMobileNav={() => setMobileNavOpen(true)}
        sidePanelOpen={sideOpen}
        onToggleSidePanel={() => toggleSidePanel("models")}
        trailing={
          <div className="flex items-center gap-2">
            <SearchField
              size="sm"
              aria-label="Filter models"
              placeholder="Filter models…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <Segmented
              aria-label="Models view mode"
              size="sm"
              value={viewMode}
              onChange={(v: PrefsView) => setView("models", v)}
              options={[
                { value: "table", label: "Table" },
                { value: "grid", label: "Grid" },
                { value: "board", label: "Board" },
              ]}
            />
            <Button size="sm" variant="ai" icon={<Icon name="models" size={14} />}>
              Import ONNX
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
        <Panel title="Catalog" subtitle={`Viewing as ${viewMode}`}>
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <Tag tone="gold">Commercial-safe</Tag>
              <StatusChip status="ready" label="Verified weights" />
            </div>
            <p className="m-0 text-sm text-fg-3">
              Model catalog downloads, checksum status, and custom ONNX uploads wire into /api/models in F3.
            </p>
          </div>
        </Panel>

        <SidePanel
          open={sideOpen}
          onClose={() => setSidePanel("models", false)}
          title="Model details"
          subtitle="Checksum & license"
        >
          <p className="m-0 text-sm text-fg-2">
            Select a model to view its task, scale factor, disk footprint, and license terms.
          </p>
        </SidePanel>
      </div>
    </div>
  );
}
