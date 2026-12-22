/**
 * Accounts payable: supplier bills that are owed, with due dates. A bill only
 * becomes an expense (and moves money) when it is paid.
 */

import { IconPlus, IconSearch, IconX } from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  BillDialog,
  type BillFormValues,
} from "@/components/finance/BillDialog";
import {
  PayBillDialog,
  type PayBillValues,
} from "@/components/finance/PayBillDialog";
import { RecurringPanel } from "@/components/finance/RecurringPanel";
import { VoidMovementDialog } from "@/components/finance/VoidMovementDialog";
import { Spinner } from "@/components/LoadingStates";
import { AnimatedNumber } from "@/components/ui/animated";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useCategoryLabel } from "@/hooks/useCategoryLabel";
import { useI18n } from "@/i18n/useI18n";
import { billDueState } from "@/lib/billDue";
import { fromIso, toIso } from "@/lib/date-iso";
import { financeErrorMessage } from "@/lib/financeErrors";
import { normalize } from "@/lib/financeFormat";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { financeService } from "@/services";
import type {
  ApprovalRow,
  FinAccount,
  FinBill,
  FinBillStatus,
  FinBillsSummary,
  FinCategory,
  FinPayee,
  FinRecurring,
} from "@/types/finance.types";

type StatusFilter = FinBillStatus;
const STATUSES: StatusFilter[] = ["open", "paid", "voided"];

interface BillsTabProps {
  residentialId: string;
  currency: string;
  accounts: FinAccount[];
  /** Active expense categories. */
  categories: FinCategory[];
  /** All suppliers; inactive ones are only offered for bills that already use them. */
  payees: FinPayee[];
  canManage: boolean;
  /** Bills above this need an approval first; null = no limit for this user. */
  approvalLimit: number | null;
  approvals: ApprovalRow[];
  refreshKey: number;
  /** Called after money moved, so balances and the other tabs refresh. */
  onChanged: () => void;
}

function Stat({
  label,
  count,
  total,
  currency,
  tone,
}: {
  label: string;
  count: number;
  total: number;
  currency: string;
  tone?: "danger" | "warn";
}) {
  const { t } = useI18n();
  return (
    <div className="rounded-xl border bg-gates-surface p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 text-2xl font-semibold tabular-nums",
          tone === "danger" && count > 0 && "text-destructive",
          tone === "warn" && count > 0 && "text-gates-warning",
        )}
      >
        <AnimatedNumber
          value={total}
          format={(n) => formatMoney(n, currency)}
        />
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {t("finance.bills.count", { count })}
      </p>
    </div>
  );
}

