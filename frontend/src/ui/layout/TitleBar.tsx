import { clsx } from "clsx";
import { BrandMark, Icon } from "../icons";

export interface TitleBarProps {
  brandName: string;
  subtitle?: string;
  maximized?: boolean;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
  className?: string;
}

/** Frameless native desktop titlebar with drag strip, brand mark, and minimize/maximize/close controls. */
export function TitleBar({
  brandName,
  subtitle,
  maximized = false,
  onMinimize,
  onToggleMaximize,
  onClose,
  className,
}: TitleBarProps) {
  return (
    <header
      className={clsx(
        "h-9 flex-none flex items-center justify-between bg-panel border-b border-line select-none",
        className,
      )}
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: native window drag region supports double-click maximize alongside dedicated window buttons */}
      <div
        data-tauri-drag-region=""
        onDoubleClick={onToggleMaximize}
        className="flex-1 min-w-0 h-full flex items-center gap-2.5 pl-3 pr-2"
      >
        <BrandMark size={16} />
        <span className="font-serif text-[15px] leading-none text-fg whitespace-nowrap">{brandName}</span>
        {subtitle ? (
          <span className="inline-flex items-center h-5 px-2 rounded-full bg-sunk border border-line font-mono text-[10.5px] text-fg-3 whitespace-nowrap">
            {subtitle}
          </span>
        ) : null}
      </div>

      <div className="flex-none h-full flex items-stretch">
        <button
          type="button"
          onClick={onMinimize}
          aria-label="Minimize window"
          title="Minimize"
          className="grid place-items-center w-11 h-full border-0 bg-transparent text-fg-2 cursor-pointer transition-colors hover:bg-hover hover:text-fg"
        >
          <Icon name="minus" size={14} />
        </button>
        <button
          type="button"
          onClick={onToggleMaximize}
          aria-label={maximized ? "Restore window" : "Maximize window"}
          title={maximized ? "Restore" : "Maximize"}
          className="grid place-items-center w-11 h-full border-0 bg-transparent text-fg-2 cursor-pointer transition-colors hover:bg-hover hover:text-fg"
        >
          <Icon name={maximized ? "restore" : "maximize"} size={13} />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close window"
          title="Close"
          className="grid place-items-center w-11 h-full border-0 bg-transparent text-fg-2 cursor-pointer transition-colors hover:bg-[var(--bad-soft)] hover:text-bad"
        >
          <Icon name="close" size={14} />
        </button>
      </div>
    </header>
  );
}
