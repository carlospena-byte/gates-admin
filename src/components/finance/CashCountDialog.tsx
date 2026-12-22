/**
 * Cash count (arqueo) of a petty-cash or cash account: type what's physically
 * there, see the difference against the system balance live, and optionally
 * post an adjustment so the system matches the cash.
 */

import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/LoadingStates";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { FormSheet } from "@/components/finance/FormSheet";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n/useI18n";
import { toIso } from "@/lib/date-iso";
import {
  currencySymbol,
  formatMoney,
  parseAmount,
  roundCents,
} from "@/lib/money";
import { cn } from "@/lib/utils";
import type { FinAccount, NewCashCount } from "@/types/finance.types";

interface CashCountDialogProps {
  open: boolean;
  account: FinAccount | null;
  isSubmitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (count: NewCashCount) => Promise<boolean>;
}

export function CashCountDialog({
  open,
  account,
  isSubmitting,
  onOpenChange,
  onSubmit,
}: CashCountDialogProps) {
  const { t } = useI18n();
  const amountRef = useRef<HTMLInputElement>(null);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => toIso(new Date()));
  const [notes, setNotes] = useState("");
  const [adjust, setAdjust] = useState(true);

  useEffect(() => {
    if (!open) return;
    setAmount("");
    setDate(toIso(new Date()));
    setNotes("");
    setAdjust(true);
  }, [open, account?.id]);

  if (!account) return null;

  const counted = parseAmount(amount);
  const expected = account.balance;
  const difference = counted === null ? null : roundCents(counted - expected);
  const canSubmit = counted !== null && counted >= 0 && date !== "";
  const currency = account.currency;

  const status =
    difference === null
      ? null
      : difference === 0
        ? {
            label: t("finance.cashCount.balanced"),
            tone: "text-gates-text-brand",
          }
        : difference > 0
          ? {
              label: t("finance.cashCount.over", {
                amount: formatMoney(difference, currency),
              }),
              tone: "text-amber-700",
            }
          : {
              label: t("finance.cashCount.short", {
                amount: formatMoney(Math.abs(difference), currency),
              }),
              tone: "text-destructive",
            };

  const submit = async () => {
    if (!canSubmit || counted === null) return;
    const ok = await onSubmit({
      accountId: account.id,
      countedAmount: counted,
      countedOn: date,
      notes,
      adjust: adjust && difference !== 0,
    });
    if (ok) onOpenChange(false);
  };

  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={t("finance.cashCount.title", { name: account.name })}
      description={t("finance.cashCount.description")}
      onSubmit={() => void submit()}
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        amountRef.current?.focus();
      }}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={!canSubmit || isSubmitting}>
            {isSubmitting ? (
              <Spinner size="sm" />
            ) : (
              t("finance.cashCount.submit")
            )}
          </Button>
        </>
      }
    >
      <div className="flex items-baseline justify-between rounded-lg border bg-gates-surface px-4 py-3">
        <span className="text-sm text-muted-foreground">
          {t("finance.cashCount.expected")}
        </span>
        <span className="text-lg font-semibold tabular-nums">
          {formatMoney(expected, currency)}
        </span>
      </div>

      <div className="rounded-lg border border-input bg-gates-surface px-4 py-3 ring-offset-background focus-within:border-ring focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
        <label
          htmlFor="count-amount"
          className="text-xs font-medium leading-4 text-muted-foreground"
        >
          {t("finance.cashCount.counted")}
        </label>
        <div className="flex items-center gap-2">
          <span aria-hidden className="text-2xl text-muted-foreground">
            {currencySymbol(currency)}
          </span>
          <input
            id="count-amount"
            ref={amountRef}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            disabled={isSubmitting}
            className="w-full min-w-0 border-0 bg-transparent p-0 text-3xl font-semibold tracking-tight text-foreground outline-none placeholder:text-muted-foreground/50 disabled:cursor-not-allowed"
          />
        </div>
      </div>

      {status && (
        <p role="status" className={cn("text-sm font-semibold", status.tone)}>
          {status.label}
        </p>
      )}

      <DatePicker
        mode="single"
        label={t("finance.cashCount.date")}
        value={date}
        onChange={setDate}
        disabled={isSubmitting}
      />
      <Textarea
        label={t("common.notes")}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        disabled={isSubmitting}
        className="min-h-[88px]"
        maxLength={300}
      />

      {difference !== null && difference !== 0 && (
        <label className="flex items-start justify-between gap-3 rounded-md border p-3 text-sm">
          <span>
            <span className="block font-medium">
              {t("finance.cashCount.adjust")}
            </span>
            <span className="block text-xs text-muted-foreground">
              {t("finance.cashCount.adjustHelp")}
            </span>
          </span>
          <Switch
            checked={adjust}
            onCheckedChange={setAdjust}
            disabled={isSubmitting}
            aria-label={t("finance.cashCount.adjust")}
          />
        </label>
      )}
    </FormSheet>
  );
}
