/**
 * Data for the platform billing page: every invoice residentials owe the
 * platform, residentials still in their free trial, and the manual actions a
 * platform admin performs (record / undo a payment, reactivate a suspended residential).
 */

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { platformBillingService } from "@/services";
import { useI18n } from "@/i18n/useI18n";
import type { PaymentMethod } from "@/types/billing.types";
import type { ResidentialInvoice, TrialResidential } from "@/types/platformBilling.types";

export function usePlatformBillingData() {
  const { t, locale } = useI18n();
  const [invoices, setInvoices] = useState<ResidentialInvoice[]>([]);
  const [trials, setTrials] = useState<TrialResidential[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const load = useCallback(async () => {
    setIsLoading(true);
    // Issue due invoices / apply suspensions first, so the lists are current even if the nightly job is late.
    await platformBillingService.refresh();
    const [invoicesResult, trialsResult] = await Promise.all([
      platformBillingService.listInvoices(),
      platformBillingService.listTrials(),
    ]);
    setIsLoading(false);
    if (invoicesResult.success) setInvoices(invoicesResult.data);
    else toast.error(invoicesResult.error.message);
    if (trialsResult.success) setTrials(trialsResult.data);
    else toast.error(trialsResult.error.message);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const markPaid = useCallback(
    async (
      invoiceId: string,
      fields: { paidOn: string; method: PaymentMethod; reference?: string; notes?: string },
    ): Promise<boolean> => {
      setIsSubmitting(true);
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

  return { invoices, trials, isLoading, isSubmitting, reload: load, markPaid, reopen, reactivate };
}
