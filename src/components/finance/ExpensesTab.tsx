/**
 * Expenses of the residential across accounts (or of one account when
 * `fixedAccountId` is set, as in Petty cash): filter by period / account /
 * category / supplier, search, see receipts, void with a reason, export CSV.
 */

import {
  IconArrowDownRight,
  IconArrowUpRight,
  IconBan,
  IconChevronLeft,
  IconChevronRight,
  IconDownload,
  IconPaperclip,
  IconPlus,
  IconSearch,
  IconX,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PeriodFilter } from "@/components/finance/PeriodFilter";
import { ReceiptsDialog } from "@/components/finance/ReceiptsDialog";
import { VoidMovementDialog } from "@/components/finance/VoidMovementDialog";
import { Spinner } from "@/components/LoadingStates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { useCategoryLabel } from "@/hooks/useCategoryLabel";
import { useI18n } from "@/i18n/useI18n";
import { downloadCsv } from "@/lib/csv";
import { financeErrorMessage } from "@/lib/financeErrors";
import {
  dayLabel,
  normalize,
  periodLabel,
  previousPeriod,
  rangeDates,
  stamp,
  type RangeKey,
} from "@/lib/financeFormat";
import { formatMoney } from "@/lib/money";
import { cumulative, dailyTotals, type SeriesRow } from "@/lib/spendSeries";
import { SpendChart } from "@/components/finance/SpendChart";
import { cn } from "@/lib/utils";
import { financeService } from "@/services";
import type {
  ExpenseList,
  ExpenseRow,
  FinAccount,
  FinCategory,
  FinPayee,
} from "@/types/finance.types";

const ALL = "__all__";
const PAGE_SIZE = 25;

