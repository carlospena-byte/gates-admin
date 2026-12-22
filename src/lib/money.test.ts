import { describe, expect, it } from "vitest";
import { currencySymbol, formatMoney, parseAmount, roundCents, signedAmount, sumMoney } from "@/lib/money";

describe("money", () => {
  it("formats in the given currency and tolerates unknown codes", () => {
    expect(formatMoney(1234.5, "USD")).toBe("$1,234.50");
    expect(formatMoney(null)).toBe("—");
    expect(formatMoney(10, "ZZZ9")).toContain("10.00");
  });

  it("signs by direction", () => {
    expect(signedAmount("in", 5)).toBe(5);
    expect(signedAmount("out", 5)).toBe(-5);
  });

  it("sums without float drift", () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(sumMoney([0.1, 0.2])).toBe(0.3);
    expect(sumMoney([])).toBe(0);
    expect(roundCents(1.005)).toBe(1.01);
  });

  it("parses typed amounts", () => {
    expect(parseAmount("1,250.50")).toBe(1250.5);
    expect(parseAmount("  75 ")).toBe(75);
    expect(parseAmount(".5")).toBe(0.5);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("-5")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("1.2.3")).toBeNull();
  });

  it("gives the currency symbol", () => {
    expect(currencySymbol("USD")).toBe("$");
    expect(currencySymbol("ZZZ9")).toBe("ZZZ9");
  });
});
