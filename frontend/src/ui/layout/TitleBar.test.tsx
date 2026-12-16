import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TitleBar } from "./TitleBar";

describe("TitleBar", () => {
  it("renders brand name, subtitle, and triggers window controls", () => {
    const onMinimize = vi.fn();
    const onToggleMaximize = vi.fn();
    const onClose = vi.fn();

    render(
      <TitleBar
        brandName="SIQE Studio"
        subtitle="Built-in server"
        maximized={false}
        onMinimize={onMinimize}
        onToggleMaximize={onToggleMaximize}
        onClose={onClose}
      />,
    );

    expect(screen.getByText("SIQE Studio")).toBeInTheDocument();
    expect(screen.getByText("Built-in server")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Minimize window" }));
    fireEvent.click(screen.getByRole("button", { name: "Maximize window" }));
    fireEvent.click(screen.getByRole("button", { name: "Close window" }));

    expect(onMinimize).toHaveBeenCalledTimes(1);
    expect(onToggleMaximize).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows Restore label when maximized", () => {
    render(
      <TitleBar
        brandName="SIQE Studio"
        maximized
        onMinimize={() => {}}
        onToggleMaximize={() => {}}
        onClose={() => {}}
      />,
    );

    expect(screen.getByRole("button", { name: "Restore window" })).toBeInTheDocument();
  });
});
