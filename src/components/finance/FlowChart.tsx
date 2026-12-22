/**
 * Income and expenses per month as grouped columns. Hover or focus a month
 * (or tap it) for its figures. Plain HTML/CSS so the columns can animate and
 * print; months without movement show as an empty slot instead of a $0 row.
 */

import { useMemo, useState } from "react";
import { AnimatedColumn } from "@/components/ui/animated";
import { fromIso } from "@/lib/date-iso";
import { formatMoney, roundCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { CashFlowMonth } from "@/types/finance.types";

export const INCOME_COLOR = "hsl(147 21% 26%)";
export const EXPENSE_COLOR = "hsl(41 65% 50%)";

interface FlowChartProps {
  months: CashFlowMonth[];
  currency: string;
  locale: string;
  incomeLabel: string;
  expenseLabel: string;
  netLabel: string;
  ariaLabel: string;
}

/** Rounds the top of the scale up to 1, 2, 5 or 10 × a power of ten so the grid lines read well. */
function niceMax(value: number): number {
  if (value <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(value));
  const n = value / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}

export function FlowChart({
  months,
  currency,
  locale,
  incomeLabel,
  expenseLabel,
  netLabel,
  ariaLabel,
}: FlowChartProps) {
  const [active, setActive] = useState<number | null>(null);
  const top = useMemo(
    () =>
      niceMax(Math.max(...months.map((m) => Math.max(m.income, m.expense)))),
    [months],
  );
  const compact = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
        notation: "compact",
        maximumFractionDigits: 1,
      }),
    [locale, currency],
  );
  const crowded = months.length > 12;
  const money = (value: number) => formatMoney(value, currency);

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="rounded-xl border bg-gates-surface p-4 sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span
            className="size-2.5 rounded-sm"
            style={{ backgroundColor: INCOME_COLOR }}
            aria-hidden
          />{" "}
          {incomeLabel}
        </span>
        <span className="flex items-center gap-1.5">
          <span
            className="size-2.5 rounded-sm"
            style={{ backgroundColor: EXPENSE_COLOR }}
            aria-hidden
          />{" "}
          {expenseLabel}
        </span>
      </div>

      <div className="flex gap-2">
        <div
          className="flex h-52 w-12 shrink-0 flex-col justify-between text-right text-[11px] tabular-nums text-muted-foreground"
          aria-hidden
        >
          <span className="-translate-y-1.5">{compact.format(top)}</span>
          <span>{compact.format(top / 2)}</span>
          <span className="translate-y-1.5">{compact.format(0)}</span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="relative h-52">
            <div
              className="pointer-events-none absolute inset-0 flex flex-col justify-between"
              aria-hidden
            >
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className={cn(
                    "w-full border-t",
                    i === 2
                      ? "border-border"
                      : "border-dashed border-border/70",
                  )}
                />
              ))}
            </div>
            <div className="relative flex h-full items-stretch">
              {months.map((m, index) => {
                const net = roundCents(m.income - m.expense + m.adjustments);
                const isOpen = active === index;
                const edge =
                  index < months.length / 3
                    ? "left-0"
                    : index >= (months.length * 2) / 3
                      ? "right-0"
                      : "left-1/2 -translate-x-1/2";
                const date = fromIso(m.period);
                const full = date
                  ? date.toLocaleDateString(locale, {
                      month: "long",
                      year: "numeric",
                    })
                  : m.period;
                return (
                  <button
                    key={m.period}
                    type="button"
                    className="group relative flex h-full min-w-0 flex-1 items-end justify-center gap-[3px] rounded-md px-0.5 outline-none hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring"
                    onMouseEnter={() => setActive(index)}
                    onMouseLeave={() => setActive(null)}
                    onFocus={() => setActive(index)}
                    onBlur={() => setActive(null)}
                    onClick={() => setActive(isOpen ? null : index)}
                    aria-label={`${full}: ${incomeLabel} ${money(m.income)}, ${expenseLabel} ${money(m.expense)}, ${netLabel} ${money(net)}`}
                  >
                    <div className="flex h-full w-full max-w-4 items-end">
                      <AnimatedColumn
                        pct={(m.income / top) * 100}
                        color={INCOME_COLOR}
                      />
                    </div>
                    <div className="flex h-full w-full max-w-4 items-end">
                      <AnimatedColumn
                        pct={(m.expense / top) * 100}
                        color={EXPENSE_COLOR}
                      />
                    </div>
                    {isOpen && (
                      <div
                        className={cn(
                          "pointer-events-none absolute top-1 z-10 w-48 rounded-lg border bg-popover p-3 text-left text-xs shadow-lg",
                          edge,
                        )}
                      >
                        <p className="mb-1.5 text-sm font-semibold first-letter:uppercase">
                          {full}
                        </p>
                        <dl className="space-y-1">
                          <div className="flex justify-between gap-3">
                            <dt className="text-muted-foreground">
                              {incomeLabel}
                            </dt>
                            <dd className="tabular-nums">{money(m.income)}</dd>
                          </div>
                          <div className="flex justify-between gap-3">
                            <dt className="text-muted-foreground">
                              {expenseLabel}
                            </dt>
                            <dd className="tabular-nums">{money(m.expense)}</dd>
                          </div>
                          <div className="flex justify-between gap-3 border-t pt-1 font-semibold">
                            <dt>{netLabel}</dt>
                            <dd
                              className={cn(
                                "tabular-nums",
                                net < 0 && "text-destructive",
                              )}
                            >
                              {money(net)}
                            </dd>
                          </div>
                        </dl>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-1.5 flex" aria-hidden>
            {months.map((m, index) => {
              const date = fromIso(m.period);
              const short = date
                ? date
                    .toLocaleDateString(locale, { month: "short" })
                    .replace(".", "")
                : m.period;
              const showYear =
                date !== null && (index === 0 || date.getMonth() === 0);
              const hidden = crowded && index % 2 === 1;
              return (
                <div
                  key={m.period}
                  className="min-w-0 flex-1 text-center text-[11px] leading-tight text-muted-foreground"
                >
                  <span
                    className={cn(
                      "block truncate capitalize",
                      hidden && "invisible",
                    )}
                  >
                    {short}
                  </span>
                  <span
                    className={cn(
                      "block text-[10px] opacity-70",
                      (!showYear || hidden) && "invisible",
                    )}
                  >
                    {date?.getFullYear()}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
