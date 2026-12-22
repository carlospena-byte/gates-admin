import { describe, expect, it } from "vitest";
import { cumulative, dailyTotals } from "./spendSeries";

const row = (occurred_on: string, amount: number, extra: Partial<{ status: string; currency: string }> = {}) => ({
  occurred_on,
  amount,
  status: "posted",
  currency: "USD",
  ...extra,
});

describe("dailyTotals", () => {
  it("fills every day of the range and sums same-day expenses", () => {
    const result = dailyTotals([row("2026-12-02", 10), row("2026-12-02", 5.5), row("2026-12-04", 3)], "2026-12-01", "2026-12-04", "USD");
    expect(result.dates).toEqual(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]);
    expect(result.values).toEqual([0, 15.5, 0, 3]);
  });

  it("ignores voided rows and other currencies", () => {
    const result = dailyTotals([row("2026-12-01", 10, { status: "voided" }), row("2026-12-01", 7, { currency: "GTQ" }), row("2026-12-01", 2)], "2026-12-01", "2026-12-01", "USD");
    expect(result.values).toEqual([2]);
  });

  it("returns nothing for an invalid range", () => {
    expect(dailyTotals([], "2026-12-05", "2026-12-01", "USD")).toEqual({ dates: [], values: [] });
  });
});

describe("cumulative", () => {
  it("adds up day by day", () => {
    expect(cumulative([0, 15.5, 0, 3])).toEqual([0, 15.5, 15.5, 18.5]);
  });
});
