export type NavIconId =
  | "home"
  | "enhance"
  | "results"
  | "flows"
  | "designer"
  | "training"
  | "datasets"
  | "models";

export type NavBadgeKey = "results" | "training" | "models";

export interface NavItem {
  id: string;
  label: string;
  path: string;
  icon: NavIconId;
  ai?: boolean;
  badgeKey?: NavBadgeKey;
}

export interface NavGroup {
  id: "work" | "forge" | "library";
  label: string;
  items: readonly NavItem[];
}

export const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: "work",
    label: "Work",
    items: [
      { id: "home", label: "Home", path: "/", icon: "home" },
      { id: "enhance", label: "Enhance", path: "/enhance", icon: "enhance", ai: true },
      {
        id: "results",
        label: "Jobs and results",
        path: "/results",
        icon: "results",
        badgeKey: "results",
      },
      { id: "flows", label: "Flows", path: "/flows", icon: "flows" },
    ],
  },
  {
    id: "forge",
    label: "Forge",
    items: [
      {
        id: "designer",
        label: "Model designer",
        path: "/designer",
        icon: "designer",
        ai: true,
      },
      {
        id: "training",
        label: "Training",
        path: "/training",
        icon: "training",
        ai: true,
        badgeKey: "training",
      },
      { id: "datasets", label: "Datasets", path: "/datasets", icon: "datasets" },
    ],
  },
  {
    id: "library",
    label: "Library",
    items: [
      {
        id: "models",
        label: "Models",
        path: "/models",
        icon: "models",
        ai: true,
        badgeKey: "models",
      },
    ],
  },
];

export const NAV_ITEMS: readonly NavItem[] = NAV_GROUPS.flatMap((group) => group.items);

export const CANVAS_ROUTES = new Set<string>(["/flows", "/designer"]);

export function navItemByPath(pathname: string): NavItem | undefined {
  return NAV_ITEMS.find((item) =>
    item.path === "/" ? pathname === "/" : pathname === item.path || pathname.startsWith(`${item.path}/`),
  );
}
