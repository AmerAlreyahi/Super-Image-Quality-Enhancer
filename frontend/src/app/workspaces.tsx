import { LayoutDashboard, type LucideIcon, Sparkles, Workflow } from "lucide-react";
import type { ComponentType } from "react";
import { ForgeIcon } from "@/components/ui/Logo";

export type WorkspaceId = "ai-lab" | "flows" | "forge";

export interface Workspace {
  id: WorkspaceId;
  path: `/${WorkspaceId}`;
  label: string;
  icon: LucideIcon | ComponentType<{ className?: string }>;
  phase: number;
  /** Runs AI models; drawn with the gold accent. */
  ai: boolean;
  summary: string;
  capabilities: string[];
}

/** Phases that have shipped; workspaces from later phases show a preview page. */
export const CURRENT_PHASE = 6;

export function isAvailable(workspace: Workspace): boolean {
  return workspace.phase <= CURRENT_PHASE;
}

export function visibleWorkspaces(_legacyEnabled = false): Workspace[] {
  return WORKSPACES;
}

export const OVERVIEW = { path: "/", label: "Overview", icon: LayoutDashboard } as const;

export const WORKSPACES: Workspace[] = [
  {
    id: "ai-lab",
    path: "/ai-lab",
    label: "AI Lab",
    icon: Sparkles,
    phase: 2,
    ai: true,
    summary: "Run and compare AI models on your images.",
    capabilities: [
      "Upscale ×2, ×3 and ×4 with tiled inference: any image size in fixed memory",
      "SIQE Classic, your original model, ported to PyTorch",
      "Denoise, deblur, colorize, erase objects and remove backgrounds",
      "Add your own ONNX models, checked on test images first",
      "Full-resolution before and after compare",
      "Memory planner and out-of-memory fallback ladder, tuned for your GPU",
    ],
  },
  {
    id: "flows",
    path: "/flows",
    label: "Flows",
    icon: Workflow,
    phase: 4,
    ai: false,
    summary: "Chain operations into pipelines you can reuse.",
    capabilities: [
      "Visual editor: chain edits, AI models and exports, and branch with If",
      "Runs that keep going when one image fails, with a dry run first",
      "Branch on orientation, size, tags, faces or dimensions",
      "Run on a folder or new images as they arrive",
      "API keys, the REST API and the siqe command line",
    ],
  },
  {
    id: "forge",
    path: "/forge",
    label: "Forge",
    icon: ForgeIcon,
    phase: 5,
    ai: true,
    summary: "Design and train your own models without writing code.",
    capabilities: [
      "Drag-and-drop architecture with live shape and parameter checks",
      "Generated PyTorch code you can read and export",
      "Dataset builder with a visual degradation chain",
      "Live training charts, checkpoints and exact resume",
      "Publish a trained model to AI Lab, or export a checked ONNX file",
    ],
  },
];

export function workspaceByPath(pathname: string): Workspace | undefined {
  return WORKSPACES.find((w) => pathname === w.path || pathname.startsWith(`${w.path}/`));
}
