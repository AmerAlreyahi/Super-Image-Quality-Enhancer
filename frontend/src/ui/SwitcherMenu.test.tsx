import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SwitcherMenu } from "./SwitcherMenu";

const ITEMS = [
  { id: "v3", label: "Harbour-SR v3", subtitle: "epoch 14 of 40", badge: "active" },
  { id: "v2", label: "Harbour-SR v2", subtitle: "finished" },
  { id: "night", label: "Night denoiser" },
];

describe("SwitcherMenu", () => {
  it("shows active item and selects a new item from the listbox", () => {
    const onChange = vi.fn();
    render(<SwitcherMenu items={ITEMS} value="v3" onChange={onChange} aria-label="Training run" />);

    const trigger = screen.getByRole("button", { name: "Training run" });
    expect(trigger).toHaveTextContent("Harbour-SR v3");
    expect(trigger).toHaveTextContent("epoch 14 of 40");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const listbox = screen.getByRole("listbox", { name: "Training run" });
    expect(listbox).toBeInTheDocument();

    const opt = screen.getByRole("option", { name: /Harbour-SR v2/ });
    fireEvent.click(opt);
    expect(onChange).toHaveBeenCalledWith("v2");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("closes on Escape key", () => {
    render(<SwitcherMenu items={ITEMS} value="v3" onChange={vi.fn()} aria-label="Training run" />);
    fireEvent.click(screen.getByRole("button", { name: "Training run" }));
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
