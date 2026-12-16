export type SettingsCategoryId =
  | "general"
  | "gpu"
  | "storage"
  | "access"
  | "apps"
  | "desktop"
  | "privacy"
  | "about";

export type SettingValue = boolean | number | string;

interface BaseSettingRow {
  id: string;
  label: string;
  help: string;
  restart?: boolean;
}

export interface ToggleSettingRow extends BaseSettingRow {
  type: "toggle";
  def: boolean;
}

export interface SelectSettingRow extends BaseSettingRow {
  type: "select";
  options: readonly string[];
  def: string;
}

export interface SegmentedSettingRow extends BaseSettingRow {
  type: "seg";
  opts: readonly string[];
  def: string;
}

export interface SliderSettingRow extends BaseSettingRow {
  type: "slider";
  def: number;
  min: number;
  max: number;
  unit: string;
}

export interface StepSettingRow extends BaseSettingRow {
  type: "step";
  def: number;
  min: number;
  max: number;
}

export interface PathSettingRow extends BaseSettingRow {
  type: "path";
  value: string;
  def: string;
}

export interface InfoSettingRow extends BaseSettingRow {
  type: "info";
  value: string;
  tone?: "good" | "warn" | "bad";
}

export interface ActionSettingRow extends BaseSettingRow {
  type: "action";
  button: string;
}

export type SettingRow =
  | ToggleSettingRow
  | SelectSettingRow
  | SegmentedSettingRow
  | SliderSettingRow
  | StepSettingRow
  | PathSettingRow
  | InfoSettingRow
  | ActionSettingRow;

export interface SettingGroup {
  title: string;
  rows: readonly SettingRow[];
}

export interface SettingCategory {
  id: SettingsCategoryId;
  label: string;
  sub: string;
  icon: SettingsCategoryId;
  groups: readonly SettingGroup[];
}

export const SETTINGS_CATEGORY_IDS: readonly SettingsCategoryId[] = [
  "general",
  "gpu",
  "storage",
  "access",
  "apps",
  "desktop",
  "privacy",
  "about",
];

