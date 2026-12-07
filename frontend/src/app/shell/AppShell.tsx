import { Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  ClipboardCopy,
  ClipboardPaste,
  Command,
  ListChecks,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sun,
  TextSelect,
} from "lucide-react";
import { type MouseEvent as ReactMouseEvent, useEffect } from "react";
import { ContextMenuHost, openContextMenu } from "@/components/ui/ContextMenu";
import { ToastHost, toast } from "@/components/ui/Toast";
import { useAuthStatus } from "@/features/access/api";
import { SignIn } from "@/features/access/SignIn";
import { SettingsModal } from "@/features/settings/SettingsModal";
import { useSystem } from "@/lib/api/queries";
import { useUi } from "@/lib/ui-store";
import { OVERVIEW, visibleWorkspaces } from "../workspaces";
import { CommandPalette } from "./CommandPalette";
import { Rail } from "./Rail";
import { TopBar } from "./TopBar";
import { UpdatesDrawer } from "./UpdatesDrawer";

function editableTarget(target: EventTarget | null): HTMLInputElement | HTMLTextAreaElement | null {
  if (!(target instanceof HTMLElement)) return null;
  const el = target.closest("input, textarea");
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el;
  return null;
}

export function AppShell() {
  const { data: auth } = useAuthStatus();
  const { data: system } = useSystem();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const sidebarCollapsed = useUi((s) => s.sidebarCollapsed);
  const toggleSidebar = useUi((s) => s.toggleSidebar);
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  const setPaletteOpen = useUi((s) => s.setPaletteOpen);
  const setSettingsOpen = useUi((s) => s.setSettingsOpen);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleSidebar]);

  if (auth?.mode === "keys" && !auth.signed_in) return <SignIn />;

  const onShellContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    const field = editableTarget(e.target);
    if (field) {
      const start = field.selectionStart ?? 0;
      const end = field.selectionEnd ?? 0;
      const selected = start !== end ? field.value.slice(start, end) : "";
      openContextMenu(e, [
        {
          id: "copy",
          label: selected ? "Copy" : "Copy all",
          icon: <ClipboardCopy />,
          shortcut: "Ctrl+C",
          disabled: !field.value,
          onSelect: () => {
            void navigator.clipboard?.writeText(selected || field.value);
            toast("Copied to clipboard", "ok");
          },
        },
        {
          id: "paste",
          label: "Paste",
          icon: <ClipboardPaste />,
          shortcut: "Ctrl+V",
          disabled: field.readOnly || field.disabled,
          onSelect: () => {
            void navigator.clipboard?.readText().then((text) => {
              if (!text) return;
              const s = field.selectionStart ?? field.value.length;
              const endIdx = field.selectionEnd ?? field.value.length;
              const nextVal = `${field.value.slice(0, s)}${text}${field.value.slice(endIdx)}`;
              const proto =
                field instanceof HTMLTextAreaElement
                  ? HTMLTextAreaElement.prototype
                  : HTMLInputElement.prototype;
              const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
              setter?.call(field, nextVal);
              field.dispatchEvent(new Event("input", { bubbles: true }));
              field.focus();
              field.setSelectionRange(s + text.length, s + text.length);
            });
          },
        },
        { type: "separator" },
        {
          id: "select-all",
          label: "Select all",
          icon: <TextSelect />,
          shortcut: "Ctrl+A",
          disabled: !field.value,
          onSelect: () => {
            field.focus();
            field.select();
          },
        },
      ]);
      return;
    }

    const workspaces = visibleWorkspaces(system?.legacy_workspaces ?? true);
    const themeOrder: Array<[typeof theme, string, boolean]> = [
      ["system", "Theme: System", false],
      ["dark", "Theme: Midnight Dark", false],
      ["light", "Theme: Daylight", true],
      ["aurora", "Theme: Aurora Glass", false],
      ["nord", "Theme: Nordic Frost", false],
      ["rose", "Theme: Rose Quartz", true],
    ];
    const currentIdx = themeOrder.findIndex(([id]) => id === theme);
    const [nextTheme, nextThemeLabel, nextIsLight] = themeOrder[(currentIdx + 1) % themeOrder.length] ?? [
      "dark",
      "Theme: Midnight Dark",
      false,
    ];

    openContextMenu(e, [
      {
        id: "cmd-palette",
        label: "Command palette",
        icon: <Command />,
        shortcut: "Ctrl+K",
        onSelect: () => setPaletteOpen(true),
      },
      { type: "separator" },
      { type: "label", label: "Workspaces" },
      {
        id: "nav-overview",
        label: OVERVIEW.label,
        icon: <OVERVIEW.icon />,
        checked: pathname === OVERVIEW.path,
        onSelect: () => void navigate({ to: OVERVIEW.path }),
      },
      ...workspaces.map((w) => ({
        id: `nav-${w.id}`,
        label: w.label,
        icon: <w.icon />,
        checked: pathname.startsWith(w.path),
        onSelect: () => void navigate({ to: w.path }),
      })),
      {
        id: "nav-jobs",
        label: "Jobs",
        icon: <ListChecks />,
        checked: pathname.startsWith("/jobs"),
        onSelect: () => void navigate({ to: "/jobs" }),
      },
      { type: "separator" },
      {
        id: "toggle-sidebar",
        label: sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar",
        icon: sidebarCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />,
        onSelect: toggleSidebar,
      },
      {
        id: "cycle-theme",
        label: nextThemeLabel,
        icon: nextIsLight ? <Sun /> : <Moon />,
        onSelect: () => setTheme(nextTheme),
      },
      {
        id: "settings",
        label: "Settings",
        icon: <Settings />,
        onSelect: () => setSettingsOpen(true),
      },
    ]);
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: app root replaces the default browser context menu everywhere
    <div
      onContextMenu={onShellContextMenu}
      className="app-backdrop flex h-full min-h-0 gap-2.5 p-2.5 max-md:gap-2 max-md:p-2"
    >
      <Rail />
      <div className="flex min-w-0 flex-1 flex-col gap-2.5 max-md:gap-2">
        <TopBar />
        <main
          id="main"
          className="min-h-0 flex-1 overflow-hidden rounded-2xl max-md:overflow-y-auto max-md:pb-20"
        >
          <div key={pathname} className="animate-page-in h-full min-h-0 max-md:h-auto max-md:min-h-full">
            <Outlet />
          </div>
        </main>
      </div>
      <CommandPalette />
      <UpdatesDrawer />
      <SettingsModal />
      <ContextMenuHost />
      <ToastHost />
    </div>
  );
}
