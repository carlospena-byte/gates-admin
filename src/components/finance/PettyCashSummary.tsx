/**
 * Petty cash summary for a period: what was spent and replenished, what is
 * left in the fund, where the money went (by category) and how the cash
 * counts came out. Figures come from the server report, so they cover every
 * movement, not just the first page of a list.
 */

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { EXPENSE_COLOR } from "@/components/finance/FlowChart";
import {
  PeriodFilter,
  type PeriodValue,
} from "@/components/finance/PeriodFilter";
import { Spinner } from "@/components/LoadingStates";
import { AnimatedBar, AnimatedNumber } from "@/components/ui/animated";
import { useCategoryLabel } from "@/hooks/useCategoryLabel";
import { useI18n } from "@/i18n/useI18n";
import { financeErrorMessage } from "@/lib/financeErrors";
import { previousPeriod, rangeDates } from "@/lib/financeFormat";
import { formatMoney, roundCents, sumMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { financeService } from "@/services";
import type {
  FinAccount,
  FinCategory,
  PettyCashSummary as Summary,
} from "@/types/finance.types";

interface PettyCashSummaryProps {
  account: FinAccount;
  categories: FinCategory[];
  /** Bump to reload (a movement was registered elsewhere). */
  refreshKey: number;
}

export function PettyCashSummary({
  account,
  categories,
  refreshKey,
}: PettyCashSummaryProps) {
  const { t, locale } = useI18n();
  const label = useCategoryLabel();
  const [period, setPeriod] = useState<PeriodValue>(() => {
    const [from, to] = rangeDates("thisMonth", "");
    return { range: "thisMonth", from, to };
  });
  const [summary, setSummary] = useState<Summary | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const { from, to } = period;

  useEffect(() => {
    if (!from || !to || to < from) return;
    let stale = false;
    setIsLoading(true);
    void (async () => {
      const result = await financeService.getPettyCashSummary(
        account.id,
        from,
        to,
      );
      if (stale) return;
      setIsLoading(false);
      if (result.success) setSummary(result.data);
      else toast.error(financeErrorMessage(result.error.message, t));
    })();
    return () => {
      stale = true;
    };
  }, [account.id, from, to, refreshKey, t]);

  const categoryName = useMemo(() => {
    const byId = new Map(categories.map((c) => [c.id, c]));
    return (id: string | null) => {
      const category = id ? byId.get(id) : undefined;
      return category ? label(category) : t("finance.reports.uncategorized");
    };
  }, [categories, label, t]);

  const currency = summary?.currency ?? account.currency;
  const money = (value: number) => formatMoney(value, currency);
  const fund = summary?.float_amount ?? 0;
  const balance = summary?.balance ?? account.balance;
  const low = fund > 0 && balance <= fund * 0.25;
  const fundPct =
    fund > 0 ? Math.min(100, Math.max(0, (balance / fund) * 100)) : 0;
  const counts = summary?.cash_counts ?? [];
  const countsDifference = roundCents(
    sumMoney(counts.map((c) => c.difference)),
  );
  const categoriesList = summary?.by_category ?? [];
  const spent = summary?.spent ?? 0;
  const dateFmt = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString(locale, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });

  return (
    <div className="space-y-5">
      <PeriodFilter
        value={period}
        onChange={setPeriod}
        openingDate={account.opening_date}
        compareTo={previousPeriod(period.range, from, to)}
      />

      {isLoading && !summary ? (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      ) : (
        <div className={cn("space-y-5", isLoading && "opacity-60")}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border bg-gates-surface p-4">
              <p className="text-xs font-medium text-muted-foreground">
                {t("finance.petty.summary.spent")}
              </p>
              <p className="mt-0.5 text-2xl font-semibold tabular-nums">
                <AnimatedNumber value={spent} format={money} />
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {t("finance.expenses.count", {
                  count: categoriesList.reduce((n, c) => n + c.count, 0),
                })}
              </p>
            </div>
            <div className="rounded-xl border bg-gates-surface p-4">
              <p className="text-xs font-medium text-muted-foreground">
                {t("finance.petty.summary.replenished")}
              </p>
              <p className="mt-0.5 text-2xl font-semibold tabular-nums">
                <AnimatedNumber
                  value={summary?.replenished ?? 0}
                  format={money}
                />
              </p>
            </div>
            <div
              className={cn(
                "rounded-xl border p-4",
                low
                  ? "border-destructive/40 bg-destructive/5"
                  : "bg-gates-surface",
              )}
            >
              <p className="text-xs font-medium text-muted-foreground">
                {t("finance.petty.summary.available")}
              </p>
              <p
                className={cn(
                  "mt-0.5 text-2xl font-semibold tabular-nums",
                  low && "text-destructive",
                )}
              >
                <AnimatedNumber value={balance} format={money} />
              </p>
              {fund > 0 && (
                <div className="mt-2 space-y-1">
                  <AnimatedBar
                    pct={fundPct}
                    color={low ? "hsl(var(--destructive))" : "hsl(147 21% 26%)"}
                  />
                  <p className="text-xs text-muted-foreground">
                    {t("finance.summary.petty.of", { float: money(fund) })}
                    {low && (
                      <span className="ml-2 font-semibold text-destructive">
                        {t("finance.petty.low")}
                      </span>
                    )}
                  </p>
                </div>
              )}
            </div>
            <div className="rounded-xl border bg-gates-surface p-4">
              <p className="text-xs font-medium text-muted-foreground">
                {t("finance.petty.summary.countsDifference")}
              </p>
              <p
                className={cn(
                  "mt-0.5 text-2xl font-semibold tabular-nums",
                  countsDifference < 0 && "text-destructive",
                )}
              >
                <AnimatedNumber value={countsDifference} format={money} />
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {t("finance.petty.summary.countsCount", {
                  count: counts.length,
                })}
              </p>
            </div>
          </div>

          <div className="grid items-start gap-5 lg:grid-cols-2">
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">
                {t("finance.petty.summary.byCategory")}
              </h3>
              {categoriesList.length === 0 ? (
                <p className="rounded-xl border bg-gates-surface px-4 py-6 text-center text-sm text-muted-foreground">
                  {t("finance.petty.summary.noExpenses")}
                </p>
              ) : (
                <ul className="divide-y overflow-hidden rounded-xl border bg-gates-surface">
                  {categoriesList.map((line) => (
                    <li
                      key={line.category_id ?? "none"}
                      className="space-y-1.5 px-4 py-3"
                    >
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="min-w-0 truncate font-medium">
                          {categoryName(line.category_id)}
                        </span>
                        <span className="shrink-0 tabular-nums">
                          <AnimatedNumber value={line.total} format={money} />
                          <span className="ml-2 text-xs text-muted-foreground">
                            {spent > 0
                              ? `${Math.round((line.total / spent) * 100)}%`
                              : ""}
                          </span>
                        </span>
                      </div>
                      <AnimatedBar
                        pct={spent > 0 ? (line.total / spent) * 100 : 0}
                        color={EXPENSE_COLOR}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold">
                {t("finance.petty.summary.counts")}
              </h3>
              {counts.length === 0 ? (
                <p className="rounded-xl border bg-gates-surface px-4 py-6 text-center text-sm text-muted-foreground">
                  {t("finance.petty.summary.noCounts")}
                </p>
              ) : (
                <ul className="divide-y overflow-hidden rounded-xl border bg-gates-surface">
                  {counts.map((count, index) => (
                    <li
                      key={`${count.counted_on}-${index}`}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium">
                          {dateFmt(count.counted_on)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {t("finance.petty.counts.line", {
                            expected: money(count.expected),
                            counted: money(count.counted),
                          })}
                        </p>
                      </div>
                      <p
                        className={cn(
                          "shrink-0 text-sm font-semibold tabular-nums",
                          count.difference === 0
                            ? "text-gates-text-brand"
                            : count.difference < 0
                              ? "text-destructive"
                              : "text-amber-700",
                        )}
                      >
                        {count.difference === 0
                          ? t("finance.cashCount.balanced")
                          : `${count.difference > 0 ? "+" : "−"}${money(Math.abs(count.difference))}`}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
