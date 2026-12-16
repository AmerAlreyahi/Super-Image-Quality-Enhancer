import { useState } from "react";
import { isSidePanelOpen, type PrefsTheme, usePrefs } from "@/lib/prefs";
import {
  AppShell,
  BoardColumn,
  BrandMark,
  Button,
  Checkbox,
  Collection,
  type CollectionViewMode,
  CompareViewer,
  DataTable,
  EmptyState,
  EraseOverlay,
  type EraseStroke,
  GridCard,
  Icon,
  IconButton,
  KpiTile,
  ListRow,
  Meter,
  Modal,
  PageHeader,
  Panel,
  PathField,
  SearchField,
  Segmented,
  Select,
  SettingRow,
  SettingsGroup,
  Sidebar,
  SidePanel,
  Slider,
  Sparkline,
  STATUS_MAP,
  StatusChip,
  type StatusKey,
  Stepper,
  Switch,
  Tag,
  Thumbnail,
  ViewSwitcher,
} from "@/ui";

const STATUS_KEYS = Object.keys(STATUS_MAP) as StatusKey[];

const SAMPLE_BEFORE_URL =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100"><rect width="160" height="100" fill="darkslategray"/><circle cx="112" cy="34" r="14" fill="burlywood"/><path d="M0 70 L40 48 L76 64 L112 40 L160 66 L160 100 L0 100Z" fill="slategray"/></svg>';
const SAMPLE_AFTER_URL =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100"><rect width="160" height="100" fill="midnightblue"/><circle cx="112" cy="34" r="14" fill="wheat"/><path d="M0 70 L40 48 L76 64 L112 40 L160 66 L160 100 L0 100Z" fill="steelblue"/></svg>';

interface SampleKitItem {
  id: string;
  name: string;
  task: string;
  status: StatusKey;
  group: string;
}

const SAMPLE_ITEMS: readonly SampleKitItem[] = [
  { id: "sample-1", name: "harbour-dusk_x4.png", task: "Upscale ×4", status: "running", group: "running" },
  { id: "sample-2", name: "lake-morning_x4.png", task: "Upscale ×4", status: "finished", group: "done" },
  { id: "sample-3", name: "grandma-1962.png", task: "Restore faces", status: "waiting", group: "waiting" },
];

