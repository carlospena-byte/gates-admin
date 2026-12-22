import { describe, expect, it } from "vitest";
import { previousPeriod } from "./financeFormat";

describe("previousPeriod", () => {
  it("compares the month to date with the same days of the previous month", () => {
    expect(previousPeriod("thisMonth", "2026-12-01", "2026-12-18")).toEqual(["2026-11-01", "2026-11-18"]);
  });

  it("compares a full month with the full previous month", () => {
    expect(previousPeriod("lastMonth", "2026-11-01", "2026-11-30")).toEqual(["2026-10-01", "2026-10-31"]);
  });

  it("clamps to the length of a shorter month", () => {
    expect(previousPeriod("thisMonth", "2026-03-01", "2026-03-30")).toEqual(["2026-02-01", "2026-02-28"]);
  });

  it("compares the year to date with the same days of the previous year", () => {
    expect(previousPeriod("thisYear", "2026-01-01", "2026-12-18")).toEqual(["2025-01-01", "2025-12-18"]);
  });

  it("uses the span right before a custom range", () => {
    expect(previousPeriod("custom", "2026-12-10", "2026-12-16")).toEqual(["2026-12-03", "2026-12-09"]);
  });

  it("has nothing to compare for the whole history", () => {
    expect(previousPeriod("all", "2026-01-01", "2026-12-18")).toBeNull();
  });
});
