import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BRAND } from "@/lib/brand";
import { usePrefs } from "@/lib/prefs";
import { SettingsDialog } from "./SettingsDialog";

describe("SettingsDialog", () => {
  beforeEach(() => {
    usePrefs.setState({
      theme: "dark",
      density: "roomy",
      settingsOpen: true,
      settingsCategory: "general",
    });
    delete document.documentElement.dataset.theme;
    delete document.documentElement.dataset.density;
  });

  afterEach(() => {
    cleanup();
  });

  it("focuses the search field on open and supports live search filtering", () => {
    render(<SettingsDialog open onClose={() => {}} />);

    const search = screen.getByRole("searchbox", { name: "Find a setting" });
    expect(search).toHaveFocus();

    fireEvent.change(search, { target: { value: "Theme" } });
    expect(screen.getByText("Appearance")).toBeInTheDocument();
    expect(screen.queryByText("Behaviour")).not.toBeInTheDocument();
  });

  it("updates theme and density preferences immediately", () => {
    render(<SettingsDialog open onClose={() => {}} />);

    fireEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(usePrefs.getState().theme).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");

    fireEvent.click(screen.getByRole("radio", { name: "Compact" }));
    expect(usePrefs.getState().density).toBe("compact");
    expect(document.documentElement.dataset.density).toBe("compact");
  });

  it("surfaces a restart button when a restart-required toggle changes", () => {
    render(<SettingsDialog open onClose={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "Performance" }));
    expect(screen.queryByRole("button", { name: "Restart to apply" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("switch", { name: "TensorRT for ONNX models" }));
    expect(screen.getByRole("button", { name: "Restart to apply" })).toBeInTheDocument();
  });

  it("renders the centred About view with brand, developer pill, capabilities, and privacy line", () => {
    usePrefs.setState({ settingsCategory: "about" });
    render(<SettingsDialog open onClose={() => {}} />);

    expect(screen.getByText(BRAND.name)).toBeInTheDocument();
    expect(screen.getByText(BRAND.developer.name)).toBeInTheDocument();
    expect(screen.getByText(BRAND.developer.role)).toBeInTheDocument();
    expect(screen.getByText("Enhance")).toBeInTheDocument();
    expect(screen.getByText("Flows")).toBeInTheDocument();
    expect(screen.getByText("Forge")).toBeInTheDocument();
    expect(screen.getByText("Any app")).toBeInTheDocument();
    expect(screen.getByText(BRAND.privacyLine)).toBeInTheDocument();
  });

  it("calls onClose when Escape is pressed", () => {
    const onClose = vi.fn();
    render(<SettingsDialog open onClose={onClose} />);

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
