import { useState } from "react";
import { isSidePanelOpen, usePrefs } from "@/lib/prefs";
import { Button, Icon, PageHeader, Panel, Segmented, SidePanel, Slider, Tag } from "@/ui";

const TASKS = [
  "Upscale",
  "Restore faces",
  "Remove background",
  "Erase objects",
  "Denoise",
  "Colorize",
] as const;

export function EnhancePage() {
  const sideOpen = usePrefs((s) => isSidePanelOpen(s.sidePanel, "enhance"));
  const toggleSidePanel = usePrefs((s) => s.toggleSidePanel);
  const setSidePanel = usePrefs((s) => s.setSidePanel);
  const setMobileNavOpen = usePrefs((s) => s.setMobileNavOpen);

  const [selectedTask, setSelectedTask] = useState<(typeof TASKS)[number]>("Upscale");
  const [compareMode, setCompareMode] = useState("split");
  const [scale, setScale] = useState(4);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <PageHeader
        title="Enhance"
        subtitle="Single-image AI studio"
        onOpenMobileNav={() => setMobileNavOpen(true)}
        sidePanelOpen={sideOpen}
        onToggleSidePanel={() => toggleSidePanel("enhance")}
        trailing={
          <Segmented
            aria-label="Compare mode"
            size="sm"
            value={compareMode}
            onChange={setCompareMode}
            options={[
              { value: "split", label: "Split" },
              { value: "side", label: "Side by side" },
              { value: "diff", label: "What changed" },
            ]}
          />
        }
      />

      <div
        className={
          sideOpen
            ? "flex-1 min-h-0 p-4 grid grid-cols-[minmax(0,1fr)_21rem] max-lg:grid-cols-1 gap-4 overflow-hidden"
            : "flex-1 min-h-0 p-4 grid grid-cols-[minmax(0,1fr)] gap-4 overflow-hidden"
        }
      >
        <div className="min-h-0 flex flex-col gap-3 overflow-hidden">
          <div className="flex-none flex flex-wrap items-center gap-2">
            {TASKS.map((task) => (
              <Button
                key={task}
                size="sm"
                variant={selectedTask === task ? "ai" : "secondary"}
                onClick={() => setSelectedTask(task)}
              >
                {task}
              </Button>
            ))}
          </div>

          <Panel className="flex-1" bodyClassName="grid place-items-center bg-sunk">
            <div className="flex flex-col items-center gap-3 text-center max-w-sm">
              <span className="grid place-items-center size-12 rounded-[var(--radius-card)] bg-gold-soft text-gold">
                <Icon name="enhance" size={22} />
              </span>
              <h2 className="m-0 font-serif text-2xl font-normal text-fg">
                Drop an image to {selectedTask.toLowerCase()}
              </h2>
              <p className="m-0 text-sm text-fg-2">
                Full-resolution tiled inference with split, side-by-side, and difference compare.
              </p>
              <Button variant="primary">Choose image</Button>
            </div>
          </Panel>
        </div>

        <SidePanel
          open={sideOpen}
          onClose={() => setSidePanel("enhance", false)}
          title="Options and plan"
          subtitle={selectedTask}
          footer={
            <Button variant="ai" className="w-full" icon={<Icon name="sparkles" size={14} />}>
              Run {selectedTask}
            </Button>
          }
        >
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <span className="text-sm text-fg-2">Mode</span>
              <Tag tone="gold">AI model</Tag>
            </div>
            <Slider aria-label="Scale factor" value={scale} min={2} max={4} unit="×" onChange={setScale} />
            <p className="m-0 text-xs text-fg-3">
              Memory plan and model selection connect here in F1 via /api/ai/plan.
            </p>
          </div>
        </SidePanel>
      </div>
    </div>
  );
}
