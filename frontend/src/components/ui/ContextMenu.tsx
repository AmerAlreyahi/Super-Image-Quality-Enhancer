import { clsx } from "clsx";
import { Check } from "lucide-react";
import {
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { create } from "zustand";

export interface ContextMenuAction {
  type?: "action";
  id: string;
  label: string;
  icon?: ReactNode;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  checked?: boolean;
  onSelect: () => void;
}

export type ContextMenuEntry = ContextMenuAction | { type: "separator" } | { type: "label"; label: string };

interface ContextMenuState {
  open: boolean;
  x: number;
  y: number;
  items: ContextMenuEntry[];
  show: (x: number, y: number, items: ContextMenuEntry[]) => void;
  close: () => void;
}

export const useContextMenu = create<ContextMenuState>((set) => ({
  open: false,
  x: 0,
  y: 0,
  items: [],
  show: (x, y, items) => set({ open: items.length > 0, x, y, items }),
  close: () => set({ open: false, items: [] }),
}));

/** Prevent the browser context menu and open SIQE's floating context menu at the pointer. */
export function openContextMenu(event: MouseEvent | ReactMouseEvent, items: ContextMenuEntry[]): void {
  event.preventDefault();
  event.stopPropagation();
  useContextMenu.getState().show(event.clientX, event.clientY, items);
}

/** Global floating context menu rendered once in AppShell. */
export function ContextMenuHost() {
  const { open, x, y, items, close } = useContextMenu();
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const [activeIndex, setActiveIndex] = useState(-1);

  const actionIndices = items.reduce<number[]>((acc, item, i) => {
    if (item.type !== "separator" && item.type !== "label" && !item.disabled) acc.push(i);
    return acc;
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    setActiveIndex(-1);
    const el = menuRef.current;
    if (!el) {
      setPos({ left: x, top: y });
      return;
    }
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const left = Math.max(pad, Math.min(x, window.innerWidth - rect.width - pad));
    const top = Math.max(pad, Math.min(y, window.innerHeight - rect.height - pad));
    setPos({ left, top });
  }, [open, x, y]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) return;
      close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
      }
      if (actionIndices.length === 0) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        const curPos = actionIndices.indexOf(activeIndex);
        const nextIdx = actionIndices[(curPos + 1) % actionIndices.length];
        if (nextIdx !== undefined) setActiveIndex(nextIdx);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const curPos = actionIndices.indexOf(activeIndex);
        const prevIdx = actionIndices[(curPos <= 0 ? actionIndices.length : curPos) - 1];
        if (prevIdx !== undefined) setActiveIndex(prevIdx);
      } else if (e.key === "Enter" && activeIndex >= 0) {
        const entry = items[activeIndex];
        if (entry && entry.type !== "separator" && entry.type !== "label" && !entry.disabled) {
          e.preventDefault();
          close();
          entry.onSelect();
        }
      }
    };
    const onDismiss = () => close();

    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("mousedown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", onDismiss);
    window.addEventListener("resize", onDismiss);
    window.addEventListener("scroll", onDismiss, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("mousedown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onDismiss);
      window.removeEventListener("resize", onDismiss);
      window.removeEventListener("scroll", onDismiss, true);
    };
  }, [open, items, activeIndex, actionIndices, close]);

  if (!open || items.length === 0) return null;

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Context actions"
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
      className="animate-palette-in fixed z-[70] min-w-[208px] max-w-[280px] rounded-xl border border-line/80 bg-panel/95 p-1 shadow-float backdrop-blur-xl select-none"
    >
      {items.map((item, idx) => {
        if (item.type === "separator") {
          // biome-ignore lint/suspicious/noArrayIndexKey: static separator ordering within open menu snapshot
          return <hr key={`sep-${idx}`} className="my-1 border-0 border-t border-line/80" />;
        }
        if (item.type === "label") {
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: static label ordering within open menu snapshot
            <div key={`lbl-${idx}`} className="eyebrow px-2.5 pt-1.5 pb-1 text-[10px]">
              {item.label}
            </div>
          );
        }
        const focused = idx === activeIndex;
        return (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onMouseEnter={() => {
              if (!item.disabled) setActiveIndex(idx);
            }}
            onClick={() => {
              if (item.disabled) return;
              close();
              item.onSelect();
            }}
            className={clsx(
              "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition [&_svg]:size-3.5 [&_svg]:shrink-0",
              item.disabled && "cursor-not-allowed opacity-45",
              !item.disabled &&
                item.danger &&
                (focused ? "bg-err-soft text-err" : "text-err hover:bg-err-soft"),
              !item.disabled &&
                !item.danger &&
                (focused ? "bg-panel-2 text-fg" : "text-fg-2 hover:bg-panel-2 hover:text-fg"),
            )}
          >
            <span className="grid size-3.5 shrink-0 place-items-center text-muted">
              {item.icon ?? (item.checked ? <Check className="text-cyan" aria-hidden="true" /> : null)}
            </span>
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            {item.icon && item.checked && (
              <Check className="size-3.5 shrink-0 text-cyan" aria-hidden="true" />
            )}
            {item.shortcut && (
              <span className="ml-2 shrink-0 font-mono text-[10.5px] text-muted">{item.shortcut}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
