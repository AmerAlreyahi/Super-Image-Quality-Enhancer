import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  lazyRouteComponent,
  redirect,
} from "@tanstack/react-router";
import { HomePage } from "@/features/home/Page";
import { isSettingsCategoryId, type SettingsCategoryId } from "@/features/settings/schema";
import { ShellLayout } from "./ShellLayout";

function NotFound() {
  return (
    <div className="mx-auto grid max-w-lg gap-3 p-10 text-center">
      <h2 className="font-serif text-2xl font-normal text-fg">This page doesn&apos;t exist</h2>
      <p className="text-sm text-fg-2">The link may be from a newer version of SIQE Studio.</p>
      <Link to="/" className="text-gold hover:underline">
        Go to Home
      </Link>
    </div>
  );
}

const rootRoute = createRootRoute({ component: ShellLayout, notFoundComponent: NotFound });

const routeTree = rootRoute.addChildren([
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    validateSearch: (search: Record<string, unknown>): { settings?: SettingsCategoryId } => {
      const cat = typeof search.settings === "string" ? search.settings : undefined;
      return isSettingsCategoryId(cat) ? { settings: cat } : {};
    },
    component: HomePage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/enhance",
    validateSearch: (
      search: Record<string, unknown>,
    ): { task?: string; asset?: string; result?: string } => ({
      ...(typeof search.task === "string" && search.task ? { task: search.task } : {}),
      ...(typeof search.asset === "string" && search.asset ? { asset: search.asset } : {}),
      ...(typeof search.result === "string" && search.result ? { result: search.result } : {}),
    }),
    component: lazyRouteComponent(() => import("@/features/enhance/Page"), "EnhancePage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/results",
    component: lazyRouteComponent(() => import("@/features/results/Page"), "ResultsPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows",
    component: lazyRouteComponent(() => import("@/features/flows/Page"), "FlowsPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/designer",
    component: lazyRouteComponent(() => import("@/features/designer/Page"), "DesignerPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/training",
    validateSearch: (search: Record<string, unknown>): { run?: string } => ({
      ...(typeof search.run === "string" && search.run ? { run: search.run } : {}),
    }),
    component: lazyRouteComponent(() => import("@/features/training/Page"), "TrainingPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/datasets",
    validateSearch: (search: Record<string, unknown>): { dataset?: string } => ({
      ...(typeof search.dataset === "string" && search.dataset ? { dataset: search.dataset } : {}),
    }),
    component: lazyRouteComponent(() => import("@/features/datasets/Page"), "DatasetsPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/models",
    component: lazyRouteComponent(() => import("@/features/models/Page"), "ModelsPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/kit",
    component: lazyRouteComponent(() => import("@/features/kit/KitPage"), "KitPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/settings",
    beforeLoad: () => {
      throw redirect({ to: "/", search: { settings: "general" } });
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/ai-lab",
    beforeLoad: () => {
      throw redirect({ to: "/enhance" });
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/jobs",
    beforeLoad: () => {
      throw redirect({ to: "/results" });
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/forge",
    beforeLoad: () => {
      throw redirect({ to: "/designer" });
    },
  }),
]);

export const router = createRouter({ routeTree, defaultPreload: "intent" });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
