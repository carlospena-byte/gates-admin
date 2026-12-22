/**
 * Financial reports for a period. Reading order: how it went (result cards),
 * how it evolved (monthly chart), then where the money went / came from
 * (categories, accounts). The period bar stays on screen while scrolling.
 * Printable (the browser's "Save as PDF" gives the assembly report) and
 * exportable to CSV. Figures come from server-side reports, so they are not
 * limited by row counts.
 */

import {
  IconArrowDownLeft,
  IconArrowUpRight,
  IconScale,
  IconChevronDown,
  IconChevronRight,
  IconDownload,
  IconPrinter,
} from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  EXPENSE_COLOR,
  FlowChart,
  INCOME_COLOR,
} from "@/components/finance/FlowChart";
import {
  PeriodFilter,
  type PeriodValue,
} from "@/components/finance/PeriodFilter";
import { MovementsList } from "@/components/finance/MovementsList";
import { Spinner } from "@/components/LoadingStates";
import { AnimatedBar, AnimatedNumber } from "@/components/ui/animated";
import { Button } from "@/components/ui/button";
import { useCategoryLabel } from "@/hooks/useCategoryLabel";
import { useI18n } from "@/i18n/useI18n";
import { downloadCsv } from "@/lib/csv";
import { fromIso } from "@/lib/date-iso";
import { financeErrorMessage } from "@/lib/financeErrors";
import { periodLabel, previousPeriod, rangeDates } from "@/lib/financeFormat";
import { formatMoney, roundCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { financeService } from "@/services";
import type {
  CashFlow,
  FinAccount,
  FinCategory,
  IncomeStatement,
} from "@/types/finance.types";

/** A period sent from another tab (e.g. Monthly close) to open here. */
export interface ReportsPreset {
  nonce: number;
  from: string;
  to: string;
  showMovements?: boolean;
}

interface ReportsTabProps {
  residentialId: string;
  currency: string;
  accounts: FinAccount[];
  categories: FinCategory[];
  /** Jump to Expenses filtered by a category and period. */
  onOpenExpenses?: (categoryId: string, from: string, to: string) => void;
  preset?: ReportsPreset | null;
}

const ZERO_TOTALS = { income: 0, expense: 0, adjustments: 0, result: 0 };

function Bar({ pct, color }: { pct: number; color: string }) {
  return <AnimatedBar pct={pct} color={color} />;
}

/** "▲ 12% vs previous" chip; `goodWhenUp` says whether growth is good news (income) or bad (expenses). */
function Delta({
  current,
  previous,
  goodWhenUp,
  label,
}: {
  current: number;
  previous: number | null;
  goodWhenUp: boolean;
  label: string;
}) {
  if (previous === null || previous === 0) return null;
  const pct = Math.round(((current - previous) / Math.abs(previous)) * 100);
  if (pct === 0)
    return (
      <p className="mt-1 text-xs text-muted-foreground">
        {label.replace("{pct}", "0%")}
      </p>
    );
  const good = pct > 0 === goodWhenUp;
  return (
    <p
      className={cn(
        "mt-1 text-xs font-medium",
        good ? "text-gates-success" : "text-destructive",
      )}
    >
      {pct > 0 ? "▲" : "▼"} {label.replace("{pct}", `${Math.abs(pct)}%`)}
    </p>
  );
}

/** One figure of a month row; on phones it shows its own caption because the header row is hidden. */
function Figure({
  caption,
  amount,
  format,
  strong,
  negative,
}: {
  caption: string;
  amount: number;
  format: (n: number) => string;
  strong?: boolean;
  negative?: boolean;
}) {
  return (
    <div className="text-right">
      <p className="text-[11px] text-muted-foreground sm:hidden">{caption}</p>
      <p
        className={cn(
          "text-sm tabular-nums",
          strong && "font-semibold",
          negative && "text-destructive",
        )}
      >
        <AnimatedNumber value={amount} format={format} />
      </p>
    </div>
  );
}

/** "+ $120.00" / "− $30.00" line of an account card. */
function Line({
  label,
  value,
  sign,
  money,
}: {
  label: string;
  value: number;
  sign: "+" | "-";
  money: (v: number) => string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">
        <span className="mr-1 text-muted-foreground">
          {sign === "+" ? "+" : "−"}
        </span>
        <AnimatedNumber value={value} format={money} />
      </dd>
    </div>
  );
}

const MONTH_GRID = "sm:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]";

export function ReportsTab({
  residentialId,
  currency,
  accounts,
  categories,
  onOpenExpenses,
  preset,
}: ReportsTabProps) {
  const { t, locale } = useI18n();
  const label = useCategoryLabel();
  const earliestOpening = useMemo(
    () => accounts.map((a) => a.opening_date).sort()[0] ?? "",
    [accounts],
  );

  const [period, setPeriod] = useState<PeriodValue>(() => {
    const [from, to] = rangeDates("thisMonth", "");
    return { range: "thisMonth", from, to };
  });
  const { range, from, to } = period;
  const [flow, setFlow] = useState<CashFlow | null>(null);
  const [statement, setStatement] = useState<IncomeStatement | null>(null);
  const [previous, setPrevious] = useState<IncomeStatement | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showMonthTable, setShowMonthTable] = useState(false);
  const [showMovements, setShowMovements] = useState(false);
  const movementsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!preset) return;
    setPeriod({ range: "custom", from: preset.from, to: preset.to });
    setShowMovements(preset.showMovements ?? false);
    if (preset.showMovements)
      window.setTimeout(
        () =>
          movementsRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          }),
        400,
      );
    // Only a new preset (nonce) should move the period, not every re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset?.nonce]);

  const compareTo = useMemo(
    () => previousPeriod(range, from, to),
    [range, from, to],
  );

  useEffect(() => {
    if (!from || !to || to < from) return;
    let stale = false;
    setIsLoading(true);
    void (async () => {
      const [flowResult, statementResult, previousResult] = await Promise.all([
        financeService.getCashFlow(residentialId, from, to),
        financeService.getIncomeStatement(residentialId, from, to),
        compareTo
          ? financeService.getIncomeStatement(
              residentialId,
              compareTo[0],
              compareTo[1],
            )
          : Promise.resolve(null),
      ]);
      if (stale) return;
      setIsLoading(false);
      setPrevious(previousResult?.success ? previousResult.data : null);
      if (flowResult.success) setFlow(flowResult.data);
      else toast.error(financeErrorMessage(flowResult.error.message, t));
      if (statementResult.success) setStatement(statementResult.data);
      else toast.error(financeErrorMessage(statementResult.error.message, t));
    })();
    return () => {
      stale = true;
    };
  }, [residentialId, from, to, compareTo, t]);

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );
  const categoryName = (id: string | null): string => {
    const category = id ? categoryById.get(id) : undefined;
    return category ? label(category) : t("finance.reports.uncategorized");
  };

  const totals = statement?.totals.find((x) => x.currency === currency) ?? {
    currency,
    ...ZERO_TOTALS,
  };
  const lines = (kind: "income" | "expense") =>
    (statement?.lines ?? [])
      .filter((l) => l.kind === kind && l.currency === currency)
      .sort((a, b) => b.total - a.total);
  const incomeLines = lines("income");
  const expenseLines = lines("expense");
  const months = (flow?.months ?? []).filter((m) => m.currency === currency);
  const flowAccounts = (flow?.accounts ?? []).filter(
    (a) =>
      a.currency === currency &&
      (a.is_active || a.opening !== 0 || a.closing !== 0),
  );

  const monthName = (period: string) => {
    const date = fromIso(period);
    const text = date
      ? date.toLocaleDateString(locale, { month: "long", year: "numeric" })
      : period;
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
  const money = (value: number) => formatMoney(value, currency);

  const prevTotals = previous?.totals.find((x) => x.currency === currency);
  const prevAvailable = previous !== null && previous.lines.length > 0;
  const margin =
    totals.income > 0
      ? Math.round((totals.result / totals.income) * 100)
      : null;
  const spentPct =
    totals.income > 0
      ? Math.round((totals.expense / totals.income) * 100)
      : null;

  const exportCsv = () => {
    const share = (total: number, base: number) =>
      base > 0 ? `${roundCents((total / base) * 100)}%` : "";
    downloadCsv(
      `informe-financiero-${from}-${to}.csv`,
      [
        t("finance.reports.csv.section"),
        t("finance.reports.csv.concept"),
        t("finance.reports.income"),
        t("finance.reports.expenses"),
        t("finance.reports.csv.netShare"),
      ],
      [
        ...incomeLines.map((l) => [
          t("finance.reports.statement"),
          categoryName(l.category_id),
          l.total,
          "",
          share(l.total, totals.income),
        ]),
        ...expenseLines.map((l) => [
          t("finance.reports.statement"),
          categoryName(l.category_id),
          "",
          l.total,
          share(l.total, totals.expense),
        ]),
        [
          t("finance.reports.statement"),
          t("finance.reports.adjustments"),
          "",
          "",
          totals.adjustments,
        ],
        [
          t("finance.reports.statement"),
          t("finance.reports.result"),
          totals.income,
          totals.expense,
          totals.result,
        ],
        ...months.map((m) => [
          t("finance.reports.byMonth"),
          monthName(m.period),
          m.income,
          m.expense,
          roundCents(m.income - m.expense + m.adjustments),
        ]),
      ],
    );
  };

  const hasData =
    totals.income > 0 || totals.expense > 0 || totals.adjustments !== 0;

  const section = (
    title: string,
    children: React.ReactNode,
    action?: React.ReactNode,
  ) => (
    <section className="space-y-2 break-inside-avoid">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );

  const categoryList = (kind: "income" | "expense") => {
    const list = kind === "income" ? incomeLines : expenseLines;
    const base = kind === "income" ? totals.income : totals.expense;
    if (list.length === 0)
      return (
        <p className="rounded-lg border bg-gates-surface px-4 py-6 text-center text-sm text-muted-foreground">
          {t("finance.reports.noneInPeriod")}
        </p>
      );
    return (
      <ul className="divide-y overflow-hidden rounded-xl border bg-gates-surface">
        {list.map((line) => {
          const clickable =
            kind === "expense" &&
            line.category_id !== null &&
            onOpenExpenses !== undefined;
          const content = (
            <>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-1 font-medium">
                  <span className="truncate">
                    {categoryName(line.category_id)}
                  </span>
                  {clickable && (
                    <IconChevronRight
                      className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 print:hidden"
                      aria-hidden
                    />
                  )}
                </span>
                <span className="shrink-0 tabular-nums">
                  <AnimatedNumber value={line.total} format={money} />
                  <span className="ml-2 text-xs text-muted-foreground">
                    {base > 0
                      ? `${Math.round((line.total / base) * 100)}%`
                      : ""}
                  </span>
                </span>
              </div>
              <Bar
                pct={base > 0 ? (line.total / base) * 100 : 0}
                color={kind === "income" ? INCOME_COLOR : EXPENSE_COLOR}
              />
            </>
          );
          return (
            <li key={line.category_id ?? "none"}>
              {clickable ? (
                <button
                  type="button"
                  className="group block w-full space-y-1.5 px-4 py-3 text-left transition-colors hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  title={t("finance.reports.viewExpenses")}
                  aria-label={`${categoryName(line.category_id)}: ${t("finance.reports.viewExpenses")}`}
                  onClick={() =>
                    onOpenExpenses(line.category_id as string, from, to)
                  }
                >
                  {content}
                </button>
              ) : (
                <div className="space-y-1.5 px-4 py-3">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
    );
  };

  const monthTable = (
    <div className="overflow-hidden rounded-xl border bg-gates-surface">
      <div
        className={cn(
          "hidden gap-x-4 border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground sm:grid sm:px-5",
          MONTH_GRID,
        )}
      >
        <span>{t("finance.reports.col.month")}</span>
        <span className="text-right">{t("finance.reports.income")}</span>
        <span className="text-right">{t("finance.reports.expenses")}</span>
        <span className="text-right">{t("finance.reports.col.net")}</span>
      </div>
      <ul className="divide-y">
        {months.map((m) => {
          const net = roundCents(m.income - m.expense + m.adjustments);
          return (
            <li
              key={m.period}
              className={cn(
                "grid grid-cols-3 items-center gap-x-4 gap-y-1 px-4 py-2.5 sm:px-5",
                MONTH_GRID,
              )}
            >
              <p className="col-span-3 text-sm font-medium sm:col-span-1">
                {monthName(m.period)}
              </p>
              <Figure
                caption={t("finance.reports.income")}
                amount={m.income}
                format={money}
              />
              <Figure
                caption={t("finance.reports.expenses")}
                amount={m.expense}
                format={money}
              />
              <Figure
                caption={t("finance.reports.col.net")}
                amount={net}
                format={money}
                strong
                negative={net < 0}
              />
            </li>
          );
        })}
      </ul>
      <div
        className={cn(
          "grid grid-cols-3 gap-x-4 border-t-2 bg-muted/40 px-4 py-3 sm:px-5",
          MONTH_GRID,
        )}
      >
        <p className="col-span-3 text-sm font-semibold sm:col-span-1">
          {t("finance.reports.total")}
        </p>
        <Figure
          caption={t("finance.reports.income")}
          amount={totals.income}
          format={money}
          strong
        />
        <Figure
          caption={t("finance.reports.expenses")}
          amount={totals.expense}
          format={money}
          strong
        />
        <Figure
          caption={t("finance.reports.col.net")}
          amount={totals.result}
          format={money}
          strong
          negative={totals.result < 0}
        />
      </div>
    </div>
  );

  return (
    <div id="finance-report-print" className="flex flex-col gap-5">
      <div className="hidden print:block">
        <h2 className="text-xl font-semibold">{t("finance.reports.title")}</h2>
        <p className="text-sm text-muted-foreground">
          {periodLabel(from, to, locale)} ·{" "}
          {t("finance.reports.generatedOn", {
            date: new Date().toLocaleDateString(locale, {
              day: "numeric",
              month: "long",
              year: "numeric",
            }),
          })}
        </p>
      </div>

      <PeriodFilter
        sticky
        value={period}
        onChange={setPeriod}
        openingDate={earliestOpening}
        compareTo={compareTo}
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              className="rounded-full"
              onClick={exportCsv}
              disabled={isLoading || !hasData}
            >
              <IconDownload className="mr-1.5 h-4 w-4" />{" "}
              {t("finance.reports.exportCsv")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="rounded-full"
              onClick={() => window.print()}
              disabled={isLoading || !hasData}
            >
              <IconPrinter className="mr-1.5 h-4 w-4" />{" "}
              {t("finance.reports.print")}
            </Button>
          </>
        }
      />

      {isLoading && !statement ? (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      ) : (
        <div className={cn("space-y-5", isLoading && "opacity-60")}>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex flex-col rounded-xl border bg-gates-surface p-4">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden
                  className="flex size-8 items-center justify-center rounded-full text-white"
                  style={{ backgroundColor: INCOME_COLOR }}
                >
                  <IconArrowDownLeft className="size-4" />
                </span>
                <p className="text-sm font-medium text-muted-foreground">
                  {t("finance.reports.income")}
                </p>
              </div>
              <p className="mt-3 text-3xl font-semibold tabular-nums">
                <AnimatedNumber value={totals.income} format={money} />
              </p>
              <Delta
                current={totals.income}
                previous={prevAvailable ? (prevTotals?.income ?? 0) : null}
                goodWhenUp
                label={t("finance.reports.vsPrevious")}
              />
            </div>
            <div className="flex flex-col rounded-xl border bg-gates-surface p-4">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden
                  className="flex size-8 items-center justify-center rounded-full text-white"
                  style={{ backgroundColor: EXPENSE_COLOR }}
                >
                  <IconArrowUpRight className="size-4" />
                </span>
                <p className="text-sm font-medium text-muted-foreground">
                  {t("finance.reports.expenses")}
                </p>
              </div>
              <p className="mt-3 text-3xl font-semibold tabular-nums">
                <AnimatedNumber value={totals.expense} format={money} />
              </p>
              <Delta
                current={totals.expense}
                previous={prevAvailable ? (prevTotals?.expense ?? 0) : null}
                goodWhenUp={false}
                label={t("finance.reports.vsPrevious")}
              />
            </div>
            <div
              className={cn(
                "flex flex-col rounded-xl border p-4",
                totals.result < 0
                  ? "border-destructive/40 bg-destructive/5"
                  : "bg-gates-surface",
              )}
            >
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden
                  className={cn(
                    "flex size-8 items-center justify-center rounded-full",
                    totals.result < 0
                      ? "bg-destructive text-white"
                      : "bg-primary text-primary-foreground",
                  )}
                >
                  <IconScale className="size-4" />
                </span>
                <p className="text-sm font-medium text-muted-foreground">
                  {t("finance.reports.result")}
                </p>
              </div>
              <p
                className={cn(
                  "mt-3 text-3xl font-semibold tabular-nums",
                  totals.result < 0 && "text-destructive",
                )}
              >
                <AnimatedNumber value={totals.result} format={money} />
              </p>
              {totals.adjustments !== 0 && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("finance.reports.includesAdjustments", {
                    amount: money(totals.adjustments),
                  })}
                </p>
              )}
            </div>
          </div>

          {totals.income > 0 && (
            <div className="space-y-2 rounded-xl border bg-gates-surface p-4">
              <div
                className="flex h-3.5 w-full overflow-hidden rounded-full bg-muted [-webkit-print-color-adjust:exact] [print-color-adjust:exact]"
                role="img"
                aria-label={t("finance.reports.flowBar.label")}
              >
                <div
                  className="h-full motion-safe:transition-[width] motion-safe:duration-500"
                  style={{
                    width: `${Math.min(100, spentPct ?? 0)}%`,
                    backgroundColor: EXPENSE_COLOR,
                  }}
                />
                <div
                  className="h-full flex-1 motion-safe:transition-[width] motion-safe:duration-500"
                  style={{ backgroundColor: INCOME_COLOR }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <span
                    aria-hidden
                    className="size-2.5 rounded-full"
                    style={{ backgroundColor: EXPENSE_COLOR }}
                  />
                  {t("finance.reports.flowBar.spent", {
                    pct: Math.min(100, spentPct ?? 0),
                    amount: money(totals.expense),
                  })}
                </span>
                {totals.result >= 0 ? (
                  <span className="flex items-center gap-1.5">
                    <span
                      aria-hidden
                      className="size-2.5 rounded-full"
                      style={{ backgroundColor: INCOME_COLOR }}
                    />
                    {t("finance.reports.flowBar.left", {
                      pct: margin ?? 0,
                      amount: money(totals.result),
                    })}
                  </span>
                ) : (
                  <span className="font-medium text-destructive">
                    {t("finance.reports.flowBar.over", {
                      amount: money(Math.abs(totals.result)),
                    })}
                  </span>
                )}
              </div>
            </div>
          )}

          {!hasData ? (
            <p className="rounded-lg border bg-gates-surface px-4 py-10 text-center text-sm text-muted-foreground">
              {t("finance.reports.empty")}
            </p>
          ) : (
            <>
              {months.length > 1 &&
                section(
                  t("finance.reports.byMonth"),
                  <>
                    <FlowChart
                      months={months}
                      currency={currency}
                      locale={locale}
                      incomeLabel={t("finance.reports.income")}
                      expenseLabel={t("finance.reports.expenses")}
                      netLabel={t("finance.reports.col.net")}
                      ariaLabel={t("finance.reports.chartLabel")}
                    />
                    <div
                      className={cn(!showMonthTable && "hidden print:block")}
                    >
                      {monthTable}
                    </div>
                  </>,
                  <button
                    type="button"
                    className="flex items-center gap-1 rounded-md px-1 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring print:hidden"
                    aria-expanded={showMonthTable}
                    onClick={() => setShowMonthTable((v) => !v)}
                  >
                    <IconChevronDown
                      className={cn(
                        "size-3.5 transition-transform",
                        showMonthTable && "rotate-180",
                      )}
                      aria-hidden
                    />
                    {t(
                      showMonthTable
                        ? "finance.reports.hideFigures"
                        : "finance.reports.showFigures",
                    )}
                  </button>,
                )}

              <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
                {section(
                  t("finance.reports.expenseByCategory"),
                  categoryList("expense"),
                )}
                <div className="space-y-5">
                  {section(
                    t("finance.reports.incomeByCategory"),
                    categoryList("income"),
                  )}
                  {flowAccounts.length > 0 &&
                    section(
                      t("finance.reports.byAccount"),
                      <div className="space-y-3">
                        {flowAccounts.map((a) => (
                          <div
                            key={a.id}
                            className="space-y-3 break-inside-avoid rounded-xl border bg-gates-surface p-4"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold">
                                  {a.name}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {t("finance.reports.col.opening")}:{" "}
                                  <span className="tabular-nums">
                                    {money(a.opening)}
                                  </span>
                                </p>
                              </div>
                              <div className="text-right">
                                <p className="text-xs text-muted-foreground">
                                  {t("finance.reports.col.closing")}
                                </p>
                                <p className="text-xl font-semibold tabular-nums">
                                  <AnimatedNumber
                                    value={a.closing}
                                    format={money}
                                  />
                                </p>
                              </div>
                            </div>
                            <dl className="space-y-1.5 border-t pt-3 text-sm">
                              <Line
                                label={t("finance.reports.income")}
                                value={a.income}
                                sign="+"
                                money={money}
                              />
                              <Line
                                label={t("finance.reports.expenses")}
                                value={a.expense}
                                sign="-"
                                money={money}
                              />
                              {a.transfers !== 0 && (
                                <Line
                                  label={t("finance.reports.col.transfers")}
                                  value={Math.abs(a.transfers)}
                                  sign={a.transfers > 0 ? "+" : "-"}
                                  money={money}
                                />
                              )}
                              {a.adjustments !== 0 && (
                                <Line
                                  label={t("finance.reports.adjustments")}
                                  value={Math.abs(a.adjustments)}
                                  sign={a.adjustments > 0 ? "+" : "-"}
                                  money={money}
                                />
                              )}
                            </dl>
                          </div>
                        ))}
                      </div>,
                    )}
                </div>
              </div>

              <div ref={movementsRef} className="scroll-mt-24 print:hidden">
                {section(
                  t("finance.reports.movements"),
                  showMovements ? (
                    <MovementsList
                      residentialId={residentialId}
                      from={from}
                      to={to}
                      currency={currency}
                      categories={categories}
                      accounts={accounts}
                    />
                  ) : null,
                  <button
                    type="button"
                    className="flex items-center gap-1 rounded-md px-1 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-expanded={showMovements}
                    onClick={() => setShowMovements((v) => !v)}
                  >
                    <IconChevronDown
                      className={cn(
                        "size-3.5 transition-transform",
                        showMovements && "rotate-180",
                      )}
                      aria-hidden
                    />
                    {t(
                      showMovements
                        ? "finance.reports.movements.hide"
                        : "finance.reports.movements.show",
                    )}
                  </button>,
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
