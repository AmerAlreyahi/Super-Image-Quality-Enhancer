import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatusChip } from "./StatusChip";
import { STATUS_MAP, type StatusKey } from "./status";

describe("StatusChip", () => {
  const keys = Object.keys(STATUS_MAP) as StatusKey[];

  it.each(keys)("renders icon and word label for status '%s'", (status) => {
    const { container } = render(<StatusChip status={status} />);
    expect(screen.getByText(STATUS_MAP[status].label)).toBeInTheDocument();
    const svg = container.querySelector("svg[aria-hidden='true']");
    expect(svg).not.toBeNull();
  });

  it("supports an explicit label override while preserving icon", () => {
    const { container } = render(<StatusChip status="finished" label="Done" />);
    expect(screen.getByText("Done")).toBeInTheDocument();
    expect(container.querySelector("svg[aria-hidden='true']")).not.toBeNull();
  });
});
