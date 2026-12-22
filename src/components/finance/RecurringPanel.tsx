/** Monthly templates that generate pending bills, with one click to create a month's. */

import { IconPlus, IconRepeat } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ConfirmDeleteDialog } from "@/components/finance/ConfirmDeleteDialog";
import { RecurringDialog } from "@/components/finance/RecurringDialog";
import { RowActions } from "@/components/finance/RowActions";
import { Spinner } from "@/components/LoadingStates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useCategoryLabel } from "@/hooks/useCategoryLabel";
import { useI18n } from "@/i18n/useI18n";
import { monthStart, recurringAppliesTo } from "@/lib/billDue";
import { fromIso } from "@/lib/date-iso";
import { financeErrorMessage } from "@/lib/financeErrors";
import { formatMoney } from "@/lib/money";
import { financeService } from "@/services";
import type {
  FinBill,
  FinCategory,
  FinPayee,
  FinRecurring,
  RecurringInput,
} from "@/types/finance.types";

interface RecurringPanelProps {
  residentialId: string;
  currency: string;
  /** The residential's "today" (ISO). */
  today: string;
  templates: FinRecurring[];
  bills: FinBill[];
  payees: FinPayee[];
  categories: FinCategory[];
  canManage: boolean;
  /** Reload templates and bills. */
  onChanged: () => void;
  /** After generating, to show the new bills. */
  onGenerated: () => void;
}

