import { Outlet, useRouterState } from "@tanstack/react-router";
import { useAuthStatus } from "@/features/access/api";
import { SignIn } from "@/features/access/SignIn";
import { SettingsModal } from "@/features/settings/SettingsModal";
import { CommandPalette } from "./CommandPalette";
import { Rail } from "./Rail";
import { TopBar } from "./TopBar";
import { UpdatesDrawer } from "./UpdatesDrawer";

export function AppShell() {
  const { data: auth } = useAuthStatus();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  if (auth?.mode === "keys" && !auth.signed_in) return <SignIn />;
  return (
    <div className="flex h-full min-h-0 gap-2.5 bg-bg p-2.5 max-md:gap-2 max-md:p-2">
      <Rail />
      <div className="flex min-w-0 flex-1 flex-col gap-2.5 max-md:gap-2">
        <TopBar />
        <main
          id="main"
          className="dot-grid min-h-0 flex-1 overflow-y-auto rounded-2xl border border-line/60 max-md:pb-20"
        >
          <div key={pathname} className="animate-page-in min-h-full">
            <Outlet />
          </div>
        </main>
      </div>
      <CommandPalette />
      <UpdatesDrawer />
      <SettingsModal />
    </div>
  );
}
