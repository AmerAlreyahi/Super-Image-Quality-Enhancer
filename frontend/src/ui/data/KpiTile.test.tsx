import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { KpiTile } from "./KpiTile";

describe("KpiTile", () => {
  it("renders label, value, unit, note, and sparkline when points are given", () => {
    const { container } = render(
      <KpiTile label="Jobs today" value={18} unit="finished" note="2 failed" points={[0.2, 0.5, 0.4, 0.8]} />,
    );

    expect(screen.getByText("Jobs today")).toBeInTheDocument();
    expect(screen.getByText("18")).toBeInTheDocument();
    expect(screen.getByText("finished")).toBeInTheDocument();
    expect(screen.getByText("2 failed")).toBeInTheDocument();
    expect(container.querySelector("svg[aria-hidden='true']")).not.toBeNull();
  });

  it("omits sparkline when no points are provided", () => {
    const { container } = render(<KpiTile label="GPU time" value="–" />);
    expect(screen.getByText("GPU time")).toBeInTheDocument();
    expect(screen.getByText("–")).toBeInTheDocument();
    expect(container.querySelector("svg")).toBeNull();
  });
});