export const SETTINGS_CATEGORIES: readonly SettingCategory[] = [
  {
    id: "general",
    label: "General",
    sub: "Look, start page, behaviour",
    icon: "general",
    groups: [
      {
        title: "Appearance",
        rows: [
          {
            id: "theme",
            type: "seg",
            label: "Theme",
            help: "",
            opts: ["Dark", "Light", "System"],
            def: "Dark",
          },
          {
            id: "density",
            type: "seg",
            label: "Spacing",
            help: "Roomy gives panels more air",
            opts: ["Roomy", "Compact"],
            def: "Roomy",
          },
          {
            id: "open",
            type: "select",
            label: "Open on",
            help: "The page you see first",
            options: ["Home", "Enhance", "Jobs and results"],
            def: "Home",
          },
        ],
      },
      {
        title: "Behaviour",
        rows: [
          {
            id: "views",
            type: "toggle",
            label: "Remember each page’s view",
            help: "Table, list, grid or board stays as you left it",
            def: true,
          },
          {
            id: "confirm",
            type: "toggle",
            label: "Ask before deleting",
            help: "Results, models and datasets",
            def: true,
          },
        ],
      },
    ],
  },
  {
    id: "gpu",
    label: "Performance",
    sub: "GPU, memory, speed",
    icon: "gpu",
    groups: [
      {
        title: "Graphics card",
        rows: [
          {
            id: "device",
            type: "select",
            label: "Run AI on",
            help: "SIQE found one NVIDIA card",
            options: ["NVIDIA RTX 3090 · 24 GB", "CPU only"],
            def: "NVIDIA RTX 3090 · 24 GB",
          },
          {
            id: "vram",
            type: "info",
            label: "GPU memory in use",
            help: "Real-ESRGAN x4plus is loaded",
            value: "6.1 of 24 GB",
          },
        ],
      },
      {
        title: "Speed and memory",
        rows: [
          {
            id: "idle",
            type: "slider",
            label: "Let the GPU rest after",
            help: "Frees GPU memory and about 1.5 GB of RAM",
            def: 10,
            min: 1,
            max: 60,
            unit: "min",
          },
          {
            id: "pool",
            type: "step",
            label: "Models kept ready",
            help: "More is faster when switching models",
            def: 2,
            min: 1,
            max: 6,
          },
          {
            id: "pause",
            type: "toggle",
            label: "Pause training for my jobs",
            help: "Forge saves a checkpoint and waits",
            def: true,
          },
        ],
      },
      {
        title: "Experimental",
        rows: [
          {
            id: "trt",
            type: "toggle",
            label: "TensorRT for ONNX models",
            help: "Faster on NVIDIA once built",
            def: false,
            restart: true,
          },
          {
            id: "compile",
            type: "toggle",
            label: "Compile PyTorch models",
            help: "Faster after a slow first run",
            def: false,
            restart: true,
          },
        ],
      },
    ],
  },
  {
    id: "storage",
    label: "Storage",
    sub: "Results, uploads, folders",
    icon: "storage",
    groups: [
      {
        title: "Results",
        rows: [
          {
            id: "keep",
            type: "seg",
            label: "Keep results for",
            help: "Your own folders are never touched",
            opts: ["1 day", "7 days", "30 days", "Forever"],
            def: "7 days",
          },
          {
            id: "used",
            type: "info",
            label: "Space used",
            help: "Results 2.4 GB · models 1.6 GB",
            value: "4.0 GB · 40 GB free",
          },
        ],
      },
      {
        title: "Files",
        rows: [
          {
            id: "upload",
            type: "select",
            label: "Largest upload",
            help: "Bigger files are refused before they upload",
            options: ["2 GB", "4 GB", "8 GB"],
            def: "2 GB",
          },
          {
            id: "outdir",
            type: "path",
            label: "Flows save results to",
            help: "",
            value: "/output",
            def: "/output",
          },
        ],
      },
    ],
  },
  {
    id: "access",
    label: "Access",
    sub: "Network and sign-in",
    icon: "access",
    groups: [
      {
        title: "Network",
        rows: [
          {
            id: "bind",
            type: "select",
            label: "Listen on",
            help: "For your home network, use Tailscale",
            options: ["This computer only", "My network"],
            def: "This computer only",
          },
          {
            id: "auth",
            type: "toggle",
            label: "Require a key for every request",
            help: "Leave on unless only this computer can reach it",
            def: true,
            restart: true,
          },
        ],
      },
    ],
  },
  {
    id: "apps",
    label: "Connected apps",
    sub: "Any app can use this server through the API",
    icon: "apps",
    groups: [
      {
        title: "Apps with access",
        rows: [
          {
            id: "k1",
            type: "action",
            label: "Nyra · photo library",
            help: "jobs, inputs, embeddings, analyze · last request 2 min ago",
            button: "Manage",
          },
          {
            id: "k2",
            type: "action",
            label: "Command line",
            help: "jobs, flows · used yesterday",
            button: "Manage",
          },
          {
            id: "k3",
            type: "action",
            label: "Backup script",
            help: "read only · never used",
            button: "Manage",
          },
          {
            id: "knew",
            type: "action",
            label: "Connect an app",
            help: "Creates a key and chooses what the app may do",
            button: "Connect",
          },
        ],
      },
      {
        title: "For developers",
        rows: [
          {
            id: "api",
            type: "info",
            label: "Integration API",
            help: "REST + live progress (SSE), versioned, additive changes only",
            value: "/api/v1",
          },
          {
            id: "docs",
            type: "action",
            label: "API reference",
            help: "OpenAPI document with examples",
            button: "Open",
          },
          {
            id: "hook",
            type: "action",
            label: "Notify my app when a job finishes",
            help: "A URL called on finish, signed with the app’s key",
            button: "Add",
          },
        ],
      },
      {
        title: "Shared folders",
        rows: [
          {
            id: "direct",
            type: "toggle",
            label: "Let apps read shared folders directly",
            help: "Faster than uploading; only the folders below",
            def: true,
          },
          {
            id: "root1",
            type: "path",
            label: "Folder",
            help: "",
            value: "/photos",
            def: "/photos",
          },
          {
            id: "root2",
            type: "path",
            label: "Folder",
            help: "",
            value: "/scans",
            def: "/scans",
          },
        ],
      },
    ],
  },
  {
    id: "desktop",
    label: "Desktop app",
    sub: "Start-up, tray, server",
    icon: "desktop",
    groups: [
      {
        title: "Start-up",
        rows: [
          {
            id: "login",
            type: "toggle",
            label: "Start when I sign in",
            help: "Opens in the tray so connected apps can use it",
            def: false,
          },
          {
            id: "tray",
            type: "toggle",
            label: "Keep running in the tray",
            help: "Closing the window does not stop jobs",
            def: true,
          },
        ],
      },
      {
        title: "Server",
        rows: [
          {
            id: "where",
            type: "seg",
            label: "Run jobs on",
            help: "",
            opts: ["This computer", "Another server"],
            def: "This computer",
          },
          {
            id: "remote",
            type: "path",
            label: "Server address",
            help: "Only used for “Another server”",
            value: "https://gpu-box:8080",
            def: "https://gpu-box:8080",
          },
        ],
      },
    ],
  },
  {
    id: "privacy",
    label: "Updates and privacy",
    sub: "What leaves this machine",
    icon: "privacy",
    groups: [
      {
        title: "Updates",
        rows: [
          {
            id: "upd",
            type: "toggle",
            label: "Check for updates when I open Settings",
            help: "Asks GitHub for the latest release, nothing else",
            def: false,
          },
        ],
      },
      {
        title: "Privacy",
        rows: [
          {
            id: "dl",
            type: "info",
            label: "Model downloads",
            help: "Only when you click Install",
            value: "Always manual",
          },
          {
            id: "tel",
            type: "info",
            label: "Usage data",
            help: "Nothing is collected",
            value: "Never sent",
          },
        ],
      },
    ],
  },
  {
    id: "about",
    label: "About",
    sub: "What SIQE is, who made it, and what it runs on",
    icon: "about",
    groups: [
      {
        title: "This server",
        rows: [
          {
            id: "ver",
            type: "info",
            label: "Version",
            help: "MIT licence",
            value: "0.1.0 · API v1",
          },
          {
            id: "addr",
            type: "info",
            label: "Address",
            help: "",
            value: "127.0.0.1:8080",
          },
          {
            id: "self",
            type: "action",
            label: "Self-test",
            help: "Passed today · CPU, GPU and every model",
            button: "Run again",
          },
        ],
      },
    ],
  },
];

export function isSettingsCategoryId(value: string | null | undefined): value is SettingsCategoryId {
  return value != null && (SETTINGS_CATEGORY_IDS as readonly string[]).includes(value);
}

export function getSettingsCategory(id: SettingsCategoryId): SettingCategory {
  const found = SETTINGS_CATEGORIES.find((cat) => cat.id === id) ?? SETTINGS_CATEGORIES[0];
  if (!found) {
    throw new Error("SETTINGS_CATEGORIES must not be empty");
  }
  return found;
}
