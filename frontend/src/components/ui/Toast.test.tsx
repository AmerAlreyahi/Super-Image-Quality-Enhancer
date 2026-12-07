import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ToastHost, toast, useToast } from "./Toast";

describe("Toast", () => {
  afterEach(() => {
    useToast.setState({ items: [] });
  });

  it("renders toasts and lets users dismiss them", () => {
    render(<ToastHost />);
    act(() => {
      toast("Copied job ID", "ok");
    });
    expect(screen.getByText("Copied job ID")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
    expect(screen.queryByText("Copied job ID")).toBeNull();
  });
});