export function RecurringPanel({
  residentialId,
  currency,
  today,
  templates,
  bills,
  payees,
  categories,
  canManage,
  onChanged,
  onGenerated,
}: RecurringPanelProps) {
  const { t, locale } = useI18n();
  const categoryLabel = useCategoryLabel();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dialog, setDialog] = useState<{
    open: boolean;
    recurring: FinRecurring | null;
  }>({ open: false, recurring: null });
  const [deleting, setDeleting] = useState<FinRecurring | null>(null);

  const thisMonth = monthStart(today);
  const nextMonth = monthStart(today, 1);
  const monthName = (iso: string) => {
    const date = fromIso(iso);
    const text = date
      ? date.toLocaleDateString(locale, { month: "long", year: "numeric" })
      : iso;
    return text.charAt(0).toUpperCase() + text.slice(1);
  };

  /** Templates that run in `month` and have no bill for it yet. */
  const missing = useMemo(() => {
    const count = (month: string) =>
      templates.filter(
        (tpl) =>
          recurringAppliesTo(tpl, month) &&
          !bills.some((b) => b.recurring_id === tpl.id && b.period === month),
      ).length;
    return { this: count(thisMonth), next: count(nextMonth) };
  }, [templates, bills, thisMonth, nextMonth]);

  const payeeName = (id: string) =>
    payees.find((p) => p.id === id)?.name ?? "—";
  const categoryName = (id: string) => {
    const category = categories.find((c) => c.id === id);
    return category ? categoryLabel(category) : "—";
  };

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
      return null;
    }
    return { data: result.data };
  };

  const generate = async (month: string) => {
    const done = await run(() =>
      financeService.generateRecurring(residentialId, month),
    );
    if (!done) return;
    const { created, skipped } = done.data;
    toast.success(
      created > 0
        ? t("finance.recurring.generated", {
            count: created,
            month: monthName(month),
          })
        : t("finance.recurring.nothingToGenerate"),
    );
    if (skipped > 0)
      toast.error(t("finance.recurring.skipped", { count: skipped }));
    onChanged();
    if (created > 0) onGenerated();
  };

  const save = async (values: RecurringInput): Promise<boolean> => {
    const editing = dialog.recurring;
    const done = await run(() =>
      editing
        ? financeService.updateRecurring(editing.id, values)
        : financeService.createRecurring(residentialId, values),
    );
    if (!done) return false;
    toast.success(
      editing ? t("finance.recurring.updated") : t("finance.recurring.created"),
    );
    onChanged();
    return true;
  };

  const toggle = async (template: FinRecurring, active: boolean) => {
    if (await run(() => financeService.setRecurringActive(template.id, active)))
      onChanged();
  };

  const remove = async (): Promise<boolean> => {
    if (!deleting) return false;
    const done = await run(() => financeService.deleteRecurring(deleting.id));
    if (!done) return false;
    toast.success(t("finance.recurring.deleted"));
    onChanged();
    return true;
  };

  const editablePayees = payees.filter(
    (p) => p.is_active || p.id === dialog.recurring?.payee_id,
  );
  const editableCategories = categories.filter(
    (c) => c.is_active || c.id === dialog.recurring?.category_id,
  );

  const newButton = canManage && (
    <Button
      size="sm"
      className="rounded-full"
      onClick={() => setDialog({ open: true, recurring: null })}
    >
      <IconPlus className="mr-1.5 h-4 w-4" /> {t("finance.recurring.new")}
    </Button>
  );

  if (templates.length === 0) {
    return (
      <EmptyState
        title={t("finance.recurring.empty.title")}
        description={t("finance.recurring.empty.description")}
        action={newButton || undefined}
      />
    );
  }

  return (
    <div className="space-y-5">
      {canManage && (missing.this > 0 || missing.next > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
          <div className="flex items-center gap-3">
            <IconRepeat className="size-5 shrink-0 text-primary" aria-hidden />
            <p className="text-sm">
              {missing.this > 0
                ? t("finance.recurring.pendingThis", {
                    count: missing.this,
                    month: monthName(thisMonth),
                  })
                : t("finance.recurring.pendingNext", {
                    count: missing.next,
                    month: monthName(nextMonth),
                  })}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {missing.this > 0 && (
              <Button
                size="sm"
                className="rounded-full"
                onClick={() => void generate(thisMonth)}
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <Spinner size="sm" />
                ) : (
                  t("finance.recurring.generate", {
                    month: monthName(thisMonth),
                  })
                )}
              </Button>
            )}
            {missing.next > 0 && (
              <Button
                size="sm"
                variant={missing.this > 0 ? "outline" : "default"}
                className="rounded-full"
                onClick={() => void generate(nextMonth)}
                disabled={isSubmitting}
              >
                {t("finance.recurring.generate", {
                  month: monthName(nextMonth),
                })}
              </Button>
            )}
          </div>
        </div>
      )}

      <div className="flex justify-end">{newButton}</div>

      <ul className="divide-y rounded-xl border">
        {templates.map((tpl) => (
          <li
            key={tpl.id}
            className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
          >
            <div className="min-w-0 flex-1 basis-56">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate font-medium">
                  {payeeName(tpl.payee_id)}
                </span>
                {!tpl.is_active && (
                  <Badge variant="secondary">{t("common.inactive")}</Badge>
                )}
              </div>
              <p className="mt-0.5 truncate text-sm text-muted-foreground">
                {[tpl.description, categoryName(tpl.category_id)]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {t("finance.recurring.schedule", { day: tpl.day_of_month })}
                {tpl.end_on
                  ? ` · ${t("finance.recurring.until", { date: fromIso(tpl.end_on)?.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" }) ?? tpl.end_on })}`
                  : ""}
              </p>
            </div>
            <span className="text-base font-semibold tabular-nums">
              {formatMoney(tpl.amount, currency)}
            </span>
            {canManage && (
              <RowActions
                name={payeeName(tpl.payee_id)}
                active={tpl.is_active}
                onToggle={(active) => void toggle(tpl, active)}
                onEdit={() => setDialog({ open: true, recurring: tpl })}
                onDelete={() => setDeleting(tpl)}
                disabled={isSubmitting}
              />
            )}
          </li>
        ))}
      </ul>

      <RecurringDialog
        open={dialog.open}
        recurring={dialog.recurring}
        payees={editablePayees}
        categories={editableCategories}
        currency={currency}
        isSubmitting={isSubmitting}
        onOpenChange={(open) => setDialog((prev) => ({ ...prev, open }))}
        onSubmit={save}
      />
      <ConfirmDeleteDialog
        open={deleting !== null}
        title={t("finance.recurring.deleteTitle")}
        description={t("finance.recurring.deleteDescription", {
          name: deleting ? payeeName(deleting.payee_id) : "",
        })}
        onOpenChange={(open) => !open && setDeleting(null)}
        onConfirm={remove}
      />
    </div>
  );
}
