import { describe, expect, it } from "vitest";
import { contractStatus } from "@/lib/payeeContract";

describe("contractStatus", () => {
  it("says nothing without an end date or with plenty of time left", () => {
    expect(contractStatus(null, "2026-12-20")).toBeNull();
    expect(contractStatus("2027-03-01", "2026-12-20")).toBeNull();
  });

  it("warns within 30 days, including the last day", () => {
    expect(contractStatus("2027-01-19", "2026-12-20")).toEqual({ state: "expiring", days: 30 });
    expect(contractStatus("2026-12-20", "2026-12-20")).toEqual({ state: "expiring", days: 0 });
    expect(contractStatus("2027-01-20", "2026-12-20")).toBeNull();
  });

  it("flags expired contracts with how long ago", () => {
    expect(contractStatus("2026-12-10", "2026-12-20")).toEqual({ state: "expired", days: 10 });
  });
});
