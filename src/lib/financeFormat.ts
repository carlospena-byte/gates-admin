/** Date, time and search helpers shared by the finance screens. */

import { fromIso, toIso } from "@/lib/date-iso";

export type RangeKey = "thisMonth" | "lastMonth" | "thisYear" | "all" | "custom";
export type DirectionFilter = "all" | "in" | "out";

export const RANGE_KEYS: Exclude<RangeKey, "custom">[] = ["thisMonth", "lastMonth", "thisYear", "all"];

/** [from, to] dates of a quick range. "all" starts at the account's opening date. */
export function rangeDates(key: Exclude<RangeKey, "custom">, openingDate: string): [string, string] {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  switch (key) {
    case "thisMonth":
      return [toIso(new Date(y, m, 1)), toIso(now)];
    case "lastMonth":
      return [toIso(new Date(y, m - 1, 1)), toIso(new Date(y, m, 0))];
    case "thisYear":
      return [toIso(new Date(y, 0, 1)), toIso(now)];
    case "all":
      return [openingDate, toIso(now)];
  }
}

/** "Dec 17, 2026 · 3:42 PM" from a timestamp, in the viewer's time zone. */
export function dateTime(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" })} · ${date.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })}`;
}

/** Lowercase without accents, so "reparacion" finds "Reparación". */
export function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** "Dec 17, 2026 · 3:42 PM" in the UI language: the day the money moved and when it was registered. */
export function stamp(row: { occurred_on: string; created_at: string }, locale: string): string {
  const date = fromIso(row.occurred_on);
  const day = date ? date.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" }) : row.occurred_on;
  const created = new Date(row.created_at);
  const time = Number.isNaN(created.getTime()) ? "" : created.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  return time ? `${day} · ${time}` : day;
}

/** "Thursday, Dec 17" in the UI language. */
export function dayLabel(iso: string, locale: string): string {
  const date = fromIso(iso);
  return date ? date.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" }) : iso;
}


/**
 * The period to compare against. Calendar ranges shift by whole months (or a
 * year) and keep the same elapsed days, so "Dec 1–18" is compared with
 * "Nov 1–18", not with a full month. Custom ranges use the span right before.
 */
export function previousPeriod(range: RangeKey, from: string, to: string): [string, string] | null {
  if (range === "all") return null;
  const f = fromIso(from);
  const t = fromIso(to);
  if (!f || !t || t < f) return null;

  if (range !== "custom") {
    const months = range === "thisYear" ? 12 : 1;
    const prevFrom = new Date(f.getFullYear(), f.getMonth() - months, f.getDate());
    const lastOfTarget = new Date(t.getFullYear(), t.getMonth() - months + 1, 0);
    const toIsLastOfMonth = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate() === t.getDate();
    const prevTo = toIsLastOfMonth ? lastOfTarget : new Date(lastOfTarget.getFullYear(), lastOfTarget.getMonth(), Math.min(t.getDate(), lastOfTarget.getDate()));
    return [toIso(prevFrom), toIso(prevTo)];
  }

  const days = Math.round((t.getTime() - f.getTime()) / 86_400_000) + 1;
  const prevTo = new Date(f.getFullYear(), f.getMonth(), f.getDate() - 1);
  const prevFrom = new Date(prevTo.getFullYear(), prevTo.getMonth(), prevTo.getDate() - days + 1);
  return [toIso(prevFrom), toIso(prevTo)];
}

/** "Dec 1 – 18" / "1–18 dic" (or across months) in the UI language. */
export function periodLabel(from: string, to: string, locale: string): string {
  const f = fromIso(from);
  const t = fromIso(to);
  if (!f || !t) return `${from} – ${to}`;
  const format = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });
  return format.formatRange(f, t);
}
