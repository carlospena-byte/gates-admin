/**
 * The date filter used everywhere in Finance: range chips (this month,
 * last month, this year, all, custom), the two date pickers when "custom"
 * is chosen, and a line saying exactly which dates are shown and what they
 * are compared with. `actions` sits at the right of the chips (export,
 * print, new…). Keep every period filter in Finance on this component so
 * they look and behave the same.
 */

import type { ReactNode } from "react";
import { DatePicker } from "@/components/ui/date-picker";
import { useI18n } from "@/i18n/useI18n";
import {
  periodLabel,
  RANGE_KEYS,
  rangeDates,
  type RangeKey,
} from "@/lib/financeFormat";
import { cn } from "@/lib/utils";

export interface PeriodValue {
  range: RangeKey;
  from: string;
  to: string;
}

interface PeriodFilterProps {
  value: PeriodValue;
  onChange: (next: PeriodValue) => void;
  /** Earliest date for "All" (the account's or residential's opening date). */
  openingDate?: string;
  /** Period it is compared with, when the screen compares. */
  compareTo?: [string, string] | null;
  /** Extra facts about the period, shown after the dates (e.g. "Spent: $0.00 · 0 expenses"). */
  summary?: ReactNode;
  /** Buttons at the right of the chips. */
  actions?: ReactNode;
  /** Also stays at the top while the page scrolls (long pages only; never inside a sheet or dialog). */
  sticky?: boolean;
  className?: string;
}

export function PeriodFilter({
  value,
  onChange,
  openingDate = "",
  compareTo,
  summary,
  actions,
  sticky,
  className,
}: PeriodFilterProps) {
  const { t, locale } = useI18n();

  const chip = (active: boolean) =>
    cn(
      "h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      active
        ? "border-primary bg-primary text-primary-foreground"
        : "border-input bg-gates-surface text-foreground hover:bg-accent",
    );

  return (
    <div
      className={cn(
        // Same panel everywhere; only the long Reports page also keeps it pinned while scrolling.
        "-mx-2 space-y-2 rounded-xl bg-background/90 px-2 py-3 print:hidden",
        sticky && "sticky top-0 z-20 backdrop-blur",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {RANGE_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              className={chip(value.range === key)}
              onClick={() =>
                onChange({ range: key, ...toDates(key, openingDate) })
              }
            >
              {t(`finance.statement.range.${key}`)}
            </button>
          ))}
          <button
            type="button"
            className={chip(value.range === "custom")}
            onClick={() => onChange({ ...value, range: "custom" })}
            aria-expanded={value.range === "custom"}
          >
            {t("finance.statement.range.custom")}
          </button>
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>

      {value.range === "custom" && (
        <div className="grid gap-3 sm:grid-cols-2 lg:max-w-xl">
          <DatePicker
            mode="single"
            label={t("finance.statement.from")}
            value={value.from}
            onChange={(from) =>
              onChange({ range: "custom", from, to: value.to })
            }
          />
          <DatePicker
            mode="single"
            label={t("finance.statement.to")}
            value={value.to}
            onChange={(to) =>
              onChange({ range: "custom", from: value.from, to })
            }
          />
        </div>
      )}

      <p className="text-sm" aria-live="polite">
        <span className="font-medium">
          {periodLabel(value.from, value.to, locale)}
        </span>
        {compareTo && (
          <span className="text-muted-foreground">
            {" "}
            ·{" "}
            {t("finance.reports.comparedWith", {
              period: periodLabel(compareTo[0], compareTo[1], locale),
            })}
          </span>
        )}
        {summary && <span className="text-muted-foreground"> · {summary}</span>}
      </p>
    </div>
  );
}

function toDates(
  key: Exclude<RangeKey, "custom">,
  openingDate: string,
): { from: string; to: string } {
  const [from, to] = rangeDates(key, openingDate);
  return { from, to };
}
