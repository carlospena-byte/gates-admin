/** Daily series for the expenses chart. */

import { fromIso, toIso } from "@/lib/date-iso";

export interface SeriesRow {
  occurred_on: string;
  amount: number;
  status: string;
  currency: string;
}

/** Spend per calendar day from `from` to `to` (inclusive), voided rows ignored. */
export function dailyTotals(rows: SeriesRow[], from: string, to: string, currency: string): { dates: string[]; values: number[] } {
  const start = fromIso(from);
  const end = fromIso(to);
  if (!start || !end || end < start) return { dates: [], values: [] };

  const byDay = new Map<string, number>();
  for (const row of rows) {
    if (row.status === "voided" || row.currency !== currency) continue;
    byDay.set(row.occurred_on, (byDay.get(row.occurred_on) ?? 0) + row.amount);
  }

  const dates: string[] = [];
  const values: number[] = [];
  for (let d = new Date(start); d <= end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    const iso = toIso(d);
    dates.push(iso);
    values.push(Math.round((byDay.get(iso) ?? 0) * 100) / 100);
  }
  return { dates, values };
}

export function cumulative(values: number[]): number[] {
  let sum = 0;
  return values.map((v) => Math.round((sum += v) * 100) / 100);
}
