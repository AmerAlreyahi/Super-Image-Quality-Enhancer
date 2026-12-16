import type { CSSProperties } from "react";

export type IconName =
  | "about"
  | "access"
  | "apps"
  | "board"
  | "branch"
  | "check"
  | "chevron-down"
  | "chevron-left"
  | "chevron-right"
  | "close"
  | "code"
  | "datasets"
  | "designer"
  | "desktop"
  | "dot"
  | "download"
  | "edit"
  | "enhance"
  | "file"
  | "fit"
  | "flows"
  | "folder"
  | "general"
  | "github"
  | "globe"
  | "gpu"
  | "grid"
  | "heart"
  | "home"
  | "image"
  | "io"
  | "layers"
  | "link"
  | "list"
  | "loader"
  | "maximize"
  | "menu"
  | "merge"
  | "minus"
  | "models"
  | "pause"
  | "plus"
  | "privacy"
  | "redo"
  | "restore"
  | "results"
  | "search"
  | "settings"
  | "side-panel"
  | "sidebar-collapse"
  | "sidebar-expand"
  | "sparkles"
  | "storage"
  | "table"
  | "tidy"
  | "training"
  | "undo"
  | "warning";

const PATHS: Record<Exclude<IconName, "dot" | "loader">, string[]> = {
  home: ["M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"],
  enhance: [
    "M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4z",
    "M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z",
  ],
  sparkles: ["M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4z"],
  results: ["M4 5h16v14H4z", "M4 10h16", "M9 10v9"],
  flows: [
    "M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
    "M18 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
    "M8 6h5a3 3 0 0 1 3 3v7",
  ],
  designer: ["M4 4h6v6H4z", "M14 14h6v6h-6z", "M10 7h4a3 3 0 0 1 3 3v4"],
  training: ["M4 20h16", "M6 16l4-8 4 5 4-9"],
  datasets: [
    "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z",
    "M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6",
    "M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
  ],
  storage: ["M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z", "M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6"],
  models: ["M12 3l8 4.5v9L12 21l-8-4.5v-9z", "M12 12l8-4.5", "M12 12v9", "M12 12L4 7.5"],
  link: [
    "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7",
    "M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  ],
  apps: [
    "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7",
    "M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  ],
  settings: [
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    "M4 12h2",
    "M18 12h2",
    "M12 4v2",
    "M12 18v2",
    "M6.3 6.3l1.4 1.4",
    "M16.3 16.3l1.4 1.4",
    "M6.3 17.7l1.4-1.4",
    "M16.3 7.7l1.4-1.4",
  ],
  search: ["M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z", "M20 20l-3.5-3.5"],
  plus: ["M12 5v14", "M5 12h14"],
  minus: ["M5 12h14"],
  close: ["M6 6l12 12", "M18 6L6 18"],
  check: ["M5 12l5 5L20 7"],
  pause: ["M9 5v14", "M15 5v14"],
  "side-panel": ["M4 5h16v14H4z", "M15 5v14"],
  "sidebar-collapse": ["M4 5h16v14H4z", "M9 5v14", "M16 10l-2 2 2 2"],
  "sidebar-expand": ["M4 5h16v14H4z", "M9 5v14", "M13 10l2 2-2 2"],
  "chevron-down": ["M6 9l6 6 6-6"],
  "chevron-left": ["M15 18l-6-6 6-6"],
  "chevron-right": ["M9 18l6-6-6-6"],
  menu: ["M4 7h16", "M4 12h16", "M4 17h16"],
  general: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M12 3v18", "M12 3a9 9 0 0 1 0 18"],
  gpu: ["M4 7h16v10H4z", "M8 17v3", "M16 17v3", "M8 4v3", "M16 4v3", "M9 10h6v4H9z"],
  access: ["M8 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8z", "M11 12l9-9", "M16 7l3 3"],
  desktop: ["M3 4h18v12H3z", "M8 20h8", "M12 16v4"],
  privacy: ["M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"],
  about: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M12 11v6", "M12 7.5v.01"],
  code: ["M8 7l-5 5 5 5", "M16 7l5 5-5 5"],
  file: ["M7 3h8l4 4v14H7z", "M15 3v4h4", "M10 12h6", "M10 16h6"],
  heart: ["M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"],
  warning: [
    "M12 8v5",
    "M12 16v.01",
    "M10.3 3.9L2.5 17.5A2 2 0 0 0 4.2 20.5h15.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  ],
  globe: [
    "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
    "M3 12h18",
    "M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z",
  ],
  github: [
    "M9 19c-4 1.5-4-2-6-2.5",
    "M15 21v-3.5a3 3 0 0 0-.8-2.3c2.8-.3 5.8-1.4 5.8-6.3a4.9 4.9 0 0 0-1.3-3.4 4.6 4.6 0 0 0-.1-3.4s-1.1-.3-3.5 1.3a12 12 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.6 4.6 0 0 0-.1 3.4A4.9 4.9 0 0 0 4 9.9c0 4.9 3 6 5.8 6.3A3 3 0 0 0 9 18.5V21",
  ],
  folder: ["M3 6h6l2 2h10v11H3z"],
  table: ["M4 5h16v14H4z", "M4 10h16", "M4 15h16"],
  list: ["M8 6h12", "M8 12h12", "M8 18h12", "M4 6h.01", "M4 12h.01", "M4 18h.01"],
  grid: ["M4 4h7v7H4z", "M13 4h7v7h-7z", "M4 13h7v7H4z", "M13 13h7v7h-7z"],
  board: ["M4 4h4v16H4z", "M10 4h4v10h-4z", "M16 4h4v13h-4z"],
  image: ["M3 5h18v14H3z", "M3 16l5-5 4 4 3-3 6 5"],
  undo: ["M9 14L4 9l5-5", "M4 9h11a5 5 0 0 1 0 10h-3"],
  redo: ["M15 14l5-5-5-5", "M20 9H9a5 5 0 0 0 0 10h3"],
  tidy: ["M4 4h6v5H4z", "M14 4h6v5h-6z", "M9 15h6v5H9z", "M7 9v3h10V9", "M12 12v3"],
  fit: ["M4 9V4h5", "M20 9V4h-5", "M4 15v5h5", "M20 15v5h-5"],
  download: ["M12 3v12", "M7 10l5 5 5-5", "M5 21h14"],
  edit: ["M15 3h6v6", "M9 21H3v-6", "M21 3l-7 7", "M3 21l7-7"],
  branch: [
    "M6 3v12",
    "M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    "M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    "M18 9a9 9 0 0 1-9 9",
  ],
  layers: ["M12 3l9 5-9 5-9-5z", "M3 13l9 5 9-5"],
  merge: ["M6 4v6a6 6 0 0 0 6 6h6", "M18 4v16"],
  io: ["M4 12h10", "M10 8l4 4-4 4", "M18 5v14"],
  maximize: ["M5 5h14v14H5z"],
  restore: ["M8 8h11v11H8z", "M5 16V5h11"],
};

export interface BrandMarkProps {
  size?: number;
  strokeWidth?: number;
  className?: string;
  style?: CSSProperties;
}

/** Ground Station hexagonal crystal mark in gold. */
export function BrandMark({ size = 24, strokeWidth = 1.6, className, style }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      aria-hidden="true"
      className={className}
      style={{ flex: "none", ...style }}
    >
      <path
        d="M14 2 L25 9 L25 19 L14 26 L3 19 L3 9 Z"
        fill="none"
        strokeWidth={strokeWidth}
        style={{ stroke: "var(--gold)" }}
      />
      <path d="M14 8 L19 11 L19 17 L14 20 L9 17 L9 11 Z" opacity="0.85" style={{ fill: "var(--gold)" }} />
    </svg>
  );
}

export interface IconProps {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  className?: string;
  style?: CSSProperties;
}

/** Shared stroke icon primitive matching the Ground Station icon set. */
export function Icon({ name, size = 16, strokeWidth = 1.8, className, style }: IconProps) {
  if (name === "dot") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        aria-hidden="true"
        className={className}
        style={{ flex: "none", ...style }}
      >
        <circle cx="12" cy="12" r="6" fill="currentColor" />
      </svg>
    );
  }

  if (name === "loader") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        aria-hidden="true"
        className={className ? `animate-spin ${className}` : "animate-spin"}
        style={{ flex: "none", ...style }}
      >
        <path d="M12 3a9 9 0 1 0 9 9" />
      </svg>
    );
  }

  const paths = PATHS[name];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      style={{ flex: "none", ...style }}
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
