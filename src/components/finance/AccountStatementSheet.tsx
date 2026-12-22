/**
 * Statement of one account over a date range: opening / in / out / closing
 * and every movement with its running balance. Manual movements (transfers)
 * can be voided here; payments mirrored from Billing are edited in Billing.
 */

import {
  IconArrowDownLeft,
  IconArrowUpRight,
  IconArrowsExchange,
  IconBan,
  IconDownload,
  IconPaperclip,
  IconSearch,
  IconX,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@/i18n/useI18n";
import { isMessageKey } from "@/i18n/messages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { PeriodFilter } from "@/components/finance/PeriodFilter";
import { VoidMovementDialog } from "@/components/finance/VoidMovementDialog";
import { Spinner } from "@/components/LoadingStates";
import { downloadCsv } from "@/lib/csv";
import { toIso } from "@/lib/date-iso";
import {
  dateTime,
  dayLabel,
  normalize,
  rangeDates,
  stamp,
  type DirectionFilter,
  type RangeKey,
} from "@/lib/financeFormat";
import { financeErrorMessage } from "@/lib/financeErrors";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { financeService } from "@/services";
import type {
  AccountStatement,
  FinAccount,
  FinCategory,
  StatementRow,
} from "@/types/finance.types";

const FLOW_STYLE = {
  in: "bg-gates-success-bg text-gates-text-brand",
  out: "bg-destructive/10 text-destructive",
  transfer: "bg-secondary text-secondary-foreground",
} as const;

interface AccountStatementSheetProps {
  account: FinAccount | null;
  categories: FinCategory[];
  /** False for read-only viewers: no voiding. */
  canManage: boolean;
  onClose: () => void;
  /** Called after a movement is voided so balances elsewhere refresh. */
  onChanged: () => void;
}

export function AccountStatementSheet({
  account,
  categories,
  canManage,
  onClose,
  onChanged,
}: AccountStatementSheetProps) {
  const { t, locale } = useI18n();
  const [range, setRange] = useState<RangeKey>("thisYear");
  const [filter, setFilter] = useState<DirectionFilter>("all");
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState(() => rangeDates("thisYear", "")[0]);
  const [to, setTo] = useState(() => toIso(new Date()));
  const [statement, setStatement] = useState<AccountStatement | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [voidRow, setVoidRow] = useState<StatementRow | null>(null);

  const accountId = account?.id;
  const currency = account?.currency ?? "USD";

  const load = useCallback(async () => {
    if (!accountId || !from || !to) return;
    setIsLoading(true);
    const result = await financeService.getStatement(accountId, from, to);
    setIsLoading(false);
    if (result.success) setStatement(result.data);
    else toast.error(financeErrorMessage(result.error.message, t));
  }, [accountId, from, to, t]);

  useEffect(() => {
    setStatement(null);
    if (accountId) {
      const [f, t2] = rangeDates("thisYear", "");
      setRange("thisYear");
      setFilter("all");
      setQuery("");
      setFrom(f);
      setTo(t2);
    }
  }, [accountId]);

  useEffect(() => {
    void load();
  }, [load]);

  const categoryName = useMemo(() => {
    const byId = new Map<string, string>();
    for (const category of categories) {
      const key = category.system_key
        ? `finance.category.${category.system_key}`
        : "";
      byId.set(category.id, key && isMessageKey(key) ? t(key) : category.name);
    }
    return byId;
  }, [categories, t]);

  const describe = (row: StatementRow): string => {
    if (row.kind === "transfer") {
      const base = t(
        row.direction === "out"
          ? "finance.statement.transferTo"
          : "finance.statement.transferFrom",
        {
          account: row.counterpart_account ?? "—",
        },
      );
      const label = row.is_replenishment
        ? `${t("finance.statement.replenishment")} · ${base}`
        : base;
      return row.description ? `${label} · ${row.description}` : label;
    }
    if (row.source === "cash_count")
      return row.description || t("finance.statement.countAdjustment");
    if (row.description) return row.description;
    const category = row.category_id
      ? categories.find((c) => c.id === row.category_id)
      : undefined;
    return (
      (category ? categoryName.get(category.id) : null) ??
      t(`finance.kind.${row.kind}`)
    );
  };

  const voidReasonText = (row: StatementRow): string | null => {
    if (!row.void_reason) return null;
    return row.void_reason.startsWith("charge_payment")
      ? t("finance.statement.voidedByBilling")
      : row.void_reason;
  };

  const confirmVoid = async (reason: string): Promise<boolean> => {
    if (!voidRow) return false;
    const result = await financeService.voidTransaction(voidRow.id, reason);
    if (!result.success) {
      toast.error(financeErrorMessage(result.error.message, t));
      return false;
    }
    toast.success(t("finance.statement.voidDone"));
    await load();
    onChanged();
    return true;
  };

  const exportCsv = () => {
    if (!account || !statement) return;
    downloadCsv(
      `estado-cuenta-${account.name.replace(/\s+/g, "-").toLowerCase()}-${from}-${to}.csv`,
      [
        t("finance.statement.col.date"),
        t("finance.statement.col.description"),
        t("finance.statement.col.category"),
        t("finance.statement.col.reference"),
        t("finance.statement.col.in"),
        t("finance.statement.col.out"),
        t("finance.statement.col.balance"),
        t("common.status"),
      ],
      [...statement.rows]
        .reverse()
        .map((row) => [
          row.occurred_on,
          describe(row),
          row.category_id ? (categoryName.get(row.category_id) ?? "") : "",
          row.reference,
          row.direction === "in" ? row.amount : "",
          row.direction === "out" ? row.amount : "",
          row.running_balance,
          row.status === "voided" ? t("finance.statement.voided") : "",
        ]),
    );
  };

  const rows = useMemo(() => {
    const terms = normalize(query).split(/\s+/).filter(Boolean);
    return (statement?.rows ?? []).filter((row) => {
      if (filter !== "all" && row.direction !== filter) return false;
      if (terms.length === 0) return true;
      const haystack = normalize(
        [
          describe(row),
          row.category_id ? categoryName.get(row.category_id) : "",
          row.reference,
          row.counterpart_account,
          row.amount.toFixed(2),
          row.occurred_on,
          stamp(row, locale),
        ]
          .filter(Boolean)
          .join(" "),
      );
      return terms.every((term) => haystack.includes(term));
    });
    // describe() only depends on t, which changes with the locale together with `locale`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statement, filter, query, categoryName, locale]);

  // Rows come newest first; group consecutive ones by day.
  const days = useMemo(() => {
    const groups: { date: string; rows: StatementRow[] }[] = [];
    for (const row of rows) {
      const last = groups[groups.length - 1];
      if (last && last.date === row.occurred_on) last.rows.push(row);
      else groups.push({ date: row.occurred_on, rows: [row] });
    }
    return groups;
  }, [rows]);

  const filterOptions: { key: DirectionFilter; label: string }[] = [
    { key: "all", label: t("finance.statement.filter.all") },
    { key: "in", label: t("finance.statement.filter.in") },
    { key: "out", label: t("finance.statement.filter.out") },
  ];

  const chip = (active: boolean) =>
    cn(
      "h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      active
        ? "border-primary bg-primary text-primary-foreground"
        : "border-input bg-gates-surface text-foreground hover:bg-accent",
    );

  return (
    <>
      <Sheet
        open={account !== null}
        onOpenChange={(open) => !open && onClose()}
      >
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 p-0 sm:max-w-xl"
        >
          <SheetHeader className="space-y-1 border-b px-5 pb-4 pt-5 pr-14 text-left sm:px-6">
            <SheetTitle>
              {t("finance.statement.title", { name: account?.name ?? "" })}
            </SheetTitle>
            <SheetDescription>
              {account
                ? `${t(`finance.accountType.${account.type}`)} · ${account.currency}`
                : ""}
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
            {/* Period */}
            <PeriodFilter
              value={{ range, from, to }}
              onChange={(next) => {
                setRange(next.range);
                setFrom(next.from);
                setTo(next.to);
              }}
              openingDate={account?.opening_date ?? ""}
            />

            {/* Summary: closing balance up front, the rest as context */}
            {statement && (
              <div className="rounded-xl border bg-gates-surface p-4">
                <p className="text-xs font-medium text-muted-foreground">
                  {t("finance.statement.closing")}
                </p>
                <p className="mt-0.5 text-3xl font-semibold tracking-tight tabular-nums">
                  {formatMoney(statement.closing_balance, currency)}
                </p>
                <dl className="mt-4 grid grid-cols-3 gap-3 border-t pt-3 text-sm">
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      {t("finance.statement.opening")}
                    </dt>
                    <dd className="font-medium tabular-nums">
                      {formatMoney(statement.opening_balance, currency)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      {t("finance.statement.in")}
                    </dt>
                    <dd className="font-medium tabular-nums text-gates-text-brand">
                      +{formatMoney(statement.total_in, currency)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      {t("finance.statement.out")}
                    </dt>
                    <dd className="font-medium tabular-nums text-destructive">
                      −{formatMoney(statement.total_out, currency)}
                    </dd>
                  </div>
                </dl>
              </div>
            )}

            {/* Search + filters stay in view while the list scrolls */}
            <div className="sticky -top-5 z-10 -mx-5 space-y-3 border-b bg-background/95 px-5 py-3 backdrop-blur sm:-mx-6 sm:px-6">
              <div className="relative">
                <IconSearch
                  className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("finance.statement.search")}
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2">
                  {filterOptions.map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      className={chip(filter === option.key)}
                      onClick={() => setFilter(option.key)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  onClick={exportCsv}
                  disabled={!statement || statement.rows.length === 0}
                >
                  <IconDownload className="mr-1.5 h-4 w-4" />{" "}
                  {t("finance.statement.export")}
                </Button>
              </div>
              {statement &&
                statement.rows.length > 0 &&
                (filter !== "all" || query.trim() !== "") && (
                  <p
                    className="text-xs text-muted-foreground"
                    aria-live="polite"
                  >
                    {t("finance.statement.resultCount", {
                      count: rows.length,
                      total: statement.rows.length,
                    })}
                  </p>
                )}
            </div>

            {/* Movements, grouped by day */}
            {isLoading && !statement ? (
              <div className="flex justify-center py-10">
                <Spinner />
              </div>
            ) : statement && statement.rows.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                {t("finance.statement.empty")}
              </p>
            ) : rows.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                {t("finance.statement.emptyFiltered")}
              </p>
            ) : (
              <div className="space-y-5">
                {days.map((day) => (
                  <section key={day.date}>
                    <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground first-letter:uppercase">
                      {dayLabel(day.date, locale)}
                    </h3>
                    <ul className="divide-y">
                      {day.rows.map((row) => {
                        const voided = row.status === "voided";
                        const fromBilling = row.source === "charge_payment";
                        const flow =
                          row.kind === "transfer" ? "transfer" : row.direction;
                        const Icon =
                          row.kind === "transfer"
                            ? IconArrowsExchange
                            : row.direction === "in"
                              ? IconArrowDownLeft
                              : IconArrowUpRight;
                        const category = row.category_id
                          ? categoryName.get(row.category_id)
                          : null;
                        return (
                          <li
                            key={row.id}
                            className={cn(
                              "flex items-center gap-3 py-3",
                              voided && "opacity-60",
                            )}
                          >
                            <span
                              className={cn(
                                "flex size-10 shrink-0 items-center justify-center rounded-full",
                                FLOW_STYLE[flow],
                              )}
                            >
                              <Icon className="size-[18px]" aria-hidden />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p
                                className={cn(
                                  "text-sm font-medium leading-5",
                                  voided && "line-through",
                                )}
                              >
                                {describe(row)}
                              </p>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                                <time dateTime={row.created_at}>
                                  {stamp(row, locale)}
                                </time>
                                {category && (
                                  <span className="rounded-full bg-secondary px-2 py-0.5 text-secondary-foreground">
                                    {category}
                                  </span>
                                )}
                                {row.payee_name && (
                                  <span className="font-medium text-foreground/80">
                                    {row.payee_name}
                                  </span>
                                )}
                                {row.reference && <span>{row.reference}</span>}
                                {row.attachment_count > 0 && (
                                  <span className="inline-flex items-center gap-0.5 text-gates-text-brand">
                                    <IconPaperclip
                                      className="size-3.5"
                                      aria-hidden
                                    />{" "}
                                    {row.attachment_count}
                                  </span>
                                )}
                                {row.created_by_name && (
                                  <span>
                                    {t("finance.statement.registeredBy", {
                                      name: row.created_by_name,
                                    })}
                                  </span>
                                )}
                                {fromBilling && (
                                  <span
                                    className="rounded-full border px-2 py-0.5"
                                    title={t("finance.statement.fromBilling")}
                                  >
                                    {t("appSidebar.nav.billing")}
                                  </span>
                                )}
                                {voided && (
                                  <Badge variant="secondary">
                                    {t("finance.statement.voided")}
                                  </Badge>
                                )}
                              </div>
                              {voided && voidReasonText(row) && (
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                  {voidReasonText(row)}
                                </p>
                              )}
                              {voided &&
                                row.voided_by_name &&
                                row.voided_at && (
                                  <p className="text-xs text-muted-foreground">
                                    {t("finance.statement.voidedBy", {
                                      name: row.voided_by_name,
                                      when: dateTime(row.voided_at, locale),
                                    })}
                                  </p>
                                )}
                            </div>
                            <div className="shrink-0 text-right">
                              <p
                                className={cn(
                                  "text-sm font-semibold tabular-nums",
                                  row.direction === "in"
                                    ? "text-gates-text-brand"
                                    : "text-foreground",
                                  voided && "line-through",
                                )}
                              >
                                {row.direction === "in" ? "+" : "−"}
                                {formatMoney(row.amount, currency)}
                              </p>
                              {!voided && (
                                <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                                  {t("finance.statement.runningBalance", {
                                    amount: formatMoney(
                                      row.running_balance,
                                      currency,
                                    ),
                                  })}
                                </p>
                              )}
                            </div>
                            {/* Fixed-width slot so amounts line up whether or not a row can be voided. */}
                            <div className="flex size-9 shrink-0 items-center justify-center">
                              {canManage &&
                                !voided &&
                                !fromBilling &&
                                row.source !== "cash_count" && (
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
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <VoidMovementDialog
        open={voidRow !== null}
        onOpenChange={(open) => !open && setVoidRow(null)}
        onConfirm={confirmVoid}
      />
    </>
  );
}
