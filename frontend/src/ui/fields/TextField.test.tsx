import { fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { TextField } from "./TextField";

describe("TextField", () => {
  it("renders label, forwards ref, and fires onChange", () => {
    const ref = createRef<HTMLInputElement>();
    const onChange = vi.fn();
    render(
      <TextField ref={ref} label="API key" type="password" placeholder="siqe_..." onChange={onChange} />,
    );

    const input = screen.getByLabelText("API key");
    expect(input).toHaveAttribute("type", "password");
    expect(ref.current).toBe(input);

    fireEvent.change(input, { target: { value: "secret" } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("wires error message with aria-invalid and aria-describedby", () => {
    render(<TextField label="Key name" error="Name is required" />);
    const input = screen.getByLabelText("Key name");
    expect(input).toHaveAttribute("aria-invalid", "true");
    const err = screen.getByText("Name is required");
    expect(input).toHaveAttribute("aria-describedby", err.id);
  });
});
