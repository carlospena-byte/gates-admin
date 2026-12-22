/**
 * Every posted movement of a period, grouped by day. Loaded on demand and
 * exportable to CSV. Lives inside Reports so there is one place to review a
 * period (totals, categories, accounts and the movements behind them).
 */

import {
  IconArrowDownLeft,
  IconArrowsExchange,
  IconArrowUpRight,
  IconDownload,
  IconSearch,
  IconX,
} from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Spinner } from "@/components/LoadingStates";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCategoryLabel } from "@/hooks/useCategoryLabel";
import { useI18n } from "@/i18n/useI18n";
import { downloadCsv } from "@/lib/csv";
import { fromIso } from "@/lib/date-iso";
import { dayLabel, normalize } from "@/lib/financeFormat";
import { financeErrorMessage } from "@/lib/financeErrors";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { financeService } from "@/services";
import { MOVEMENTS_LIMIT } from "@/services/financeService";
import type {
  FinAccount,
  FinCategory,
  MonthMovement,
} from "@/types/finance.types";

interface MovementsListProps {
  residentialId: string;
  from: string;
  to: string;
  currency: string;
  categories: FinCategory[];
  accounts: FinAccount[];
}

export function MovementsList({
  residentialId,
  from,
  to,
  currency,
  categories,
  accounts,
}: MovementsListProps) {
  const { t, locale } = useI18n();
  const label = useCategoryLabel();
  const [rows, setRows] = useState<MonthMovement[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [kind, setKind] = useState<"all" | "income" | "expense">("all");
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!from || !to || to < from) return;
    let stale = false;
    setIsLoading(true);
    void (async () => {
      const result = await financeService.listMovements(
        residentialId,
        from,
        to,
        accountId,
      );
      if (stale) return;
      setIsLoading(false);
      if (result.success) setRows(result.data);
      else toast.error(financeErrorMessage(result.error.message, t));
    })();
    return () => {
      stale = true;
    };
  }, [residentialId, from, to, accountId, t]);

  const categoryName = useMemo(
    () => new Map(categories.map((c) => [c.id, label(c)])),
    [categories, label],
  );

  const describe = (row: MonthMovement): string => {
    if (row.description) return row.description;
    if (row.kind === "transfer")
      return t("finance.reports.movements.transfer", {
        account: row.account_name,
      });
    return (
      (row.category_id ? categoryName.get(row.category_id) : null) ??
      t(`finance.kind.${row.kind}`)
    );
  };

  const visible = useMemo(() => {
    const terms = normalize(query).split(/\s+/).filter(Boolean);
    return rows.filter((row) => {
      if (kind !== "all" && row.kind !== kind) return false;
      if (terms.length === 0) return true;
      const haystack = normalize(
        [
          describe(row),
          row.account_name,
          row.category_id ? categoryName.get(row.category_id) : "",
          row.reference,
          row.amount.toFixed(2),
          row.occurred_on,
        ]
          .filter(Boolean)
          .join(" "),
      );
      return terms.every((term) => haystack.includes(term));
    });
    // describe() only depends on t, which changes with the locale together with `locale`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, kind, query, categoryName, locale]);

  const days = useMemo(() => {
    const groups: { date: string; rows: MonthMovement[] }[] = [];
    for (const row of visible) {
      const last = groups[groups.length - 1];
      if (last && last.date === row.occurred_on) last.rows.push(row);
      else groups.push({ date: row.occurred_on, rows: [row] });
    }
    return groups;
  }, [visible]);

  const multiMonth = useMemo(
    () => new Set(visible.map((r) => r.occurred_on.slice(0, 7))).size > 1,
    [visible],
  );

  const monthName = (iso: string) => {
    const date = fromIso(iso);
    const text = date
      ? date.toLocaleDateString(locale, { month: "long", year: "numeric" })
      : iso;
    return text.charAt(0).toUpperCase() + text.slice(1);
  };

  const exportCsv = () =>
    downloadCsv(
      `movimientos-${from}-${to}.csv`,
      [
        t("finance.statement.col.date"),
        t("finance.statement.col.description"),
        t("finance.expenses.filter.account"),
        t("finance.statement.col.category"),
        t("finance.statement.col.reference"),
        t("finance.statement.col.in"),
        t("finance.statement.col.out"),
      ],
      visible.map((row) => [
        row.occurred_on,
        describe(row),
        row.account_name,
        row.category_id ? (categoryName.get(row.category_id) ?? "") : "",
        row.reference,
        row.direction === "in" ? row.amount : "",
        row.direction === "out" ? row.amount : "",
      ]),
    );

  const accountOptions = accounts.filter(
    (a) => a.is_active || a.id === accountId,
  );
  const ALL = "__all__";

  const kindOptions: { key: "all" | "income" | "expense"; label: string }[] = [
    { key: "all", label: t("finance.statement.filter.all") },
    { key: "income", label: t("finance.reports.movements.filter.income") },
    { key: "expense", label: t("finance.reports.movements.filter.expense") },
  ];

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const row of visible) {
      if (row.kind === "income") income += row.amount;
      if (row.kind === "expense") expense += row.amount;
    }
    return { income, expense };
  }, [visible]);

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-52 flex-1 basis-60">
        <IconSearch
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("finance.statement.search")}
          aria-label={t("common.search")}
          className="h-10 w-full rounded-lg border border-input bg-gates-surface pl-9 pr-9 text-sm outline-none ring-offset-background placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring focus:ring-offset-2 [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label={t("finance.statement.searchClear")}
            className="absolute right-1.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <IconX className="size-4" />
          </button>
        )}
      </div>

      {accountOptions.length > 1 && (
        <Select
          value={accountId ?? ALL}
          onValueChange={(v) => setAccountId(v === ALL ? null : v)}
        >
          <SelectTrigger
            aria-label={t("finance.expenses.filter.account")}
            className="h-10 w-full sm:w-56"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>
              {t("finance.expenses.allAccounts")}
            </SelectItem>
            {accountOptions.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                {a.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      <div
        role="group"
        className="inline-flex h-10 items-center rounded-full border border-input bg-gates-surface p-0.5"
      >
        {kindOptions.map((option) => (
          <button
            key={option.key}
            type="button"
            aria-pressed={kind === option.key}
            onClick={() => setKind(option.key)}
            className={cn(
              "h-full rounded-full px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              kind === option.key
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );

  if (isLoading)
    return (
      <div className="space-y-4">
        {toolbar}
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      </div>
    );

  const flowIcon = (row: MonthMovement) =>
    row.kind === "transfer"
      ? {
          Icon: IconArrowsExchange,
          tone: "bg-secondary text-secondary-foreground",
        }
      : row.direction === "in"
        ? {
            Icon: IconArrowDownLeft,
            tone: "bg-gates-success-bg text-gates-text-brand",
          }
        : {
            Icon: IconArrowUpRight,
            tone: "bg-destructive/10 text-destructive",
          };

  return (
    <div className="space-y-4">
      {toolbar}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {rows.length >= MOVEMENTS_LIMIT
            ? t("finance.reports.movements.limit", { count: rows.length })
            : t("finance.periods.figures", {
                income: formatMoney(totals.income, currency),
                expense: formatMoney(totals.expense, currency),
                count: visible.length,
              })}
        </p>
        <Button
          size="sm"
          variant="ghost"
          className="rounded-full"
          onClick={exportCsv}
          disabled={visible.length === 0}
        >
          <IconDownload className="mr-1.5 size-4" />{" "}
          {t("finance.reports.movements.export")}
        </Button>
      </div>

      {visible.length === 0 ? (
        <p className="rounded-lg border bg-gates-surface px-4 py-8 text-center text-sm text-muted-foreground">
          {t("finance.reports.movements.empty")}
        </p>
      ) : (
        <div className="space-y-4">
          {days.map((day, index) => {
            const month = day.date.slice(0, 7);
            const isFirstOfMonth =
              index === 0 || days[index - 1].date.slice(0, 7) !== month;
            const isLastOfMonth =
              index === days.length - 1 ||
              days[index + 1].date.slice(0, 7) !== month;
            let net = 0;
            let hasFlow = false;
            for (const row of day.rows) {
              if (row.kind === "income") {
                net += row.amount;
                hasFlow = true;
              } else if (row.kind === "expense") {
                net -= row.amount;
                hasFlow = true;
              }
            }
            return (
              <div key={day.date} className="space-y-4">
                {isFirstOfMonth && multiMonth && (
                  <h3 className="pt-1 text-sm font-semibold">
                    {monthName(day.date)}
                  </h3>
                )}
                <div className="relative pl-6">
                  {!isLastOfMonth && (
                    <span
                      aria-hidden
                      className="absolute -bottom-4 left-[4px] top-4 w-px bg-border"
                    />
                  )}
                  <span
                    aria-hidden
                    className="absolute left-0 top-[5px] size-2.5 rounded-full bg-primary"
                  />
                  <div className="mb-2 flex items-baseline justify-between gap-3">
                    <p className="text-sm font-semibold first-letter:uppercase">
                      {dayLabel(day.date, locale)}
                    </p>
                    {hasFlow && (
                      <p className="text-xs text-muted-foreground">
                        {t("finance.reports.movements.dayNet")}{" "}
                        <span className="font-medium tabular-nums text-foreground">
                          {net < 0 ? "−" : ""}
                          {formatMoney(Math.abs(net), currency)}
                        </span>
                      </p>
                    )}
                  </div>
                  <ul className="divide-y overflow-hidden rounded-xl border bg-gates-surface">
                    {day.rows.map((row) => {
                      const { Icon, tone } = flowIcon(row);
                      return (
                        <li
                          key={row.id}
                          className="flex items-center gap-3 px-3.5 py-3"
                        >
                          <span
                            aria-hidden
                            className={cn(
                              "flex size-8 shrink-0 items-center justify-center rounded-full",
                              tone,
                            )}
                          >
                            <Icon className="size-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">
                              {describe(row)}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {[
                                row.account_name,
                                row.category_id
                                  ? categoryName.get(row.category_id)
                                  : null,
                                row.reference,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          </div>
                          <span
                            className={cn(
                              "shrink-0 text-sm font-semibold tabular-nums",
                              row.kind === "transfer"
                                ? "text-muted-foreground"
                                : row.direction === "in"
                                  ? "text-gates-text-brand"
                                  : "text-foreground",
                            )}
                          >
                            {row.direction === "in" ? "+" : "−"}
                            {formatMoney(row.amount, currency)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
