/** Pay an open bill: choose the account, the date and how it was paid. */

import { useEffect, useMemo, useState } from "react";
import { FormSheet } from "@/components/finance/FormSheet";
import { Spinner } from "@/components/LoadingStates";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useI18n } from "@/i18n/useI18n";
import { toIso } from "@/lib/date-iso";
import { formatMoney } from "@/lib/money";
import type {
  FinAccount,
  FinBill,
  FinPaymentMethod,
} from "@/types/finance.types";

const METHODS: FinPaymentMethod[] = [
  "cash",
  "transfer",
  "check",
  "card",
  "other",
];

export interface PayBillValues {
  accountId: string;
  paidOn: string;
  paymentMethod: FinPaymentMethod;
  reference: string;
}

interface PayBillDialogProps {
  open: boolean;
  bill: FinBill | null;
  payeeName: string;
  /** Active accounts in the bill's currency. */
  accounts: FinAccount[];
  isSubmitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: PayBillValues) => Promise<boolean>;
}

export function PayBillDialog({
  open,
  bill,
  payeeName,
  accounts,
  isSubmitting,
  onOpenChange,
  onSubmit,
}: PayBillDialogProps) {
  const { t } = useI18n();
  const [accountId, setAccountId] = useState("");
  const [paidOn, setPaidOn] = useState("");
  const [method, setMethod] = useState<FinPaymentMethod>("transfer");
  const [reference, setReference] = useState("");

  useEffect(() => {
    if (!open || !bill) return;
    setAccountId(accounts.length === 1 ? accounts[0].id : "");
    setPaidOn(toIso(new Date()));
    setMethod("transfer");
    setReference(bill.reference ?? "");
  }, [open, bill, accounts]);

  // Warn before the server refuses the payment for lack of funds.
  const balance = accounts.find((a) => a.id === accountId)?.balance;
  const short = bill !== null && balance !== undefined && balance < bill.amount;
  const canSubmit = bill !== null && accountId !== "" && paidOn !== "";
  const sorted = useMemo(
    () => [...accounts].sort((a, b) => a.name.localeCompare(b.name)),
    [accounts],
  );

  const submit = async () => {
    if (!canSubmit) return;
    const ok = await onSubmit({
      accountId,
      paidOn,
      paymentMethod: method,
      reference,
    });
    if (ok) onOpenChange(false);
  };

  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("finance.bills.payTitle")}
      description={
        bill
          ? t("finance.bills.payDescription", {
              payee: payeeName,
              amount: formatMoney(bill.amount, bill.currency),
            })
          : undefined
      }
      onSubmit={() => void submit()}
      size="sm"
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
          <Button type="submit" disabled={!canSubmit || short || isSubmitting}>
            {isSubmitting ? (
              <Spinner size="sm" />
            ) : bill ? (
              t("finance.bills.payConfirm", {
                amount: formatMoney(bill.amount, bill.currency),
              })
            ) : (
              t("finance.bills.pay")
            )}
          </Button>
        </>
      }
    >
      <Select
        value={accountId}
        onValueChange={setAccountId}
        disabled={isSubmitting}
      >
        <SelectTrigger label={t("finance.bills.payFrom")}>
          <SelectValue placeholder={t("finance.bills.payFromPlaceholder")} />
        </SelectTrigger>
        <SelectContent>
          {sorted.map((account) => (
            <SelectItem key={account.id} value={account.id}>
              {account.name}
              {` · ${formatMoney(account.balance, account.currency)}`}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {short && (
        <p className="-mt-3 text-xs text-destructive" role="alert">
          {t("finance.error.insufficientFunds")}
        </p>
      )}
      <DatePicker
        mode="single"
        label={t("finance.bills.paidOn")}
        value={paidOn}
        onChange={setPaidOn}
        disabled={isSubmitting}
      />
      <Select
        value={method}
        onValueChange={(v) => setMethod(v as FinPaymentMethod)}
        disabled={isSubmitting}
      >
        <SelectTrigger label={t("finance.expense.method")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {METHODS.map((option) => (
            <SelectItem key={option} value={option}>
              {t(`finance.paymentMethod.${option}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        label={t("finance.bills.paymentReference")}
        value={reference}
        onChange={(e) => setReference(e.target.value)}
        disabled={isSubmitting}
      />
    </FormSheet>
  );
}
