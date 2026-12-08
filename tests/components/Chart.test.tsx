// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Chart } from "@/components/Chart";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
// Recharts draws nothing without a measured size; stand in for the plot and report which bar was clicked.
const clicked = { label: undefined as string | undefined };
vi.mock("recharts", () => {
  const Nothing = () => null;
  return {
    ResponsiveContainer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    ComposedChart: ({ onClick }: { onClick?: (s: { activeLabel?: string }) => void }) => (
      <button type="button" onClick={() => onClick?.({ activeLabel: clicked.label })}>plot</button>
    ),
    Area: Nothing, Bar: Nothing, CartesianGrid: Nothing, Line: Nothing, ReferenceLine: Nothing, Tooltip: Nothing, XAxis: Nothing, YAxis: Nothing,
  };
});

const series = [{ key: "amount", label: "Amount", kind: "bar" as const }];
const click = (label?: string) => {
  clicked.label = label;
  fireEvent.click(screen.getByRole("button", { name: "plot" }));
};

beforeEach(() => push.mockClear());

describe("Chart drill-down", () => {
  it("opens the clicked bar, encoding its value", () => {
    render(<Chart data={[{ bucket: "90+ days", amount: 100 }]} x="bucket" xKind="text" fmt="usd" series={series} drill="/drill/receivables?x={x}" />);
    click("90+ days");
    expect(push).toHaveBeenCalledWith("/drill/receivables?x=90%2B%20days");
    expect(screen.getByRole("link", { name: "90+ days" })).toHaveAttribute("href", "/drill/receivables?x=90%2B%20days");
  });

  it("can link by another field than the one on the axis", () => {
    render(<Chart data={[{ name: "1 Example St", id: 7, amount: 100 }]} x="name" xKind="text" fmt="usd" series={series} drill="/pnl?e=p:{x}" drillKey="id" />);
    click("1 Example St");
    expect(push).toHaveBeenCalledWith("/pnl?e=p:7");
  });

  it("stays put for a click outside the bars, or a chart with no drill", () => {
    const { unmount } = render(<Chart data={[{ month: "2000-01", amount: 1 }]} x="month" fmt="usd" series={series} drill="/drill/parking?x={x}" />);
    click(undefined);
    unmount();
    render(<Chart data={[{ month: "2000-01", amount: 1 }]} x="month" fmt="usd" series={series} />);
    click("2000-01");
    expect(push).not.toHaveBeenCalled();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