export function KitPage() {
  const theme = usePrefs((s) => s.theme);
  const setTheme = usePrefs((s) => s.setTheme);
  const sideOpen = usePrefs((s) => isSidePanelOpen(s.sidePanel, "kit"));
  const toggleSidePanel = usePrefs((s) => s.toggleSidePanel);
  const setSidePanel = usePrefs((s) => s.setSidePanel);
  const setMobileNavOpen = usePrefs((s) => s.setMobileNavOpen);

  const [searchValue, setSearchValue] = useState("");
  const [selectValue, setSelectValue] = useState("7 days");
  const [pathValue, setPathValue] = useState("/output");
  const [switchOn, setSwitchOn] = useState(true);
  const [checkboxOn, setCheckboxOn] = useState(true);
  const [segValue, setSegValue] = useState("table");
  const [collectionView, setCollectionView] = useState<CollectionViewMode>("table");
  const [selectedItemId, setSelectedItemId] = useState<string>("sample-1");
  const [sliderValue, setSliderValue] = useState(12);
  const [stepValue, setStepValue] = useState(2);
  const [previewCollapsed, setPreviewCollapsed] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [strokes, setStrokes] = useState<EraseStroke[]>([
    {
      radius: 0.03,
      points: [
        [0.25, 0.35],
        [0.45, 0.4],
      ],
    },
  ]);

  const themeToggleValue: "dark" | "light" = theme === "light" ? "light" : "dark";

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <PageHeader
        title="Shared components"
        subtitle="frontend/src/ui · Ground Station kit"
        onOpenMobileNav={() => setMobileNavOpen(true)}
        sidePanelOpen={sideOpen}
        onToggleSidePanel={() => toggleSidePanel("kit")}
        trailing={
          <Segmented
            aria-label="Kit theme"
            size="sm"
            value={themeToggleValue}
            onChange={(next: PrefsTheme) => setTheme(next)}
            options={[
              { value: "dark", label: "Dark" },
              { value: "light", label: "Light" },
            ]}
          />
        }
      />

      <div
        className={
          sideOpen
            ? "flex-1 min-h-0 p-4 grid grid-cols-[minmax(0,1fr)_20rem] max-lg:grid-cols-1 gap-4 overflow-hidden"
            : "flex-1 min-h-0 p-4 grid grid-cols-[minmax(0,1fr)] gap-4 overflow-hidden"
        }
      >
        <div className="min-h-0 overflow-y-auto pr-1 flex flex-col gap-6">
          <section className="flex flex-col gap-3">
            <h2 className="m-0 font-mono text-xs tracking-widest uppercase text-fg-3">Actions and inputs</h2>
            <div className="grid grid-cols-3 max-xl:grid-cols-2 max-md:grid-cols-1 gap-4">
              <Panel title="Button" subtitle="ui/Button.tsx" scrollable={false}>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="primary">Primary</Button>
                  <Button variant="secondary">Secondary</Button>
                  <Button variant="ghost">Ghost</Button>
                  <Button variant="ai" icon={<Icon name="sparkles" size={14} />}>
                    AI action
                  </Button>
                  <Button variant="warn">Warn</Button>
                  <Button size="sm" loading>
                    Saving
                  </Button>
                  <Button disabled>Disabled</Button>
                </div>
              </Panel>

              <Panel title="IconButton" subtitle="ui/IconButton.tsx" scrollable={false}>
                <div className="flex flex-wrap items-center gap-2">
                  <IconButton variant="ghost" size="sm" aria-label="Close panel preview">
                    <Icon name="close" size={14} />
                  </IconButton>
                  <IconButton variant="raised" size="md" aria-label="Side panel preview">
                    <Icon name="side-panel" size={16} />
                  </IconButton>
                  <IconButton variant="raised" size="md" pressed aria-label="Active side panel preview">
                    <Icon name="side-panel" size={16} />
                  </IconButton>
                  <IconButton variant="ghost" size="md" disabled aria-label="Disabled icon button preview">
                    <Icon name="settings" size={16} />
                  </IconButton>
                </div>
              </Panel>

              <Panel title="Fields" subtitle="ui/fields/*" scrollable={false}>
                <div className="flex flex-col gap-2.5">
                  <SearchField
                    aria-label="Kit sample search"
                    placeholder="Search…"
                    shortcut="Ctrl K"
                    value={searchValue}
                    onChange={(e) => setSearchValue(e.target.value)}
                  />
                  <Select
                    aria-label="Kit sample retention"
                    value={selectValue}
                    onChange={(e) => setSelectValue(e.target.value)}
                    options={["1 day", "7 days", "30 days", "Forever"]}
                  />
                  <PathField
                    aria-label="Kit sample output path"
                    value={pathValue}
                    onChange={setPathValue}
                    onBrowse={() => {}}
                  />
                </div>
              </Panel>

              <Panel title="Controls & Checkbox" subtitle="ui/controls/*" scrollable={false}>
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <Switch checked={switchOn} onChange={setSwitchOn} aria-label="Kit sample switch" />
                    <Checkbox
                      checked={checkboxOn}
                      onChange={setCheckboxOn}
                      label="Remove GPS"
                      aria-label="Remove GPS"
                    />
                    <Stepper
                      value={stepValue}
                      onChange={setStepValue}
                      min={1}
                      max={6}
                      aria-label="Kit sample stepper"
                    />
                  </div>
                  <Segmented
                    aria-label="Kit sample view switcher"
                    value={segValue}
                    onChange={setSegValue}
                    options={[
                      { value: "table", label: "Table" },
                      { value: "list", label: "List" },
                      { value: "grid", label: "Grid" },
                      { value: "board", label: "Board" },
                    ]}
                  />
                  <Slider
                    aria-label="Kit sample slider"
                    value={sliderValue}
                    min={1}
                    max={60}
                    unit="min"
                    onChange={setSliderValue}
                  />
                </div>
              </Panel>

              <Panel
                title="ViewSwitcher & EmptyState"
                subtitle="ui/ViewSwitcher & EmptyState"
                scrollable={false}
              >
                <div className="flex flex-col gap-3">
                  <ViewSwitcher
                    aria-label="Kit collection view switcher"
                    value={collectionView}
                    onChange={setCollectionView}
                  />
                  <EmptyState
                    icon="image"
                    title="No items"
                    description="Empty state slot."
                    action={
                      <Button size="sm" variant="secondary">
                        Upload
                      </Button>
                    }
                  />
                </div>
              </Panel>

              <Panel title="Brand, Icons & Modal" subtitle="ui/icons & Modal" scrollable={false}>
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <BrandMark size={28} />
                    <Icon name="home" size={18} />
                    <Icon name="enhance" size={18} className="text-gold" />
                    <Icon name="flows" size={18} />
                    <Icon name="designer" size={18} className="text-gold" />
                    <Icon name="training" size={18} />
                    <Icon name="datasets" size={18} />
                    <Icon name="models" size={18} />
                  </div>
                  <div>
                    <Button variant="secondary" onClick={() => setModalOpen(true)}>
                      Open sample modal
                    </Button>
                  </div>
                </div>
              </Panel>
            </div>
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="m-0 font-mono text-xs tracking-widest uppercase text-fg-3">Status and data</h2>
            <div className="grid grid-cols-3 max-xl:grid-cols-2 max-md:grid-cols-1 gap-4">
              <Panel title="StatusChip & Tag" subtitle="ui/StatusChip & Tag" scrollable={false}>
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap gap-2">
                    {STATUS_KEYS.map((key) => (
                      <StatusChip key={key} status={key} />
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Tag tone="neutral">Neutral</Tag>
                    <Tag tone="gold">AI model</Tag>
                    <Tag tone="good">Up to date</Tag>
                    <Tag tone="warn">Restart</Tag>
                    <Tag tone="bad">Blocked</Tag>
                  </div>
                </div>
              </Panel>

              <Panel title="Meter & Sparkline" subtitle="ui/data/*" scrollable={false}>
                <div className="flex items-center gap-4">
                  <div className="flex-1 flex flex-col gap-2">
                    <Meter value={62} tone="gold" aria-label="GPU memory meter" />
                    <Meter value={84} tone="good" aria-label="Completion meter" />
                    <Sparkline points={[0.2, 0.4, 0.35, 0.7, 0.9]} />
                  </div>
                  <Meter orientation="vertical" value={45} tone="gold" aria-label="Vertical GPU meter" />
                </div>
              </Panel>

              <KpiTile
                label="Jobs today"
                value={18}
                unit="jobs"
                note="16 finished · 2 failed"
                points={[0.2, 0.35, 0.3, 0.5, 0.45, 0.7, 0.9]}
              />

              <Panel title="Thumbnail" subtitle="ui/data/Thumbnail.tsx" scrollable={false}>
                <div className="grid grid-cols-2 gap-3">
                  <Thumbnail src={SAMPLE_AFTER_URL} alt="Sample preview thumbnail" aspect="16/10" />
                  <Thumbnail alt="Fallback thumbnail" aspect="16/10" />
                </div>
              </Panel>
            </div>
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="m-0 font-mono text-xs tracking-widest uppercase text-fg-3">Collections</h2>
            <Panel
              title="Collection"
              subtitle="ui/collection/*"
              actions={
                <ViewSwitcher
                  aria-label="Collection demo view"
                  value={collectionView}
                  onChange={setCollectionView}
                />
              }
              padding="none"
              scrollable={false}
            >
              <Collection
                view={collectionView}
                items={SAMPLE_ITEMS}
                getKey={(item) => item.id}
                selectedKey={selectedItemId}
                onSelect={(item) => setSelectedItemId(item.id)}
                columns={[
                  { key: "name", header: "Result", render: (item) => item.name },
                  { key: "task", header: "Task", render: (item) => item.task },
                  { key: "status", header: "Status", render: (item) => <StatusChip status={item.status} /> },
                ]}
                renderListRow={(item, selected) => (
                  <ListRow
                    selected={selected}
                    onClick={() => setSelectedItemId(item.id)}
                    leading={
                      <div className="w-12 flex-none">
                        <Thumbnail src={SAMPLE_AFTER_URL} alt={item.name} aspect="3/2" />
                      </div>
                    }
                    title={item.name}
                    subtitle={item.task}
                    trailing={<StatusChip status={item.status} />}
                  />
                )}
                renderGridCard={(item, selected) => (
                  <GridCard
                    selected={selected}
                    onClick={() => setSelectedItemId(item.id)}
                    thumbnail={<Thumbnail src={SAMPLE_AFTER_URL} alt={item.name} aspect="16/10" />}
                    title={item.name}
                    subtitle={item.task}
                    footer={<StatusChip status={item.status} />}
                  />
                )}
                boardColumns={[
                  { key: "waiting", status: "waiting", label: "Waiting" },
                  { key: "running", status: "running", label: "Running" },
                  { key: "done", status: "finished", label: "Finished" },
                ]}
                getBoardGroup={(item) => item.group}
              />
            </Panel>

            <div className="grid grid-cols-3 max-lg:grid-cols-1 gap-4">
              <Panel
                title="DataTable"
                subtitle="ui/collection/DataTable.tsx"
                padding="none"
                scrollable={false}
              >
                <DataTable
                  aria-label="Sample data table"
                  items={SAMPLE_ITEMS.slice(0, 2)}
                  getKey={(item) => item.id}
                  selectedKey={selectedItemId}
                  onSelect={(item) => setSelectedItemId(item.id)}
                  columns={[
                    { key: "name", header: "Name", render: (item) => item.name },
                    {
                      key: "status",
                      header: "Status",
                      render: (item) => <StatusChip status={item.status} />,
                    },
                  ]}
                />
              </Panel>

              <Panel title="ListRow & GridCard" subtitle="ui/collection/*" scrollable={false}>
                <div className="flex flex-col gap-3">
                  <ListRow
                    title="harbour-dusk_x4.png"
                    subtitle="Upscale ×4"
                    trailing={<StatusChip status="running" />}
                  />
                  <GridCard
                    title="lake-morning_x4.png"
                    subtitle="Upscale ×4"
                    footer={<StatusChip status="finished" />}
                  />
                </div>
              </Panel>

              <BoardColumn status="running" label="BoardColumn" count={1}>
                <GridCard title="harbour-dusk_x4.png" subtitle="Upscale ×4" />
              </BoardColumn>
            </div>
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="m-0 font-mono text-xs tracking-widest uppercase text-fg-3">
              Media compare &amp; erase
            </h2>
            <div className="grid grid-cols-2 max-lg:grid-cols-1 gap-4">
              <Panel
                title="CompareViewer"
                subtitle="ui/media/CompareViewer.tsx"
                padding="none"
                scrollable={false}
              >
                <div className="h-72 flex flex-col">
                  <CompareViewer
                    beforeUrl={SAMPLE_BEFORE_URL}
                    afterUrl={SAMPLE_AFTER_URL}
                    afterLabel="Result ×4"
                    filmstrip={[
                      { id: "f-1", name: "harbour-dusk.jpg", src: SAMPLE_BEFORE_URL, selected: true },
                      { id: "f-2", name: "lake-morning.jpg", src: SAMPLE_AFTER_URL },
                    ]}
                  />
                </div>
              </Panel>

              <Panel
                title="EraseOverlay"
                subtitle="ui/media/EraseOverlay.tsx"
                padding="none"
                scrollable={false}
              >
                <div className="relative h-72 bg-sunk">
                  <EraseOverlay
                    aspectWidth={16}
                    aspectHeight={10}
                    strokes={strokes}
                    brushRadius={0.03}
                    onAddStroke={(s) => setStrokes((prev) => [...prev, s])}
                    onUndo={() => setStrokes((prev) => prev.slice(0, -1))}
                    onClear={() => setStrokes([])}
                  />
                </div>
              </Panel>
            </div>
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="m-0 font-mono text-xs tracking-widest uppercase text-fg-3">
              Layout &amp; Settings
            </h2>
            <div className="grid grid-cols-2 max-lg:grid-cols-1 gap-4">
              <SettingsGroup
                title="SettingsGroup · SettingRow"
                rows={[
                  {
                    id: "kit-toggle",
                    type: "toggle",
                    label: "Keep running in the tray",
                    help: "Closing the window does not stop jobs",
                    value: switchOn,
                    onChange: setSwitchOn,
                  },
                  {
                    id: "kit-step",
                    type: "step",
                    label: "Models kept ready",
                    help: "More is faster when switching models",
                    value: stepValue,
                    min: 1,
                    max: 6,
                    onChange: setStepValue,
                  },
                ]}
              >
                <SettingRow
                  bordered
                  row={{
                    id: "kit-info",
                    type: "info",
                    label: "Integration API",
                    value: "/api/v1",
                    tone: "good",
                  }}
                />
              </SettingsGroup>

              <Panel title="AppShell · Sidebar preview" subtitle="ui/layout/*" scrollable={false}>
                <AppShell
                  className="h-52! w-full! rounded-[var(--radius-control)] border border-line"
                  sidebar={
                    <Sidebar
                      collapsed={previewCollapsed}
                      onToggleCollapse={() => setPreviewCollapsed((c) => !c)}
                      activeId="home"
                      groups={[
                        {
                          label: "Work",
                          items: [{ id: "home", label: "Home", href: "/", icon: "home" }],
                        },
                      ]}
                      onNavigate={() => {}}
                      onOpenSettings={() => {}}
                    />
                  }
                >
                  <div className="p-3 text-xs text-fg-2">Bounded AppShell + Sidebar composition</div>
                </AppShell>
              </Panel>
            </div>
          </section>
        </div>

        <SidePanel
          open={sideOpen}
          onClose={() => setSidePanel("kit", false)}
          title="Kit notes"
          subtitle="Rule of two"
        >
          <p className="m-0 text-sm text-fg-2">
            Every primitive in the kit lives in one file under frontend/src/ui and exposes all visual states
            in both dark and light themes.
          </p>
        </SidePanel>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} aria-label="Sample kit modal">
        <div className="p-5 flex flex-col gap-3 max-w-sm">
          <h3 className="m-0 font-serif text-xl font-normal text-fg">Sample modal dialog</h3>
          <p className="m-0 text-sm text-fg-2">
            Built on native dialog with focus trap, Escape handling, backdrop dismiss, and focus restoration.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="primary" onClick={() => setModalOpen(false)}>
              Close modal
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
