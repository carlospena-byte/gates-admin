/**
 * Single public price (same as the vecinoo.app landing): no plans.
 * Keep LIST_PRICE_PER_UNIT / MIN_MONTHLY_PRICE in sync with vecinoo-landing/index.html.
 */
export const LIST_PRICE_PER_UNIT = 3.5;
export const MIN_MONTHLY_PRICE = 140;

/**
 * Lowest per-unit price an admin may agree with a residential. Keep in sync
 * with MIN_PRICE_PER_UNIT in supabase/functions/create-residential/index.ts.
 */
export const MIN_NEGOTIATED_PRICE_PER_UNIT = 0.01;

/** Agreed price per unit for a residential: its negotiated price, else the list price. */
export function effectivePricePerUnit(pricePerUnitOverride?: number | null): number {
  return pricePerUnitOverride ?? LIST_PRICE_PER_UNIT;
}

/**
 * monthly total = max(pricePerUnit * unitCount, MIN_MONTHLY_PRICE) at the list price.
 * A negotiated price (override) replaces the monthly minimum: total = override * unitCount.
 * Keep in sync with _generate_residential_invoices (supabase migration 20261215000200).
 */
export function computeMonthlyPrice(unitCount: number, pricePerUnitOverride?: number | null): number {
  const total = effectivePricePerUnit(pricePerUnitOverride) * unitCount;
  return pricePerUnitOverride == null ? Math.max(total, MIN_MONTHLY_PRICE) : total;
}

/** Months a single invoice may cover. Keep in sync with residentials_billing_interval_check. */
export const BILLING_INTERVALS = [1, 2, 3, 4, 6, 12] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];
export const DEFAULT_BILLING_INTERVAL: BillingInterval = 1;

/** Amount of one invoice: the monthly total times the months it covers. */
export function computeInvoiceAmount(unitCount: number, intervalMonths: number, pricePerUnitOverride?: number | null): number {
  return computeMonthlyPrice(unitCount, pricePerUnitOverride) * intervalMonths;
}
