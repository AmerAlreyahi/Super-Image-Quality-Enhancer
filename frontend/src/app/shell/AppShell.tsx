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
    <div className="dot-grid flex h-full min-h-0 gap-2.5 bg-bg p-2.5 max-md:gap-2 max-md:p-2">
      <Rail />
      <div className="flex min-w-0 flex-1 flex-col gap-2.5 max-md:gap-2">
        <TopBar />
        <main id="main" className="min-h-0 flex-1 overflow-hidden max-md:overflow-y-auto max-md:pb-20">
          <div key={pathname} className="animate-page-in h-full min-h-0 max-md:h-auto max-md:min-h-full">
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
