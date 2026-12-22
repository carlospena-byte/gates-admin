import { describe, expect, it } from "vitest";
import {
  addDays,
  billDueState,
  daysBetween,
  dueDateFromTerms,
  monthStart,
  recurringAppliesTo,
  recurringDueDate,
} from "./billDue";

describe("billDue", () => {
  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-20", 30)).toBe("2027-01-19");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("counts whole days between dates", () => {
    expect(daysBetween("2026-12-20", "2026-12-25")).toBe(5);
    expect(daysBetween("2026-12-20", "2026-12-15")).toBe(-5);
    expect(daysBetween("2026-12-20", "2026-12-20")).toBe(0);
  });

  it("classifies an open bill against today", () => {
    expect(billDueState("2026-12-15", "2026-12-20")).toEqual({
      state: "overdue",
      days: 5,
    });
    expect(billDueState("2026-12-20", "2026-12-20")).toEqual({
      state: "today",
      days: 0,
    });
    expect(billDueState("2026-12-27", "2026-12-20")).toEqual({
      state: "soon",
      days: 7,
    });
    expect(billDueState("2026-12-28", "2026-12-20")).toEqual({
      state: "later",
      days: 8,
    });
  });

  it("derives the due date from payment terms", () => {
    expect(dueDateFromTerms("2026-12-20", 15)).toBe("2027-01-04");
    expect(dueDateFromTerms("2026-12-20", 0)).toBe("2026-12-20");
    expect(dueDateFromTerms("2026-12-20", null)).toBe("2026-12-20");
  });

  it("finds month starts and clamps the due day to the month's length", () => {
    expect(monthStart("2026-12-17")).toBe("2026-12-01");
    expect(monthStart("2026-12-17", 1)).toBe("2027-01-01");
    expect(recurringDueDate("2027-02-01", 31)).toBe("2027-02-28");
    expect(recurringDueDate("2026-12-01", 5)).toBe("2026-12-05");
  });

  it("says whether a template runs in a month", () => {
    const base = { is_active: true, day_of_month: 5, start_on: "2026-01-01", end_on: null };
    expect(recurringAppliesTo(base, "2026-12-01")).toBe(true);
    expect(recurringAppliesTo({ ...base, is_active: false }, "2026-12-01")).toBe(false);
    expect(recurringAppliesTo({ ...base, start_on: "2027-02-01" }, "2027-01-01")).toBe(false);
    expect(recurringAppliesTo({ ...base, end_on: "2026-11-30" }, "2026-12-01")).toBe(false);
    expect(recurringAppliesTo({ ...base, end_on: "2026-12-04" }, "2026-12-01")).toBe(false);
  });
});
