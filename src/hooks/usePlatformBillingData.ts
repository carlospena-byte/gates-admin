/**
 * Data for the platform billing page: every invoice residentials owe the
 * platform, each residential's next charge (free trial or waiting for its next invoice), and the manual actions a
 * platform admin performs (record / undo a payment, reactivate a suspended residential).
 */

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { platformBillingService } from "@/services";
import { useI18n } from "@/i18n/useI18n";
import type { PaymentMethod } from "@/types/billing.types";
import type { ResidentialInvoice, UpcomingCharge } from "@/types/platformBilling.types";

export function usePlatformBillingData() {
  const { t, locale } = useI18n();
  const [invoices, setInvoices] = useState<ResidentialInvoice[]>([]);
  const [upcoming, setUpcoming] = useState<UpcomingCharge[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const load = useCallback(async () => {
    setIsLoading(true);
    // Issue due invoices / apply suspensions first, so the lists are current even if the nightly job is late.
    await platformBillingService.refresh();
    const [invoicesResult, upcomingResult] = await Promise.all([
      platformBillingService.listInvoices(),
      platformBillingService.listUpcoming(),
    ]);
    setIsLoading(false);
    if (invoicesResult.success) setInvoices(invoicesResult.data);
    else toast.error(invoicesResult.error.message);
    if (upcomingResult.success) setUpcoming(upcomingResult.data);
    else toast.error(upcomingResult.error.message);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const markPaid = useCallback(
    async (
      invoiceId: string,
      fields: { paidOn: string; method: PaymentMethod; reference?: string; notes?: string; amount?: number },
    ): Promise<boolean> => {
      setIsSubmitting(true);
      if (fields.amount !== undefined) {
        const adjusted = await platformBillingService.updateInvoiceAmount(invoiceId, fields.amount);
        if (!adjusted.success) {
          setIsSubmitting(false);
          toast.error(adjusted.error.message);
          return false;
        }
      }
      const result = await platformBillingService.markPaid(invoiceId, fields);
      setIsSubmitting(false);
      if (!result.success) {
        toast.error(result.error.message);
        return false;
      }
      toast.success(t("platformBilling.toast.paid"));
      await load();
      return true;
    },
    [load, t],
  );

  const reopen = useCallback(
    async (invoiceId: string): Promise<boolean> => {
      setIsSubmitting(true);
      const result = await platformBillingService.reopen(invoiceId);
      setIsSubmitting(false);
      if (!result.success) {
        toast.error(result.error.message);
        return false;
      }
      toast.success(t("platformBilling.toast.reopened"));
      await load();
      return true;
    },
    [load, t],
  );

  const reactivate = useCallback(
    async (residentialId: string, name: string): Promise<boolean> => {
      setIsSubmitting(true);
      const result = await platformBillingService.reactivate(residentialId);
      setIsSubmitting(false);
      if (!result.success) {
        toast.error(result.error.message);
        return false;
      }
      const until = new Date(`${result.data}T00:00:00`).toLocaleDateString(locale);
      toast.success(t("platformBilling.toast.reactivated", { name, date: until }));
      await load();
      return true;
    },
    [load, locale, t],
  );

  /** Issues the next invoice early; returns its id so the caller can open the payment dialog. */
  const generateInvoice = useCallback(
    async (residentialId: string): Promise<string | null> => {
      setIsSubmitting(true);
      const result = await platformBillingService.generateInvoiceNow(residentialId);
      setIsSubmitting(false);
      if (!result.success) {
        toast.error(result.error.message);
        return null;
      }
      toast.success(t("platformBilling.toast.invoiceIssued"));
      await load();
      return result.data;
    },
    [load, t],
  );

  return { invoices, upcoming, generateInvoice, isLoading, isSubmitting, reload: load, markPaid, reopen, reactivate };
}