export function BillsTab({
  residentialId,
  currency,
  accounts,
  categories,
  payees,
  canManage,
  approvalLimit,
  approvals,
  refreshKey,
  onChanged,
}: BillsTabProps) {
  const { t, locale } = useI18n();
  const categoryLabel = useCategoryLabel();
  const [bills, setBills] = useState<FinBill[]>([]);
  const [templates, setTemplates] = useState<FinRecurring[]>([]);
  const [section, setSection] = useState<"bills" | "recurring">("bills");
  const [summary, setSummary] = useState<FinBillsSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [localKey, setLocalKey] = useState(0);
  const [status, setStatus] = useState<StatusFilter>("open");
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<{ open: boolean; bill: FinBill | null }>(
    { open: false, bill: null },
  );
  const [paying, setPaying] = useState<FinBill | null>(null);
  const [voiding, setVoiding] = useState<FinBill | null>(null);

  useEffect(() => {
    let stale = false;
    setIsLoading(true);
    void (async () => {
      const [list, totals, recurring] = await Promise.all([
        financeService.listBills(residentialId),
        financeService.getBillsSummary(residentialId),
        financeService.listRecurring(residentialId),
      ]);
      if (stale) return;
      setIsLoading(false);
      if (list.success) setBills(list.data);
      else toast.error(financeErrorMessage(list.error.message, t));
      if (totals.success) setSummary(totals.data);
      if (recurring.success) setTemplates(recurring.data);
    })();
    return () => {
      stale = true;
    };
  }, [residentialId, refreshKey, localKey, t]);

  const payeeName = useMemo(() => {
    const byId = new Map(payees.map((p) => [p.id, p.name]));
    return (id: string) => byId.get(id) ?? "—";
  }, [payees]);
  const categoryName = useMemo(() => {
    const byId = new Map(categories.map((c) => [c.id, c]));
    return (id: string) => {
      const category = byId.get(id);
      return category ? categoryLabel(category) : "—";
    };
  }, [categories, categoryLabel]);

  // The residential's own "today" comes from the server; the browser's is the fallback.
  const today = summary?.today ?? toIso(new Date());
  const dayText = (iso: string | null) => {
    const date = iso ? fromIso(iso) : null;
    return date
      ? date.toLocaleDateString(locale, {
          day: "numeric",
          month: "short",
          year: "numeric",
        })
      : (iso ?? "");
  };

  const counts = useMemo(() => {
    const result: Record<StatusFilter, number> = {
      open: 0,
      paid: 0,
      voided: 0,
    };
    for (const bill of bills) result[bill.status] += 1;
    return result;
  }, [bills]);

  const rows = useMemo(() => {
    const terms = normalize(query).split(/\s+/).filter(Boolean);
    const list = bills.filter((bill) => {
      if (bill.status !== status) return false;
      if (terms.length === 0) return true;
      const haystack = normalize(
        [
          payeeName(bill.payee_id),
          bill.reference,
          bill.description,
          categoryName(bill.category_id),
        ]
          .filter(Boolean)
          .join(" "),
      );
      return terms.every((term) => haystack.includes(term));
    });
    // Open: soonest due first (the list is already ordered by due date). Paid: latest payment first.
    if (status === "paid")
      list.sort((a, b) => (b.paid_on ?? "").localeCompare(a.paid_on ?? ""));
    if (status === "voided")
      list.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return list;
  }, [bills, status, query, payeeName, categoryName]);

  const payableAccounts = useMemo(
    () => accounts.filter((a) => a.is_active && a.currency === currency),
    [accounts, currency],
  );
  const formPayees = useMemo(
    () => payees.filter((p) => p.is_active || p.id === dialog.bill?.payee_id),
    [payees, dialog.bill?.payee_id],
  );
  const formCategories = useMemo(
    () =>
      categories.filter(
        (c) => c.is_active || c.id === dialog.bill?.category_id,
      ),
    [categories, dialog.bill?.category_id],
  );

  const refresh = useCallback(() => setLocalKey((n) => n + 1), []);

  const run = async <T,>(
    action: () => Promise<
      | { success: true; data: T }
      | { success: false; error: { message: string } }
    >,
  ) => {
    setIsSubmitting(true);
    const result = await action();
    setIsSubmitting(false);
    if (!result.success) {
      toast.error(financeErrorMessage(result.error.message, t));
      return false;
    }
    return true;
  };

  const saveBill = async (values: BillFormValues): Promise<boolean> => {
    const editing = dialog.bill;
    const ok = await run(() =>
      editing
        ? financeService.updateBill(editing.id, values)
        : financeService.createBill({ residentialId, ...values }),
    );
    if (!ok) return false;
    toast.success(
      editing ? t("finance.bills.updated") : t("finance.bills.created"),
    );
    refresh();
    return true;
  };

  const payBill = async (values: PayBillValues): Promise<boolean> => {
    if (!paying) return false;
    setIsSubmitting(true);
    const result = await financeService.payBill({
      billId: paying.id,
      ...values,
    });
    setIsSubmitting(false);
    if (!result.success) {
      toast.error(financeErrorMessage(result.error.message, t));
      return false;
    }
    toast.success(t("finance.bills.paid"));
    refresh();
    onChanged();
    return true;
  };

  const requestBillApproval = async (bill: FinBill) => {
    const ok = await run(() =>
      financeService.requestApproval({ residentialId, billId: bill.id }),
    );
    if (!ok) return;
    toast.success(t("finance.approvals.sent"));
    onChanged();
  };

  /** Where an open bill stands: payable, waiting, or still to be asked for. */
  const approvalState = (bill: FinBill): "pay" | "waiting" | "ask" => {
    if (approvalLimit === null || bill.amount <= approvalLimit) return "pay";
    const request = approvals.find(
      (a) =>
        a.bill_id === bill.id &&
        (a.status === "pending" || a.status === "approved"),
    );
    if (!request) return "ask";
    return request.status === "approved" ? "pay" : "waiting";
  };

  const voidBill = async (reason: string): Promise<boolean> => {
    if (!voiding) return false;
    const ok = await run(() => financeService.voidBill(voiding.id, reason));
    if (!ok) return false;
    toast.success(t("finance.bills.voided"));
    refresh();
    return true;
  };

  const chip = (active: boolean) =>
    cn(
      "h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      active
        ? "border-primary bg-primary text-primary-foreground"
        : "border-input bg-gates-surface text-foreground hover:bg-accent",
    );

  const dueBadge = (bill: FinBill) => {
    const due = billDueState(bill.due_on, today);
    if (due.state === "overdue")
      return (
        <Badge variant="destructive">
          {t("finance.bills.overdueDays", { days: due.days })}
        </Badge>
      );
    if (due.state === "today")
      return <Badge variant="warning">{t("finance.bills.dueToday")}</Badge>;
    if (due.state === "soon")
      return (
        <Badge variant="warning">
          {t("finance.bills.dueInDays", { days: due.days })}
        </Badge>
      );
    return (
      <Badge variant="secondary">
        {t("finance.bills.dueInDays", { days: due.days })}
      </Badge>
    );
  };

  if (isLoading && bills.length === 0) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }

  const newButton = canManage && (
    <Button
      size="sm"
      className="rounded-full"
      onClick={() => setDialog({ open: true, bill: null })}
    >
      <IconPlus className="mr-1.5 h-4 w-4" /> {t("finance.bills.new")}
    </Button>
  );

  return (
    <div className="space-y-5">
      <div className="flex gap-2">
        {(["bills", "recurring"] as const).map((option) => (
          <button
            key={option}
            type="button"
            className={chip(section === option)}
            onClick={() => setSection(option)}
          >
            {t(`finance.bills.section.${option}`)}
            {option === "recurring" && templates.length > 0
              ? ` · ${templates.length}`
              : ""}
          </button>
        ))}
      </div>

      {section === "recurring" ? (
        <RecurringPanel
          residentialId={residentialId}
          currency={currency}
          today={today}
          templates={templates}
          bills={bills}
          payees={payees}
          categories={categories}
          canManage={canManage}
          onChanged={refresh}
          onGenerated={() => {
            setStatus("open");
            setSection("bills");
          }}
        />
      ) : bills.length === 0 ? (
        <EmptyState
          title={t("finance.bills.empty.title")}
          description={t("finance.bills.empty.description")}
          action={newButton || undefined}
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat
              label={t("finance.bills.stat.open")}
              count={summary?.open_count ?? 0}
              total={summary?.open_total ?? 0}
              currency={currency}
            />
            <Stat
              label={t("finance.bills.stat.overdue")}
              count={summary?.overdue_count ?? 0}
              total={summary?.overdue_total ?? 0}
              currency={currency}
              tone="danger"
            />
            <Stat
              label={t("finance.bills.stat.week")}
              count={summary?.due_week_count ?? 0}
              total={summary?.due_week_total ?? 0}
              currency={currency}
              tone="warn"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[16rem] flex-1">
              <IconSearch
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("finance.bills.search")}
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
            {newButton}
          </div>

          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {STATUSES.map((option) => (
              <button
                key={option}
                type="button"
                className={chip(status === option)}
                onClick={() => setStatus(option)}
              >
                {t(`finance.bills.status.${option}`)} · {counts[option]}
              </button>
            ))}
          </div>

          {rows.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {query
                ? t("finance.bills.emptyFiltered")
                : t(`finance.bills.emptyStatus.${status}`)}
            </p>
          ) : (
            <ul className="divide-y rounded-xl border">
              {rows.map((bill) => (
                <li
                  key={bill.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
                >
                  <div className="min-w-0 flex-1 basis-56">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-medium">
                        {payeeName(bill.payee_id)}
                      </span>
                      {bill.status === "open" && dueBadge(bill)}
                    </div>
                    <p className="mt-0.5 truncate text-sm text-muted-foreground">
                      {[
                        bill.description,
                        bill.reference,
                        categoryName(bill.category_id),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {bill.status === "paid"
                        ? t("finance.bills.paidOnDate", {
                            date: dayText(bill.paid_on),
                          })
                        : bill.status === "voided"
                          ? t("finance.bills.voidedWhy", {
                              reason: bill.void_reason ?? "",
                            })
                          : t("finance.bills.dueDate", {
                              date: dayText(bill.due_on),
                            })}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "text-base font-semibold tabular-nums",
                      bill.status === "voided" &&
                        "text-muted-foreground line-through",
                    )}
                  >
                    {formatMoney(bill.amount, bill.currency)}
                  </span>
                  {canManage && bill.status === "open" && (
                    <div className="flex items-center gap-1.5">
                      {approvalState(bill) === "waiting" ? (
                        <Badge variant="warning">
                          {t("finance.approvals.waiting")}
                        </Badge>
                      ) : (
                        <Button
                          size="sm"
                          className="rounded-full"
                          onClick={() =>
                            approvalState(bill) === "ask"
                              ? void requestBillApproval(bill)
                              : setPaying(bill)
                          }
                          disabled={isSubmitting}
                        >
                          {approvalState(bill) === "ask"
                            ? t("finance.approvals.request")
                            : t("finance.bills.pay")}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setDialog({ open: true, bill })}
                        disabled={isSubmitting}
                      >
                        {t("common.edit")}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setVoiding(bill)}
                        disabled={isSubmitting}
                      >
                        {t("finance.bills.void")}
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <BillDialog
        open={dialog.open}
        bill={dialog.bill}
        payees={formPayees}
        categories={formCategories}
        currency={currency}
        isSubmitting={isSubmitting}
        onOpenChange={(open) => setDialog((prev) => ({ ...prev, open }))}
        onSubmit={saveBill}
      />
      <PayBillDialog
        open={paying !== null}
        bill={paying}
        payeeName={paying ? payeeName(paying.payee_id) : ""}
        accounts={payableAccounts}
        isSubmitting={isSubmitting}
        onOpenChange={(open) => !open && setPaying(null)}
        onSubmit={payBill}
      />
      <VoidMovementDialog
        open={voiding !== null}
        title={t("finance.bills.voidTitle")}
        description={t("finance.bills.voidDescription")}
        confirmLabel={t("finance.bills.void")}
        onOpenChange={(open) => !open && setVoiding(null)}
        onConfirm={voidBill}
      />
    </div>
  );
}
