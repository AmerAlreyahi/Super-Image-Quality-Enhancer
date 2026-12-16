import { clsx } from "clsx";
import type { ReactNode } from "react";
import { IconButton } from "../IconButton";
import { Icon } from "../icons";
import { FloatingPanel } from "../layout/Floating";

export interface InspectorTab {
  id: string;
  label: string;
}

export interface InspectorProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  eyebrow?: string;
  eyebrowTone?: "neutral" | "gold";
  meta?: string;
  tabs?: ReadonlyArray<InspectorTab>;
  activeTab?: string;
  onTabChange?: (tabId: string) => void;
  className?: string;
  children: ReactNode;
}

/** Floating 300 px right inspector panel with optional tabs, header metadata, close button, and internal scroll. */
export function Inspector({
  open,
  onClose,
  title,
  eyebrow = "Inspector",
  eyebrowTone = "neutral",
  meta,
  tabs,
  activeTab,
  onTabChange,
  className,
  children,
}: InspectorProps) {
  if (!open) return null;

  const hasTabs = Boolean(tabs && tabs.length > 0);

  return (
    <FloatingPanel
      as="aside"
      aria-label={title ?? eyebrow}
      className={clsx("w-[300px] flex flex-col overflow-hidden", className)}
    >
      <div className="flex-none flex items-center gap-2 pl-3.5 pr-1.5 border-b border-line min-h-[40px]">
        {hasTabs && tabs ? (
          <div role="tablist" aria-label={eyebrow} className="flex-1 flex items-center gap-4">
            {tabs.map((tab) => {
              const selected = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => onTabChange?.(tab.id)}
                  className={clsx(
                    "h-[40px] px-0 border-0 border-b-2 bg-transparent text-[13px] font-medium cursor-pointer",
                    selected ? "border-gold text-fg" : "border-transparent text-fg-2 hover:text-fg",
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex-1 flex items-center gap-2 min-w-0 py-2">
            <span className={clsx("eyebrow truncate", eyebrowTone === "gold" && "text-gold")}>{eyebrow}</span>
            {meta ? <span className="ml-auto font-mono text-[11px] text-fg-3 truncate">{meta}</span> : null}
          </div>
        )}

        <IconButton size="sm" variant="ghost" aria-label="Close the inspector" onClick={onClose}>
          <Icon name="close" size={15} strokeWidth={2} />
        </IconButton>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 flex flex-col gap-3.5">
        {!hasTabs && title ? (
          <h2 className="m-0 font-serif text-[20px] leading-[24px] font-normal text-fg">{title}</h2>
        ) : null}
        {children}
      </div>
    </FloatingPanel>
  );
}