/** Filter dropdown that always says what it filters: "Category: All". Highlighted while active. */
function FilterSelect({
  label,
  value,
  allText,
  allItem,
  options,
  onChange,
}: {
  label: string;
  value: string;
  allText: string;
  allItem: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const active = value !== ALL;
  const shown = active
    ? (options.find((o) => o.value === value)?.label ?? allText)
    : allText;
  return (
    <Select value={value} onValueChange={(v) => v && onChange(v)}>
      <SelectTrigger
        aria-label={label}
        className={cn(
          "w-full justify-between gap-2 xl:w-52",
          active && "border-primary bg-accent/40 ring-1 ring-primary/30",
        )}
      >
        <div className="flex min-w-0 items-baseline gap-1.5 text-left">
          <span className="shrink-0 text-muted-foreground">{label}:</span>
          <span
            className={cn("truncate", active ? "font-semibold" : "font-medium")}
          >
            {shown}
          </span>
        </div>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{allItem}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Filters sent from another tab (e.g. a category clicked in Reports). `nonce` makes the same filter re-apply. */
export interface ExpensesPreset {
  nonce: number;
  categoryId: string;
  from: string;
  to: string;
}

interface ExpensesTabProps {
  residentialId: string;
  accounts: FinAccount[];
  categories: FinCategory[];
  payees: FinPayee[];
  canManage: boolean;
  /** Restrict to one account (hides the account filter). */
  fixedAccountId?: string;
  /** Filters to apply when it opens (or when a new one arrives). */
  preset?: ExpensesPreset | null;
  /** Bump to reload (after a new expense is registered elsewhere). */
  refreshKey: number;
  onNewExpense: () => void;
  /** The page header already offers "new expense". */
  hideNewButton?: boolean;
  /** Balances changed (an expense was voided). */
  onChanged: () => void;
}

export function ExpensesTab({
  residentialId,
  accounts,
  categories,
  payees,
  canManage,
  fixedAccountId,
  preset,
  refreshKey,
  onNewExpense,
  hideNewButton,
  onChanged,
}: ExpensesTabProps) {
  const { t, locale } = useI18n();
  const categoryLabel = useCategoryLabel();
  const [range, setRange] = useState<RangeKey>("thisMonth");
  const [from, setFrom] = useState(() => rangeDates("thisMonth", "")[0]);
  const [to, setTo] = useState(() => rangeDates("thisMonth", "")[1]);
  const [accountId, setAccountId] = useState(ALL);
  const [categoryId, setCategoryId] = useState(ALL);
  const [payeeId, setPayeeId] = useState(ALL);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(0);
  const [data, setData] = useState<ExpenseList | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [voidRow, setVoidRow] = useState<ExpenseRow | null>(null);
  const [receiptsRow, setReceiptsRow] = useState<ExpenseRow | null>(null);
  const [localRefresh, setLocalRefresh] = useState(0);
  const compact = fixedAccountId !== undefined;

  const effectiveAccount =
    fixedAccountId ?? (accountId === ALL ? null : accountId);

  useEffect(() => {
    if (!preset) return;
    setRange("custom");
    setFrom(preset.from);
    setTo(preset.to);
    setCategoryId(preset.categoryId);
    setAccountId(ALL);
    setPayeeId(ALL);
    setQuery("");
    // Only a new preset (nonce) should reset the filters, not every re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset?.nonce]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  // Categories are translated in the UI, so the server can't match their names: send the ids.
  const searchCategoryIds = useMemo(() => {
    const terms = normalize(debouncedQuery).split(/\s+/).filter(Boolean);
    if (terms.length === 0) return undefined;
    return categories
      .filter((c) =>
        terms.every((term) => normalize(categoryLabel(c)).includes(term)),
      )
      .map((c) => c.id);
  }, [debouncedQuery, categories, categoryLabel]);

  const filterArgs = useMemo(
    () => ({
      from,
      to,
      accountId: effectiveAccount,
      categoryId: categoryId === ALL ? null : categoryId,
      payeeId: payeeId === ALL ? null : payeeId,
    }),
    [from, to, effectiveAccount, categoryId, payeeId],
  );

  // Any change of filters or search goes back to the first page.
  useEffect(() => {
    setPage(0);
  }, [filterArgs, debouncedQuery]);

  const load = useCallback(async () => {
    if (!from || !to) return;
    setIsLoading(true);
    const result = await financeService.listExpenses(residentialId, {
      ...filterArgs,
      search: debouncedQuery,
      searchCategoryIds,
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
    });
    setIsLoading(false);
    if (result.success) setData(result.data);
    else toast.error(financeErrorMessage(result.error.message, t));
  }, [
    residentialId,
    from,
    to,
    filterArgs,
    debouncedQuery,
    searchCategoryIds,
    page,
    t,
  ]);

  useEffect(() => {
    void load();
  }, [load, refreshKey, localRefresh]);

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );
  const nameOf = useCallback(
    (row: ExpenseRow) => {
      const category = row.category_id
        ? categoryById.get(row.category_id)
        : undefined;
      return category ? categoryLabel(category) : null;
    },
    [categoryById, categoryLabel],
  );
  const titleOf = useCallback(
    (row: ExpenseRow) =>
      row.description || nameOf(row) || t("finance.kind.expense"),
    [nameOf, t],
  );

  const rows = useMemo(() => data?.rows ?? [], [data]);

  const days = useMemo(() => {
    const groups: { date: string; rows: ExpenseRow[] }[] = [];
    for (const row of rows) {
      const last = groups[groups.length - 1];
      if (last && last.date === row.occurred_on) last.rows.push(row);
      else groups.push({ date: row.occurred_on, rows: [row] });
    }
    return groups;
  }, [rows]);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.kind === "expense"),
    [categories],
  );
  const sortedCategories = useMemo(
    () =>
      [...expenseCategories].sort((a, b) =>
        categoryLabel(a).localeCompare(categoryLabel(b)),
      ),
    [expenseCategories, categoryLabel],
  );

  // Same filters, previous period: only its totals are used.
  const prevRange = useMemo(
    () => (compact ? null : previousPeriod(range, from, to)),
    [compact, range, from, to],
  );
  const [prev, setPrev] = useState<ExpenseList | null>(null);
  const [chartMode, setChartMode] = useState<"cumulative" | "daily">(
    "cumulative",
  );
  useEffect(() => {
    if (!prevRange) {
      setPrev(null);
      return;
    }
    let cancelled = false;
    void financeService
      .listExpenses(residentialId, {
        from: prevRange[0],
        to: prevRange[1],
        accountId: effectiveAccount,
        categoryId: categoryId === ALL ? null : categoryId,
        payeeId: payeeId === ALL ? null : payeeId,
        limit: 1,
      })
      .then((result) => {
        if (!cancelled) setPrev(result.success ? result.data : null);
      });
    return () => {
      cancelled = true;
    };
  }, [
    prevRange,
    residentialId,
    effectiveAccount,
    categoryId,
    payeeId,
    refreshKey,
    localRefresh,
  ]);

  /** Where the money went: top categories of the whole filtered period (server-side sums). */
  const breakdown = useMemo(() => {
    const entries = data?.by_category ?? [];
    if (entries.length === 0) return null;
    const currency = entries[0].currency;
    const byCategory = new Map<
      string,
      { key: string; label: string; amount: number }
    >();
    for (const entry of entries) {
      if (entry.currency !== currency) continue;
      const key = entry.category_id ?? "none";
      const category = entry.category_id
        ? categoryById.get(entry.category_id)
        : undefined;
      const row = byCategory.get(key) ?? {
        key,
        label: category
          ? categoryLabel(category)
          : t("finance.expenses.uncategorized"),
        amount: 0,
      };
      row.amount += entry.total;
      byCategory.set(key, row);
    }
    const total = [...byCategory.values()].reduce(
      (sum, c) => sum + c.amount,
      0,
    );
    const sorted = [...byCategory.values()].sort((a, b) => b.amount - a.amount);
    const top = sorted.slice(0, 4);
    const rest = sorted.slice(4).reduce((sum, c) => sum + c.amount, 0);
    if (rest > 0)
      top.push({
        key: "other",
        label: t("finance.expenses.otherCategories"),
        amount: rest,
      });
    return {
      total,
      rows: top.map((c) => ({
        ...c,
        pct: total > 0 ? (c.amount / total) * 100 : 0,
      })),
      currency,
    };
  }, [data, categoryById, categoryLabel, t]);

  const confirmVoid = async (reason: string): Promise<boolean> => {
    if (!voidRow) return false;
    const result = await financeService.voidTransaction(voidRow.id, reason);
    if (!result.success) {
      toast.error(financeErrorMessage(result.error.message, t));
      return false;
    }
    toast.success(t("finance.statement.voidDone"));
    setLocalRefresh((n) => n + 1);
    onChanged();
    return true;
  };

  const [isExporting, setIsExporting] = useState(false);
  const exportCsv = async () => {
    setIsExporting(true);
    const result = await financeService.listExpenses(residentialId, {
      ...filterArgs,
      search: debouncedQuery,
      searchCategoryIds,
      limit: 2000,
      offset: 0,
    });
    setIsExporting(false);
    if (!result.success) {
      toast.error(financeErrorMessage(result.error.message, t));
      return;
    }
    downloadCsv(
      `gastos-${from}-${to}.csv`,
      [
        t("finance.statement.col.date"),
        t("finance.expense.descriptionLabel"),
        t("finance.expense.category"),
        t("finance.expense.payee"),
        t("finance.expense.account"),
        t("finance.expense.reference"),
        t("finance.expense.method"),
        t("finance.expense.amount"),
        t("finance.expenses.col.receipts"),
        t("finance.statement.col.registeredBy"),
        t("common.status"),
      ],
      [...result.data.rows]
        .reverse()
        .map((row) => [
          row.occurred_on,
          row.description,
          nameOf(row) ?? "",
          row.payee_name ?? "",
          row.account_name,
          row.reference,
          row.payment_method
            ? t(`finance.paymentMethod.${row.payment_method}`)
            : "",
          row.amount,
          row.attachment_count,
          row.created_by_name ?? "",
          row.status === "voided" ? t("finance.statement.voided") : "",
        ]),
    );
  };

  const openingDate =
    accounts.find((a) => a.id === effectiveAccount)?.opening_date ??
    accounts.map((a) => a.opening_date).sort()[0] ??
    "";

  const filtersActive =
    categoryId !== ALL ||
    payeeId !== ALL ||
    (!fixedAccountId && accountId !== ALL) ||
    query.trim() !== "";
  const clearFilters = () => {
    setCategoryId(ALL);
    setPayeeId(ALL);
    setAccountId(ALL);
    setQuery("");
  };

  return (
    <div className="space-y-5">
      {/* Period + actions */}
      <PeriodFilter
        value={{ range, from, to }}
        onChange={(next) => {
          setRange(next.range);
          setFrom(next.from);
          setTo(next.to);
        }}
        openingDate={openingDate}
        compareTo={prevRange}
        summary={
          compact ? (
            <>
              {(data?.totals.length
                ? data.totals
                : [
                    {
                      currency: accounts[0]?.currency ?? "USD",
                      total: 0,
                      count: 0,
                    },
                  ]
              ).map((total) => (
                <span key={total.currency}>
                  {t("finance.expenses.total")}:{" "}
                  <strong className="font-semibold tabular-nums text-foreground">
                    {formatMoney(total.total, total.currency)}
                  </strong>
                  {" · "}
                  {t("finance.expenses.count", { count: total.count })}
                </span>
              ))}
            </>
          ) : null
        }
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => void exportCsv()}
              disabled={!data || data.total_rows === 0 || isExporting}
            >
              <IconDownload className="mr-1.5 h-4 w-4" />{" "}
              {t("finance.statement.export")}
            </Button>
            {!compact && canManage && !hideNewButton && (
              <Button size="sm" className="rounded-full" onClick={onNewExpense}>
                <IconPlus className="mr-1.5 h-4 w-4" />{" "}
                {t("finance.expenses.new")}
              </Button>
            )}
          </>
        }
      />

      {/* Summary: total vs previous period, and where it went */}
      {!compact && (
        <div
          className={cn(
            "grid gap-3",
            breakdown ? "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" : "",
          )}
        >
          {(data?.totals.length
            ? data.totals
            : [{ currency: accounts[0]?.currency ?? "USD", total: 0, count: 0 }]
          ).map((total) => {
            const prevTotal = prev?.totals.find(
              (p) => p.currency === total.currency,
            );
            const prevAmount = prevRange ? (prevTotal?.total ?? 0) : null;
            const pct =
              prevAmount && prevAmount > 0
                ? ((total.total - prevAmount) / prevAmount) * 100
                : null;
            const up = pct !== null && pct > 0;
            const flat = pct !== null && Math.abs(pct) < 0.05;
            const label = prevRange
              ? periodLabel(prevRange[0], prevRange[1], locale)
              : "";
            const showChart = (data?.totals.length ?? 0) <= 1;
            const asRows = (
              days: ExpenseList["by_day"] | undefined,
            ): SeriesRow[] =>
              (days ?? []).map((d) => ({
                occurred_on: d.date,
                amount: d.total,
                status: "posted",
                currency: d.currency,
              }));
            const shape = (values: number[]) =>
              chartMode === "cumulative" ? cumulative(values) : values;
            const cur =
              showChart && data
                ? dailyTotals(asRows(data.by_day), from, to, total.currency)
                : null;
            const old =
              showChart && prev && prevRange
                ? dailyTotals(
                    asRows(prev.by_day),
                    prevRange[0],
                    prevRange[1],
                    total.currency,
                  )
                : null;
            return (
              <div
                key={total.currency}
                className={cn(
                  "rounded-xl border bg-gates-surface p-4 sm:p-5",
                  isLoading && "opacity-60",
                )}
              >
                <p className="text-xs font-medium text-muted-foreground">
                  {t("finance.expenses.total")} ({total.currency})
                </p>
                <p className="mt-0.5 text-3xl font-semibold tracking-tight tabular-nums">
                  {formatMoney(total.total, total.currency)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("finance.expenses.count", { count: total.count })}
                </p>
                {prevRange && prevAmount !== null && (
                  <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t pt-3 text-xs">
                    {pct !== null ? (
                      <span
                        className={cn(
                          "inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-semibold tabular-nums",
                          flat
                            ? "bg-secondary text-secondary-foreground"
                            : up
                              ? "bg-destructive/10 text-destructive"
                              : "bg-emerald-100 text-emerald-800",
                        )}
                      >
                        {!flat &&
                          (up ? (
                            <IconArrowUpRight
                              className="size-3.5"
                              aria-hidden
                            />
                          ) : (
                            <IconArrowDownRight
                              className="size-3.5"
                              aria-hidden
                            />
                          ))}
                        {pct > 0 ? "+" : pct < 0 ? "−" : ""}
                        {Math.abs(pct).toFixed(Math.abs(pct) < 10 ? 1 : 0)}%
                      </span>
                    ) : null}
                    <span className="text-muted-foreground">
                      {pct !== null
                        ? t("finance.expenses.vsPrev", {
                            period: label,
                            amount: formatMoney(prevAmount, total.currency),
                          })
                        : t("finance.expenses.noPrev", { period: label })}
                    </span>
                  </div>
                )}
                {cur && cur.values.length > 1 && (
                  <div className="mt-4 border-t pt-3">
                    <div className="mb-2 flex justify-end">
                      <div
                        role="group"
                        aria-label={t("finance.expenses.chart.mode")}
                        className="inline-flex rounded-full border bg-gates-surface p-0.5 text-xs font-medium"
                      >
                        {(["cumulative", "daily"] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            aria-pressed={chartMode === mode}
                            onClick={() => setChartMode(mode)}
                            className={cn(
                              "rounded-full px-3 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              chartMode === mode
                                ? "bg-primary text-primary-foreground"
                                : "text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {t(`finance.expenses.chart.${mode}`)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <SpendChart
                      current={{
                        label: periodLabel(from, to, locale),
                        dates: cur.dates,
                        values: shape(cur.values),
                      }}
                      previous={
                        old && prevRange
                          ? {
                              label,
                              dates: old.dates,
                              values: shape(old.values),
                            }
                          : null
                      }
                      currency={total.currency}
                      locale={locale}
                      ariaLabel={t("finance.expenses.chart.aria", {
                        total: formatMoney(total.total, total.currency),
                      })}
                    />
                  </div>
                )}
              </div>
            );
          })}

          {breakdown && (
            <div
              className={cn(
                "flex flex-col rounded-xl border bg-gates-surface p-4 sm:p-5",
                isLoading && "opacity-60",
              )}
            >
              <p className="text-xs font-medium text-muted-foreground">
                {t("finance.expenses.byCategory")}
              </p>
              <ul className="mt-3 flex flex-1 flex-col justify-between gap-3">
                {breakdown.rows.map((row) => (
                  <li key={row.key}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 font-medium">{row.label}</span>
                      <span className="shrink-0 font-semibold tabular-nums">
                        {Math.round(row.pct)}%
                      </span>
                    </div>
                    <p className="text-xs tabular-nums text-muted-foreground">
                      {formatMoney(row.amount, breakdown.currency)}
                    </p>
                    <div
                      className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"
                      aria-hidden
                    >
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${Math.max(row.pct, 2)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Filters: one row */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full xl:w-auto xl:min-w-[14rem] xl:flex-1">
            <IconSearch
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("finance.expenses.search")}
              aria-label={t("common.search")}
              className="h-11 w-full rounded-lg border border-input bg-gates-surface pl-10 pr-10 text-sm outline-none ring-offset-background placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring focus:ring-offset-2 [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label={t("finance.statement.searchClear")}
                className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <IconX className="size-4" />
              </button>
            )}
          </div>
          <div
            className={cn(
              "grid w-full gap-2 sm:grid-cols-2 xl:flex xl:w-auto",
              fixedAccountId ? "lg:grid-cols-2" : "lg:grid-cols-3",
            )}
          >
            {!fixedAccountId && (
              <FilterSelect
                label={t("finance.expenses.filter.account")}
                value={accountId}
                allText={t("finance.expenses.filter.allFeminine")}
                allItem={t("finance.expenses.allAccounts")}
                options={accounts.map((account) => ({
                  value: account.id,
                  label: account.name,
                }))}
                onChange={setAccountId}
              />
            )}
            <FilterSelect
              label={t("finance.expense.category")}
              value={categoryId}
              allText={t("finance.expenses.filter.allFeminine")}
              allItem={t("finance.expenses.allCategories")}
              options={sortedCategories.map((category) => ({
                value: category.id,
                label: categoryLabel(category),
              }))}
              onChange={setCategoryId}
            />
            <FilterSelect
              label={t("finance.expense.payee")}
              value={payeeId}
              allText={t("finance.expenses.filter.allMasculine")}
              allItem={t("finance.expenses.allPayees")}
              options={payees.map((payee) => ({
                value: payee.id,
                label: payee.name,
              }))}
              onChange={setPayeeId}
            />
          </div>
        </div>
        {filtersActive && (
          <div
            className="flex items-center gap-3 text-xs text-muted-foreground"
            aria-live="polite"
          >
            {data && (
              <span>
                {t("finance.expenses.results", { count: data.total_rows })}
              </span>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={clearFilters}
            >
              {t("finance.expenses.clearFilters")}
            </Button>
          </div>
        )}
      </div>

      {/* List, grouped by day */}
      {isLoading && !data ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : data && data.total_rows === 0 && !filtersActive ? (
        <EmptyState
          title={t("finance.expenses.empty.title")}
          description={t("finance.expenses.empty.description")}
          action={
            canManage ? (
              <Button onClick={onNewExpense}>
                <IconPlus className="mr-1 h-4 w-4" />{" "}
                {t("finance.expenses.new")}
              </Button>
            ) : undefined
          }
        />
      ) : rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {t("finance.statement.emptyFiltered")}
        </p>
      ) : (
        <div className={cn("space-y-5", isLoading && "opacity-60")}>
          {days.map((day) => (
            <section key={day.date}>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground first-letter:uppercase">
                {dayLabel(day.date, locale)}
              </h3>
              <ul className="divide-y">
                {day.rows.map((row) => {
                  const voided = row.status === "voided";
                  const category = nameOf(row);
                  return (
                    <li
                      key={row.id}
                      className={cn(
                        "flex items-center gap-3 py-3",
                        voided && "opacity-60",
                      )}
                    >
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                        <IconArrowUpRight className="size-[18px]" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            "text-sm font-medium leading-5",
                            voided && "line-through",
                          )}
                        >
                          {titleOf(row)}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                          <time dateTime={row.created_at}>
                            {stamp(row, locale)}
                          </time>
                          {category && row.description && (
                            <span className="rounded-full bg-secondary px-2 py-0.5 text-secondary-foreground">
                              {category}
                            </span>
                          )}
                          {row.payee_name && (
                            <span className="font-medium text-foreground/80">
                              {row.payee_name}
                            </span>
                          )}
                          {!fixedAccountId && <span>{row.account_name}</span>}
                          {row.reference && <span>{row.reference}</span>}
                          {row.created_by_name && (
                            <span>
                              {t("finance.statement.registeredBy", {
                                name: row.created_by_name,
                              })}
                            </span>
                          )}
                          {voided && (
                            <Badge variant="secondary">
                              {t("finance.statement.voided")}
                            </Badge>
                          )}
                        </div>
                        {voided && row.void_reason && (
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {row.void_reason}
                          </p>
                        )}
                      </div>
                      <p
                        className={cn(
                          "shrink-0 text-sm font-semibold tabular-nums",
                          voided && "line-through",
                        )}
                      >
                        −{formatMoney(row.amount, row.currency)}
                      </p>
                      <div className="flex shrink-0 items-center">
                        <button
                          type="button"
                          onClick={() => setReceiptsRow(row)}
                          title={t("finance.receipts.title")}
                          aria-label={`${t("finance.receipts.title")} (${row.attachment_count})`}
                          className={cn(
                            "flex h-9 items-center justify-center gap-1 rounded-full px-2 text-xs transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            row.attachment_count > 0
                              ? "text-gates-text-brand"
                              : "text-muted-foreground/60",
                          )}
                        >
                          <IconPaperclip className="size-4" />
                          {row.attachment_count > 0 && (
                            <span className="tabular-nums">
                              {row.attachment_count}
                            </span>
                          )}
                        </button>
                        <div className="flex size-9 items-center justify-center">
                          {canManage && !voided && (
                            <button
                              type="button"
                              onClick={() => setVoidRow(row)}
                              title={t("finance.statement.void")}
                              aria-label={t("finance.statement.void")}
                              className="flex size-9 items-center justify-center rounded-full text-muted-foreground/70 transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <IconBan className="size-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {data && data.total_rows > PAGE_SIZE && (
        <nav
          className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"
          aria-label={t("finance.expenses.pager.label")}
        >
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {t("finance.expenses.pager.range", {
              from: page * PAGE_SIZE + 1,
              to: Math.min((page + 1) * PAGE_SIZE, data.total_rows),
              total: data.total_rows,
            })}
          </p>
          <div className="flex items-center gap-2">
            <span className="hidden text-xs text-muted-foreground sm:inline">
              {t("finance.expenses.pager.page", {
                page: page + 1,
                pages: Math.ceil(data.total_rows / PAGE_SIZE),
              })}
            </span>
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              disabled={page === 0 || isLoading}
              onClick={() => setPage((n) => Math.max(0, n - 1))}
            >
              <IconChevronLeft className="mr-1 h-4 w-4" aria-hidden />{" "}
              {t("finance.expenses.pager.prev")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              disabled={(page + 1) * PAGE_SIZE >= data.total_rows || isLoading}
              onClick={() => setPage((n) => n + 1)}
            >
              {t("finance.expenses.pager.next")}{" "}
              <IconChevronRight className="ml-1 h-4 w-4" aria-hidden />
            </Button>
          </div>
        </nav>
      )}

      <VoidMovementDialog
        open={voidRow !== null}
        onOpenChange={(open) => !open && setVoidRow(null)}
        onConfirm={confirmVoid}
      />
      <ReceiptsDialog
        open={receiptsRow !== null}
        residentialId={residentialId}
        transactionId={receiptsRow?.id ?? null}
        title={
          receiptsRow
            ? `${titleOf(receiptsRow)} · ${formatMoney(receiptsRow.amount, receiptsRow.currency)}`
            : ""
        }
        canAdd={canManage}
        onOpenChange={(open) => !open && setReceiptsRow(null)}
        onChanged={() => setLocalRefresh((n) => n + 1)}
      />
    </div>
  );
}
