/** Due-date helpers for supplier bills. Dates are ISO `YYYY-MM-DD` strings. */

import { fromIso, toIso } from "@/lib/date-iso";

/** Days within which an open bill counts as "due soon". */
export const BILL_DUE_SOON_DAYS = 7;

/** `iso` moved by whole days (may be negative); returns the input if it isn't a date. */
export function addDays(iso: string, days: number): string {
  const date = fromIso(iso);
  if (!date) return iso;
  date.setDate(date.getDate() + days);
  return toIso(date);
}

/** Whole days from `from` to `to` (positive when `to` is later). */
export function daysBetween(from: string, to: string): number {
  const a = fromIso(from);
  const b = fromIso(to);
  if (!a || !b) return 0;
  return Math.round(
    (Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) -
      Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) /
      86_400_000,
  );
}

export type BillDueState = "overdue" | "today" | "soon" | "later";

/** Where an open bill stands against `today`; `days` is how far from the due date (always >= 0). */
export function billDueState(
  dueOn: string,
  today: string,
): { state: BillDueState; days: number } {
  const diff = daysBetween(today, dueOn);
  if (diff < 0) return { state: "overdue", days: -diff };
  if (diff === 0) return { state: "today", days: 0 };
  if (diff <= BILL_DUE_SOON_DAYS) return { state: "soon", days: diff };
  return { state: "later", days: diff };
}

/** The due date a supplier's payment terms give to a bill issued on `issuedOn` (same day when none). */
export function dueDateFromTerms(
  issuedOn: string,
  termsDays: number | null | undefined,
): string {
  return addDays(issuedOn, termsDays ?? 0);
}

/** First day (ISO) of the month `iso` falls in, moved by `months`. */
export function monthStart(iso: string, months = 0): string {
  const date = fromIso(iso);
  if (!date) return iso;
  return toIso(new Date(date.getFullYear(), date.getMonth() + months, 1));
}

/** Due date of a template in the month starting `month`: its day, or the month's last day when shorter. */
export function recurringDueDate(month: string, dayOfMonth: number): string {
  const start = fromIso(month);
  if (!start) return month;
  const lastDay = new Date(
    start.getFullYear(),
    start.getMonth() + 1,
    0,
  ).getDate();
  return toIso(
    new Date(
      start.getFullYear(),
      start.getMonth(),
      Math.min(dayOfMonth, lastDay),
    ),
  );
}

/** Whether a template runs in the month starting `month` (active and its due date inside its dates). */
export function recurringAppliesTo(
  template: {
    is_active: boolean;
    day_of_month: number;
    start_on: string;
    end_on: string | null;
  },
  month: string,
): boolean {
  if (!template.is_active) return false;
  const due = recurringDueDate(month, template.day_of_month);
  return (
    due >= template.start_on &&
    (template.end_on === null || due <= template.end_on)
  );
}
