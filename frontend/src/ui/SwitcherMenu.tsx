import { clsx } from "clsx";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";

export interface SwitcherMenuItem {
  id: string;
  label: string;
  subtitle?: string;
  badge?: string;
}

export interface SwitcherMenuProps {
  items: ReadonlyArray<SwitcherMenuItem>;
  value: string;
  onChange: (id: string) => void;
  "aria-label"?: string;
  placeholder?: string;
  className?: string;
}

/** Header dropdown switcher (replaces a second sidebar for Training runs, Datasets, and Flows). */
export function SwitcherMenu({
  items,
  value,
  onChange,
  "aria-label": ariaLabel = "Switch item",
  placeholder = "Select…",
  className,
}: SwitcherMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const current = items.find((item) => item.id === value) ?? items[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && e.target instanceof Node && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={clsx("relative inline-block", className)}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
        className="flex items-center gap-2 h-[var(--control-h)] pl-3 pr-2.5 rounded-[var(--radius-nav)] border border-line-2 bg-raised text-fg text-[13px] font-medium cursor-pointer hover:bg-hover whitespace-nowrap max-w-[320px]"
      >
        <span className="truncate">{current ? current.label : placeholder}</span>
        {current?.subtitle ? (
          <span className="text-fg-3 font-normal text-[12px] truncate">{current.subtitle}</span>
        ) : null}
        <Icon name="chevron-down" size={14} className="text-fg-3 ml-0.5" />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="absolute left-0 top-[calc(100%+6px)] z-30 min-w-[240px] max-w-[340px] max-h-[300px] overflow-y-auto p-1 rounded-[var(--radius-tile)] bg-panel border border-line-2 shadow-[var(--shadow-float)] animate-palette-in"
        >
          {items.map((item) => {
            const selected = item.id === current?.id;
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  onChange(item.id);
                  setOpen(false);
                }}
                className={clsx(
                  "flex items-center justify-between gap-3 w-full px-2.5 py-2 border-0 rounded-[var(--radius-nav)] text-left cursor-pointer text-[12.5px]",
                  selected
                    ? "bg-gold-soft text-fg font-medium"
                    : "bg-transparent text-fg-2 hover:bg-hover hover:text-fg",
                )}
              >
                <span className="min-w-0 flex flex-col">
                  <span className="truncate text-fg">{item.label}</span>
                  {item.subtitle ? (
                    <span className="text-[11.5px] text-fg-3 truncate">{item.subtitle}</span>
                  ) : null}
                </span>
                <span className="flex-none flex items-center gap-1.5">
                  {item.badge ? (
                    <span className="font-mono text-[10.5px] text-fg-3">{item.badge}</span>
                  ) : null}
                  {selected ? <Icon name="check" size={13} strokeWidth={2.4} className="text-gold" /> : null}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
