import { clsx } from "clsx";
import { type ReactNode, useEffect } from "react";

export interface AppShellProps {
  titleBar?: ReactNode;
  sidebar: ReactNode;
  mobileNavOpen?: boolean;
  onCloseMobileNav?: () => void;
  children: ReactNode;
  className?: string;
}

/** Window-high grid shell (optional titlebar + sidebar + content column) with zero page scroll. */
export function AppShell({
  titleBar,
  sidebar,
  mobileNavOpen = false,
  onCloseMobileNav,
  children,
  className,
}: AppShellProps) {
  useEffect(() => {
    if (!mobileNavOpen || !onCloseMobileNav) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseMobileNav();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNavOpen, onCloseMobileNav]);

  return (
    <div className={clsx("h-dvh w-screen overflow-hidden flex flex-col bg-bg text-fg", className)}>
      {titleBar}
      <div className="flex-1 min-h-0 grid grid-cols-[auto_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] max-[760px]:grid-cols-[minmax(0,1fr)]">
        <div className="min-h-0 max-[760px]:hidden">{sidebar}</div>

        <main className="flex flex-col min-w-0 min-h-0 overflow-hidden">{children}</main>

        {mobileNavOpen ? (
          <div className="hidden max-[760px]:fixed max-[760px]:inset-0 max-[760px]:z-40 max-[760px]:flex">
            <button
              type="button"
              aria-label="Close navigation"
              onClick={onCloseMobileNav}
              className="absolute inset-0 border-0 p-0 bg-scrim backdrop-blur-[4px] cursor-default"
            />
            <div className="relative z-10 h-full animate-fade-in">{sidebar}</div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
