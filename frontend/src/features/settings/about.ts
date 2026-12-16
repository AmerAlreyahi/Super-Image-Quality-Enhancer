import { BRAND } from "@/lib/brand";
import type { IconName } from "@/ui";

export interface AboutLink {
  label: string;
  url: string;
  icon: IconName;
}

export interface AboutCapability {
  title: string;
  line: string;
  icon: IconName;
}

export const ABOUT_CHIPS: readonly { label: string; tone?: "good" }[] = [
  { label: `Version ${BRAND.version}` },
  { label: BRAND.apiVersion },
  { label: BRAND.license },
  { label: "Up to date", tone: "good" },
];

export const ABOUT_LINKS: readonly AboutLink[] = [
  { label: "Source code", url: BRAND.links.repo, icon: "code" },
  { label: "What’s new", url: BRAND.links.releases, icon: "sparkles" },
  { label: "Licence", url: BRAND.links.license, icon: "file" },
  { label: "Credits", url: BRAND.links.credits, icon: "heart" },
  { label: "Report a problem", url: BRAND.links.issues, icon: "warning" },
];

export const DEVELOPER_LINKS: readonly AboutLink[] = [
  { label: "Portfolio", url: BRAND.developer.portfolio, icon: "globe" },
  { label: "GitHub", url: BRAND.developer.github, icon: "github" },
];

export const ABOUT_CAPABILITIES: readonly AboutCapability[] = [
  { title: "Enhance", line: "Upscale, restore, erase, colorize", icon: "sparkles" },
  { title: "Flows", line: "Batch recipes, watched folders", icon: "flows" },
  { title: "Forge", line: "Train your own models", icon: "designer" },
  { title: "Any app", line: "Versioned API v1", icon: "apps" },
];
