import { fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Modal } from "./Modal";

function ModalHarness({
  initialOpen = false,
  onCloseSpy,
}: {
  initialOpen?: boolean;
  onCloseSpy?: () => void;
}) {
  const [open, setOpen] = useState(initialOpen);
  const searchRef = useRef<HTMLInputElement>(null);

  const handleClose = () => {
    onCloseSpy?.();
    setOpen(false);
  };

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open modal
      </button>
      <Modal open={open} onClose={handleClose} initialFocusRef={searchRef} aria-label="Test dialog">
        <div className="p-4">
          <button type="button">First action</button>
          <input ref={searchRef} aria-label="Search settings" />
          <button type="button">Middle action</button>
          <button type="button" onClick={handleClose}>
            Done
          </button>
        </div>
      </Modal>
    </div>
  );
}

describe("Modal", () => {
  it("moves focus into initialFocusRef on open and restores focus on close", () => {
    render(<ModalHarness />);
    const trigger = screen.getByRole("button", { name: "Open modal" });
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    const input = screen.getByRole("textbox", { name: "Search settings" });
    expect(document.activeElement).toBe(input);

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("focuses first focusable element when initialFocusRef is not provided", () => {
    render(
      <Modal open onClose={() => undefined} aria-label="Default focus dialog">
        <div>
          <button type="button">First</button>
          <button type="button">Second</button>
        </div>
      </Modal>,
    );
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "First" }));
  });

  it("traps Tab and Shift+Tab inside the dialog", () => {
    render(<ModalHarness initialOpen />);
    const dialog = screen.getByRole("dialog", { name: "Test dialog" });
    const first = screen.getByRole("button", { name: "First action" });
    const input = screen.getByRole("textbox", { name: "Search settings" });
    const last = screen.getByRole("button", { name: "Done" });

    expect(document.activeElement).toBe(input);
    first.focus();
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);

    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(document.activeElement).toBe(first);
  });

  it("closes on Escape and backdrop click, but not inside clicks", () => {
    const onClose = vi.fn();
    render(<ModalHarness initialOpen onCloseSpy={onClose} />);
    const dialog = screen.getByRole("dialog", { name: "Test dialog" });

    // Inside click should not close
    fireEvent.click(screen.getByRole("button", { name: "Middle action" }));
    expect(onClose).not.toHaveBeenCalled();

    // Backdrop click (target === dialog) closes
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);

    // Re-open and test Escape
    fireEvent.click(screen.getByRole("button", { name: "Open modal" }));
    const reopened = screen.getByRole("dialog", { name: "Test dialog" });
    fireEvent.keyDown(reopened, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
