import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FlowChart } from "@/components/finance/FlowChart";
import type { CashFlowMonth } from "@/types/finance.types";

const months: CashFlowMonth[] = [
  {
    period: "2026-10-01",
    currency: "USD",
    income: 0,
    expense: 0,
    adjustments: 0,
  },
  {
    period: "2026-11-01",
    currency: "USD",
    income: 5767.5,
    expense: 3492.41,
    adjustments: 0,
  },
  {
    period: "2026-12-01",
    currency: "USD",
    income: 4774.19,
    expense: 2964.62,
    adjustments: -14.5,
  },
];

const props = {
  months,
  currency: "USD",
  locale: "es",
  incomeLabel: "Ingresos",
  expenseLabel: "Egresos",
  netLabel: "Neto",
  ariaLabel: "Ingresos y egresos por mes",
};

describe("FlowChart", () => {
  it("gives every month a button that spells out its figures", () => {
    render(<FlowChart {...props} />);
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(3);
    expect(buttons[2].getAttribute("aria-label")).toContain("$1,795.07");
  });

  it("shows a month's detail on click and closes it on a second click", () => {
    render(<FlowChart {...props} />);
    const november = screen.getAllByRole("button")[1];
    expect(screen.queryByText("noviembre de 2026")).toBeNull();
    fireEvent.click(november);
    expect(screen.getByText("noviembre de 2026")).toBeTruthy();
    fireEvent.click(november);
    expect(screen.queryByText("noviembre de 2026")).toBeNull();
  });
});
