/**
 * Money helpers for the finance module. Amounts are `numeric(12,2)` in the
 * database and plain JS numbers here; every figure is paired with an ISO 4217
 * currency so the UI is ready for residentials outside USD.
 */

/** Currencies a residential can be set up with. Only USD is open today; the rest are listed for the expansion. */
export const SUPPORTED_CURRENCIES = ["USD"] as const;
export const DEFAULT_CURRENCY = "USD";

export function formatMoney(value: number | null | undefined, currency: string = DEFAULT_CURRENCY): string {
  if (value === null || value === undefined) return "—";
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(value);
  } catch {
    // Unknown currency code: show the number with the code instead of failing.
    return `${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)} ${currency}`;
  }
}

/** +amount for money in, -amount for money out. */
export function signedAmount(direction: "in" | "out", amount: number): number {
  return direction === "in" ? amount : -amount;
}

/** Rounds to cents, avoiding binary float drift when summing amounts. */
export function roundCents(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Sums amounts without float drift. */
export function sumMoney(values: number[]): number {
  return roundCents(values.reduce((total, v) => total + Math.round(v * 100), 0) / 100);
}

/** Parses a user-typed amount ("1,250.50" or "1250.5"); null when not a valid non-negative number. */
export function parseAmount(input: string): number | null {
  const cleaned = input.trim().replace(/,/g, "");
  if (cleaned === "" || !/^\d*\.?\d+$|^\d+\.$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? roundCents(value) : null;
}

/** The currency's symbol ("$" for USD), falling back to the code for unknown currencies. */
export function currencySymbol(currency: string = DEFAULT_CURRENCY): string {
  try {
    const part = new Intl.NumberFormat("en-US", { style: "currency", currency, currencyDisplay: "narrowSymbol" })
      .formatToParts(0)
      .find((p) => p.type === "currency");
    return part?.value ?? currency;
  } catch {
    return currency;
  }
}
