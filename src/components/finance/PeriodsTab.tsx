/**
 * Monthly close: review each finished month and close it so nothing dated in
 * it can change anymore. Reopening needs a reason and is kept in the history.
 */

import { IconLock, IconLockOpen, IconListDetails } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { VoidMovementDialog } from "@/components/finance/VoidMovementDialog";
import { Spinner } from "@/components/LoadingStates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { useI18n } from "@/i18n/useI18n";
import { dateTime } from "@/lib/financeFormat";
import { fromIso } from "@/lib/date-iso";
import { financeErrorMessage } from "@/lib/financeErrors";
import { formatMoney } from "@/lib/money";
import { financeService } from "@/services";
import type {
  PeriodEvent,
  PeriodRow,
  PeriodsOverview,
} from "@/types/finance.types";

interface PeriodsTabProps {
  residentialId: string;
  canManage: boolean;
  refreshKey: number;
  /** Jump to Reports on that month (first day, YYYY-MM-DD). */
  onOpenReport: (period: string) => void;
}

export function PeriodsTab({
  residentialId,
  canManage,
  refreshKey,
  onOpenReport,
}: PeriodsTabProps) {
  const { t, locale } = useI18n();
  const [overview, setOverview] = useState<PeriodsOverview | null>(null);
  const [events, setEvents] = useState<PeriodEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [localKey, setLocalKey] = useState(0);
  const [closing, setClosing] = useState<PeriodRow | null>(null);
  const [reopening, setReopening] = useState<PeriodRow | null>(null);

  useEffect(() => {
    let stale = false;
    setIsLoading(true);
    void (async () => {
      const [periods, history] = await Promise.all([
        financeService.getPeriodsOverview(residentialId),
        financeService.listPeriodEvents(residentialId),
      ]);
      if (stale) return;
      setIsLoading(false);
      if (periods.success) setOverview(periods.data);
      else toast.error(financeErrorMessage(periods.error.message, t));
      if (history.success) setEvents(history.data);
    })();
    return () => {
      stale = true;
    };
  }, [residentialId, refreshKey, localKey, t]);

  const monthName = (iso: string) => {
    const date = fromIso(iso);
    const text = date
      ? date.toLocaleDateString(locale, { month: "long", year: "numeric" })
      : iso;
    return text.charAt(0).toUpperCase() + text.slice(1);
  };

  const apply = async (
    action: () => Promise<
      { success: true } | { success: false; error: { message: string } }
    >,
    done: string,
  ): Promise<boolean> => {
    setIsSubmitting(true);
    const result = await action();
    setIsSubmitting(false);
    if (!result.success) {
      toast.error(financeErrorMessage(result.error.message, t));
      return false;
    }
    toast.success(done);
    setLocalKey((n) => n + 1);
    return true;
  };

  if (isLoading && !overview) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }

  const months = overview?.months ?? [];
  const currency = overview?.currency ?? "USD";

  if (months.length === 0) {
    return (
      <EmptyState
        title={t("finance.periods.empty.title")}
        description={t("finance.periods.empty.description")}
      />
    );
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        {t("finance.periods.intro")}
      </p>

      <ul className="divide-y rounded-xl border">
        {months.map((row) => (
          <li
            key={row.period}
            className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
          >
            <div className="min-w-0 flex-1 basis-56">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{monthName(row.period)}</span>
                {row.closed ? (
                  <Badge variant="success">
                    <IconLock className="mr-1 size-3" aria-hidden />{" "}
                    {t("finance.periods.closed")}
                  </Badge>
                ) : (
                  <Badge variant="secondary">{t("finance.periods.open")}</Badge>
                )}
                {!row.closed && row.open_bills > 0 && (
                  <Badge variant="warning">
                    {t("finance.periods.openBills", { count: row.open_bills })}
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {t("finance.periods.figures", {
                  income: formatMoney(row.income, currency),
                  expense: formatMoney(row.expense, currency),
                  count: row.movements,
                })}
              </p>
              {row.closed && row.closed_at && (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {t("finance.periods.closedBy", {
                    who: row.closed_by ?? "—",
                    when: dateTime(row.closed_at, locale),
                  })}
                </p>
              )}
            </div>
            <Button
              size="sm"
              variant="outline"
              className="rounded-full"
              onClick={() => onOpenReport(row.period)}
            >
              <IconListDetails className="mr-1.5 size-4" />{" "}
              {t("finance.periods.summary")}
            </Button>
            {canManage &&
              (row.closed ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-full"
                  onClick={() => setReopening(row)}
                  disabled={isSubmitting}
                >
                  <IconLockOpen className="mr-1.5 size-4" />{" "}
                  {t("finance.periods.reopen")}
                </Button>
              ) : (
                <Button
                  size="sm"
                  className="rounded-full"
                  onClick={() => setClosing(row)}
                  disabled={isSubmitting}
                >
                  <IconLock className="mr-1.5 size-4" />{" "}
                  {t("finance.periods.close")}
                </Button>
              ))}
          </li>
        ))}
      </ul>

      {events.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">
            {t("finance.periods.history")}
          </h3>
          <ul className="divide-y rounded-xl border text-sm">
            {events.map((event) => (
              <li key={event.id} className="px-4 py-2.5">
                <p>
                  {event.action === "closed"
                    ? t("finance.periods.event.closed", {
                        month: monthName(event.period),
                        who: event.user_name ?? "—",
                      })
                    : t("finance.periods.event.reopened", {
                        month: monthName(event.period),
                        who: event.user_name ?? "—",
                      })}
                </p>
                {event.reason && (
                  <p className="text-muted-foreground">“{event.reason}”</p>
                )}
                <p className="text-xs text-muted-foreground">
                  {dateTime(event.created_at, locale)}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Dialog
        open={closing !== null}
        onOpenChange={(open) => !isSubmitting && !open && setClosing(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {t("finance.periods.closeTitle", {
                month: closing ? monthName(closing.period) : "",
              })}
            </DialogTitle>
            <DialogDescription>
              {t("finance.periods.closeDescription")}
            </DialogDescription>
          </DialogHeader>
          {closing && closing.open_bills > 0 && (
            <p className="rounded-md bg-gates-warning-bg px-3 py-2 text-sm text-gates-warning">
              {t("finance.periods.closeBillsNote", {
                count: closing.open_bills,
              })}
            </p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setClosing(null)}
              disabled={isSubmitting}
            >
              {t("common.cancel")}
            </Button>
            <Button
              disabled={isSubmitting}
              onClick={() => {
                const target = closing;
                if (!target) return;
                void apply(
                  () =>
                    financeService.closePeriod(residentialId, target.period),
                  t("finance.periods.closedDone"),
                ).then((ok) => ok && setClosing(null));
              }}
            >
              {isSubmitting ? (
                <Spinner size="sm" />
              ) : (
                t("finance.periods.close")
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <VoidMovementDialog
        open={reopening !== null}
        title={t("finance.periods.reopenTitle", {
          month: reopening ? monthName(reopening.period) : "",
        })}
        description={t("finance.periods.reopenDescription")}
        confirmLabel={t("finance.periods.reopen")}
        onOpenChange={(open) => !open && setReopening(null)}
        onConfirm={(reason) => {
          const target = reopening;
          if (!target) return Promise.resolve(false);
          return apply(
            () =>
              financeService.reopenPeriod(residentialId, target.period, reason),
            t("finance.periods.reopenedDone"),
          );
        }}
      />
    </div>
  );
}
