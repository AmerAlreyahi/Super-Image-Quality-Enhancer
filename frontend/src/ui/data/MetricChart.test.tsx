import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MetricChart } from "./MetricChart";

describe("MetricChart", () => {
  it("renders SVG chart with axis ticks, baseline, current marker, and nowLabel", () => {
    const { container } = render(
      <MetricChart
        series={[
          { x: 1, y: 24.1 },
          { x: 7, y: 29.4 },
          { x: 14, y: 31.8 },
        ]}
        baseline={30.6}
        xTicks={[1, 14, 27, 40]}
        yTicks={[25, 28, 31, 34]}
        xMax={40}
        nowLabel="31.8 dB now"
        ariaLabel="PSNR rises from 24.1 dB to 31.8 dB"
      />,
    );

    const svg = screen.getByRole("img", { name: "PSNR rises from 24.1 dB to 31.8 dB" });
    expect(svg).toBeInTheDocument();
    expect(screen.getByText("31.8 dB now")).toBeInTheDocument();
    expect(screen.getByText("40")).toBeInTheDocument();
    expect(screen.getByText("34")).toBeInTheDocument();
    expect(container.querySelector("circle")).not.toBeNull();
  });

  it("renders empty placeholder text when series is empty", () => {
    render(<MetricChart series={[]} ariaLabel="Empty metric chart" />);
    expect(screen.getByRole("img", { name: "Empty metric chart" })).toBeInTheDocument();
    expect(screen.getByText("No metrics recorded yet")).toBeInTheDocument();
  });
});
