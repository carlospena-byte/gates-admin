/**
 * Monthly budget per category, next to what was really spent or collected.
 * Typing an amount saves it for the chosen month (or for the whole year while
 * "apply to every month" is on). Expenses show what is left; income shows
 * how much of the target has come in.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AnimatedBar, AnimatedNumber } from "@/components/ui/animated";
import { Spinner } from "@/components/LoadingStates";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useCategoryLabel } from "@/hooks/useCategoryLabel";
import { useI18n } from "@/i18n/useI18n";
import { financeErrorMessage } from "@/lib/financeErrors";
import { formatMoney, roundCents, sumMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { financeService } from "@/services";
import type { BudgetVsActual, FinCategory } from "@/types/finance.types";

interface BudgetTabProps {
  residentialId: string;
  currency: string;
  categories: FinCategory[];
  canManage: boolean;
}

type Kind = "expense" | "income";

const pad = (n: number) => String(n).padStart(2, "0");

function Bar({
  pct,
  color,
  thick,
}: {
  pct: number;
  color: string;
  thick?: boolean;
}) {
  return <AnimatedBar pct={pct} color={color} thick={thick} minPct={2} />;
}

export function BudgetTab({
  residentialId,
  currency,
  categories,
  canManage,
}: BudgetTabProps) {
  const { t, locale } = useI18n();
  const label = useCategoryLabel();
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [applyToYear, setApplyToYear] = useState(true);
  const [data, setData] = useState<BudgetVsActual | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await financeService.getBudgetVsActual(residentialId, year);
    if (result.success) setData(result.data);
    else toast.error(financeErrorMessage(result.error.message, t));
  }, [residentialId, year, t]);

  useEffect(() => {
    let stale = false;
    setIsLoading(true);
    void (async () => {
      await load();
      if (!stale) setIsLoading(false);
    })();
    return () => {
      stale = true;
    };
  }, [load]);

  const byCategory = useMemo(
    () => new Map((data?.rows ?? []).map((r) => [r.category_id, r])),
    [data],
  );

  // Every active category (so any of them can be budgeted), plus hidden ones that have figures this year.
  const listFor = (kind: Kind) =>
    categories
      .filter((c) => c.kind === kind && (c.is_active || byCategory.has(c.id)))
      .sort(
        (a, b) =>
          a.sort_order - b.sort_order ||
          label(a).localeCompare(label(b), locale),
      );

  const figures = (categoryId: string) => {
    const row = byCategory.get(categoryId);
    const current = row?.months[month - 1];
    return {
      budget: current?.budget ?? 0,
      actual: current?.actual ?? 0,
      yearBudget: sumMoney((row?.months ?? []).map((m) => m.budget)),
      yearActual: sumMoney((row?.months ?? []).map((m) => m.actual)),
    };
  };

  const save = async (category: FinCategory, raw: string, previous: number) => {
    const text = raw.trim();
    const amount = text === "" ? null : Number(text);
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) {
      toast.error(t("finance.budget.invalidAmount"));
      return;
    }
    if ((amount ?? 0) === previous) return;
    setSavingId(category.id);
    const result = await financeService.setBudget({
      residentialId,
      categoryId: category.id,
      period: `${year}-${pad(month)}-01`,
      amount,
      applyToYear,
    });
    if (!result.success)
      toast.error(financeErrorMessage(result.error.message, t));
    await load();
    setSavingId(null);
  };

  const monthName = (m: number) =>
    new Date(2000, m - 1, 1).toLocaleDateString(locale, { month: "long" });
  const money = (value: number) => formatMoney(value, currency);
  const years = [
    today.getFullYear() - 2,
    today.getFullYear() - 1,
    today.getFullYear(),
    today.getFullYear() + 1,
  ];

  const totalsFor = (kind: Kind) => {
    const list = listFor(kind).map((c) => figures(c.id));
    return {
      budget: sumMoney(list.map((f) => f.budget)),
      actual: sumMoney(list.map((f) => f.actual)),
      yearBudget: sumMoney(list.map((f) => f.yearBudget)),
      yearActual: sumMoney(list.map((f) => f.yearActual)),
    };
  };

  /** Bar color: money out turns gold near the limit and red past it; money in is always green. */
  const barColor = (kind: Kind, pct: number) => {
    if (kind === "income") return "hsl(147 21% 26%)";
    if (pct > 100) return "hsl(var(--destructive))";
    if (pct >= 80) return "hsl(41 65% 50%)";
    return "hsl(147 21% 26%)";
  };

  /** What the row says about its figures, without ever showing a scary negative for "no budget yet". */
  const statusOf = (
    kind: Kind,
    budget: number,
    actual: number,
  ): { text: string; tone: "ok" | "bad" | "muted" } => {
    if (budget <= 0)
      return actual > 0
        ? {
            text: t(
              kind === "expense"
                ? "finance.budget.noBudget"
                : "finance.budget.noGoal",
            ),
            tone: "muted",
          }
        : { text: "", tone: "muted" };
    const diff = roundCents(budget - actual);
    if (kind === "expense") {
      return diff >= 0
        ? {
            text: t("finance.budget.available", { amount: money(diff) }),
            tone: "ok",
          }
        : {
            text: t("finance.budget.over", { amount: money(-diff) }),
            tone: "bad",
          };
    }
    return diff <= 0
      ? { text: t("finance.budget.goalMet"), tone: "ok" }
      : {
          text: t("finance.budget.missing", { amount: money(diff) }),
          tone: "muted",
        };
  };

  const section = (kind: Kind) => {
    const list = listFor(kind);
    const totals = totalsFor(kind);
    const pct = totals.budget > 0 ? (totals.actual / totals.budget) * 100 : 0;
    const status = statusOf(kind, totals.budget, totals.actual);
    return (
      <section
        className="overflow-hidden rounded-xl border bg-gates-surface"
        aria-label={t(`finance.categories.${kind}`)}
      >
        <header className="space-y-3 border-b bg-muted/40 px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <h3 className="text-base font-semibold">
              {t(`finance.categories.${kind}`)}
            </h3>
            <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">
                  {t("finance.budget.col.budget")}
                </dt>
                <dd className="text-lg font-semibold tabular-nums">
                  <AnimatedNumber value={totals.budget} format={money} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">
                  {t(
                    kind === "expense"
                      ? "finance.budget.col.spent"
                      : "finance.budget.col.collected",
                  )}
                </dt>
                <dd className="text-lg font-semibold tabular-nums">
                  <AnimatedNumber value={totals.actual} format={money} />
                </dd>
              </div>
              {totals.budget > 0 && (
                <div>
                  <dt className="text-xs text-muted-foreground">
                    {t(
                      kind === "expense"
                        ? "finance.budget.col.left"
                        : "finance.budget.col.difference",
                    )}
                  </dt>
                  <dd
                    className={cn(
                      "text-lg font-semibold tabular-nums",
                      status.tone === "bad" && "text-destructive",
                    )}
                  >
                    <AnimatedNumber
                      value={
                        kind === "expense"
                          ? roundCents(totals.budget - totals.actual)
                          : roundCents(totals.actual - totals.budget)
                      }
                      format={money}
                    />
                  </dd>
                </div>
              )}
            </dl>
          </div>
          {totals.budget > 0 && (
            <Bar pct={pct} color={barColor(kind, pct)} thick />
          )}
          <p className="text-xs text-muted-foreground">
            {t("finance.budget.yearLine", {
              budget: money(totals.yearBudget),
              actual: money(totals.yearActual),
            })}
          </p>
        </header>

        <ul className="divide-y">
          {list.map((category) => {
            const f = figures(category.id);
            const rowPct = f.budget > 0 ? (f.actual / f.budget) * 100 : 0;
            const rowStatus = statusOf(kind, f.budget, f.actual);
            return (
              <li
                key={category.id}
                className={cn(
                  "grid items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_8.5rem]",
                  !category.is_active && "opacity-60",
                )}
              >
                <div className="min-w-0 space-y-1.5">
                  <p className="truncate text-sm font-medium">
                    {label(category)}
                  </p>
                  {f.budget > 0 && (
                    <Bar pct={rowPct} color={barColor(kind, rowPct)} />
                  )}
                </div>
                <div className="text-sm sm:text-right">
                  <p className="tabular-nums">
                    <span className="font-medium">
                      <AnimatedNumber value={f.actual} format={money} />
                    </span>
                    {f.budget > 0 && (
                      <span className="text-muted-foreground">
                        {" "}
                        {t("finance.budget.ofBudget", {
                          budget: money(f.budget),
                        })}
                      </span>
                    )}
                  </p>
                  {rowStatus.text && (
                    <p
                      className={cn(
                        "text-xs",
                        rowStatus.tone === "bad"
                          ? "font-medium text-destructive"
                          : rowStatus.tone === "ok"
                            ? "text-gates-success"
                            : "text-muted-foreground",
                      )}
                    >
                      {rowStatus.text}
                    </p>
                  )}
                </div>
                {canManage ? (
                  <input
                    // Remount with the saved value so a reload never leaves a stale draft behind.
                    key={`${category.id}-${year}-${month}-${f.budget}`}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    defaultValue={f.budget > 0 ? f.budget : ""}
                    placeholder={t("finance.budget.setAmount")}
                    disabled={savingId === category.id}
                    onBlur={(e) =>
                      void save(category, e.target.value, f.budget)
                    }
                    onKeyDown={(e) =>
                      e.key === "Enter" && e.currentTarget.blur()
                    }
                    aria-label={`${label(category)}: ${t("finance.budget.col.budget")}`}
                    className="h-10 w-full rounded-lg border border-input bg-background px-3 text-right text-sm tabular-nums outline-none ring-offset-background placeholder:text-muted-foreground/70 focus:border-ring focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:opacity-50"
                  />
                ) : (
                  <p className="text-right text-sm tabular-nums">
                    <AnimatedNumber value={f.budget} format={money} />
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    );
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        {t("finance.budget.help")}
      </p>

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-40">
          <Select
            value={String(month)}
            onValueChange={(v) => setMonth(Number(v))}
          >
            <SelectTrigger label={t("finance.budget.month")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <SelectItem key={m} value={String(m)} className="capitalize">
                  {monthName(m)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-32">
          <Select
            value={String(year)}
            onValueChange={(v) => setYear(Number(v))}
          >
            <SelectTrigger label={t("finance.budget.year")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {canManage && (
          <label className="flex h-16 items-center gap-2 text-sm">
            <Switch
              checked={applyToYear}
              onCheckedChange={setApplyToYear}
              aria-label={t("finance.budget.applyToYear")}
            />
            {t("finance.budget.applyToYear")}
          </label>
        )}
        {isLoading && <Spinner size="sm" />}
      </div>

      <div className={cn("space-y-5", isLoading && "opacity-60")}>
        {section("expense")}
        {section("income")}
      </div>
    </div>
  );
}
