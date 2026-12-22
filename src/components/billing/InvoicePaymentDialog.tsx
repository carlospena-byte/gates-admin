/**
 * Records the payment of one platform invoice (what a residential owes the
 * platform). Payments are manual: the admin enters when and how it was received.
 */

import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog-sheet";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/LoadingStates";
import { formatCurrency } from "@/lib/utils";
import type { PaymentMethod } from "@/types/billing.types";
import type { ResidentialInvoice } from "@/types/platformBilling.types";

const METHODS: PaymentMethod[] = ["transfer", "cash", "check", "other"];

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

interface InvoicePaymentDialogProps {
  invoice: ResidentialInvoice | null;
  isSubmitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (fields: { paidOn: string; method: PaymentMethod; reference: string; notes: string; amount: number }) => Promise<boolean>;
}

export function InvoicePaymentDialog({ invoice, isSubmitting, onOpenChange, onSubmit }: InvoicePaymentDialogProps) {
  const { t } = useI18n();
  const [paidOn, setPaidOn] = useState(today);
  const [method, setMethod] = useState<PaymentMethod>("transfer");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [amount, setAmount] = useState("");

  const invoiceId = invoice?.id;
  useEffect(() => {
    if (!invoiceId) return;
    setPaidOn(today());
    setMethod("transfer");
    setReference("");
    setNotes("");
    setAmount(invoice ? String(invoice.amount) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoiceId]);

  const amountNumber = Number(amount);
  const amountInvalid = amount.trim() === "" || !Number.isFinite(amountNumber) || amountNumber < 0;

  const handleSubmit = async () => {
    const ok = await onSubmit({ paidOn, method, reference: reference.trim(), notes: notes.trim(), amount: amountNumber });
    if (ok) onOpenChange(false);
  };

  return (
    <Dialog open={invoice !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        {invoice && (
          <>
            <DialogHeader>
              <DialogTitle>{t("platformBilling.dialog.title", { name: invoice.residential_name })}</DialogTitle>
              <DialogDescription>
                {invoice.period_start} → {invoice.period_end}
              </DialogDescription>
            </DialogHeader>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-md border p-3 text-sm">
              <dt className="text-muted-foreground">{t("platformBilling.dialog.units")}</dt>
              <dd className="text-right">
                {invoice.units_count} × {formatCurrency(invoice.price_per_unit)}
              </dd>
              <dt className="font-medium">{t("platformBilling.dialog.amount")}</dt>
              <dd className="text-right font-medium">{formatCurrency(invoice.amount)}</dd>
            </dl>

            <div className="space-y-1">
              <Input
                label={t("platformBilling.dialog.amountToCharge")}
                type="number"
                min={0}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={isSubmitting}
              />
              <p className="text-xs text-muted-foreground">{t("platformBilling.dialog.amountHint")}</p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <DatePicker
                mode="single"
                label={t("platformBilling.dialog.date")}
                value={paidOn}
                onChange={setPaidOn}
                disabled={isSubmitting}
              />
              <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)} disabled={isSubmitting}>
                <SelectTrigger label={t("platformBilling.dialog.method")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {METHODS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {t(`billing.method.${m}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                label={t("platformBilling.dialog.reference")}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                disabled={isSubmitting}
              />
              <Input
                label={t("platformBilling.dialog.notes")}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                disabled={isSubmitting}
              />
            </div>

            {invoice.residential_auto_suspended_at && (
              <p className="text-xs text-muted-foreground">{t("platformBilling.dialog.reactivateHint")}</p>
            )}

            <Button onClick={handleSubmit} disabled={isSubmitting || paidOn === "" || amountInvalid} className="w-full">
              {isSubmitting ? <Spinner size="sm" /> : t("platformBilling.dialog.submit")}
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
