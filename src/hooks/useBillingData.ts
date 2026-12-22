/**
 * Data for the Cobranza page: KPIs and installments for the selected month,
 * the delinquent-units report, the history query, and the mutations an admin
 * performs by hand (record / delete a payment, cancel / reopen an installment).
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { DEFAULT_TIMEZONE, monthIn } from "@/lib/timezones";
import { toast } from "sonner";
import { billingService, chargeService, locationService, unitService, monthToPeriod } from "@/services";
import { useI18n } from "@/i18n/useI18n";
import { getLocationFullPath } from "@/lib/locationHierarchy";
import type {
  BillingSummary,
  DelinquentUnit,
  HistoryFilters,
  Installment,
  NewChargePayment,
  InstallmentImportResponse,
  InstallmentImportRow,
  PaymentImportResponse,
  PaymentImportRow,
} from "@/types/billing.types";
import type { Charge, Location, UnitWithWizardData } from "@/types/unit-wizard.types";

export interface UnitInfo {
  name: string;
  path: string;
}

export function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function useBillingData(residentialId: string) {
  const { t } = useI18n();
  const [month, setMonth] = useState(currentMonth);
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [periodRows, setPeriodRows] = useState<Installment[]>([]);
  const [delinquents, setDelinquents] = useState<DelinquentUnit[]>([]);
  const [history, setHistory] = useState<Installment[]>([]);
  const [historyFilters, setHistoryFilters] = useState<HistoryFilters>({});
  const [charges, setCharges] = useState<Charge[]>([]);
  const [units, setUnits] = useState<UnitWithWizardData[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [timezone, setTimezone] = useState<string>(DEFAULT_TIMEZONE);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const unitInfoById = useMemo(() => {
    const map = new Map<string, UnitInfo>();
    for (const unit of units) {
      const location = unit.location_id ? locations.find((l) => l.id === unit.location_id) : undefined;
      map.set(unit.id, { name: unit.name, path: getLocationFullPath(location, locations, " · ") });
    }
    return map;
  }, [units, locations]);

  const loadHistory = useCallback(
    async (filters: HistoryFilters) => {
      const result = await billingService.listHistory(residentialId, filters);
      if (result.success) {
        setHistory(result.data);
      } else {
        toast.error(result.error.message);
      }
    },
    [residentialId],
  );

  const reload = useCallback(async () => {
    setIsLoading(true);
    const period = monthToPeriod(month);
    const [summaryResult, rowsResult, delinquentResult] = await Promise.all([
      billingService.getSummary(residentialId, period),
      billingService.listByPeriod(residentialId, period),
      billingService.listDelinquentUnits(residentialId),
    ]);
    setIsLoading(false);

    if (summaryResult.success) setSummary(summaryResult.data);
    else toast.error(summaryResult.error.message);
    if (rowsResult.success) setPeriodRows(rowsResult.data);
    else toast.error(rowsResult.error.message);
    if (delinquentResult.success) setDelinquents(delinquentResult.data);
    else toast.error(delinquentResult.error.message);
  }, [residentialId, month]);

  // Static lookups, loaded once.
  useEffect(() => {
    void (async () => {
      const [chargesResult, unitsResult, locationsResult, timezoneResult] = await Promise.all([
        chargeService.list(residentialId),
        unitService.listWithRelations(residentialId),
        locationService.list(residentialId),
        chargeService.getTimezone(residentialId),
      ]);
      if (chargesResult.success) setCharges(chargesResult.data);
      if (unitsResult.success) setUnits(unitsResult.data);
      if (locationsResult.success) setLocations(locationsResult.data);
      if (timezoneResult.success) {
        setTimezone(timezoneResult.data);
        // Still on the browser's current month (untouched) -> use the residential's.
        setMonth((prev) => (prev === currentMonth() ? monthIn(timezoneResult.data) : prev));
      }
    })();
  }, [residentialId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    void loadHistory(historyFilters);
  }, [loadHistory, historyFilters]);

  /** Re-reads everything a change to an installment can affect. */
  const refreshAll = useCallback(async () => {
    await Promise.all([reload(), loadHistory(historyFilters)]);
  }, [reload, loadHistory, historyFilters]);

  const recordPayments = useCallback(
    async (payments: NewChargePayment[]): Promise<boolean> => {
      setIsSubmitting(true);
      const result = await billingService.addPayments(payments);
      setIsSubmitting(false);

      if (!result.success) {
        toast.error(result.error.message);
        return false;
      }

      toast.success(t("billing.toast.paymentsRecorded", { count: payments.length }));
      await refreshAll();
      return true;
    },
    [refreshAll, t],
  );

  /** Validates (dryRun) or records an imported batch; null when the call itself failed. */
  const importPayments = useCallback(
    async (rows: PaymentImportRow[], dryRun: boolean): Promise<PaymentImportResponse | null> => {
      setIsSubmitting(true);
      const result = await billingService.importPayments(residentialId, rows, dryRun);
      setIsSubmitting(false);

      if (!result.success) {
        toast.error(result.error.message);
        return null;
      }

      if (!dryRun) {
        toast.success(t("billing.toast.paymentsRecorded", { count: result.data.payment_ids.length }));
        await refreshAll();
      }
      return result.data;
    },
    [residentialId, refreshAll, t],
  );

  /** Validates (dryRun) or loads historical installments; null when the call itself failed. */
  const importInstallments = useCallback(
    async (
      rows: InstallmentImportRow[],
      dryRun: boolean,
      waiveLateFee: boolean,
    ): Promise<InstallmentImportResponse | null> => {
      setIsSubmitting(true);
      const result = await billingService.importInstallments(residentialId, rows, dryRun, waiveLateFee);
      setIsSubmitting(false);

      if (!result.success) {
        toast.error(result.error.message);
        return null;
      }

      if (!dryRun) {
        toast.success(t("billing.backfill.toast.imported", { count: result.data.installment_ids.length }));
        await refreshAll();
      }
      return result.data;
    },
    [residentialId, refreshAll, t],
  );

  /** Generates every missing month in [fromMonth, toMonth] (YYYY-MM); returns the batch id or null. */
  const generateRange = useCallback(
    async (fromMonth: string, toMonth: string, waiveLateFee: boolean): Promise<string | null> => {
      setIsSubmitting(true);
      const result = await chargeService.generateInstallmentsRange(
        residentialId,
        monthToPeriod(fromMonth),
        monthToPeriod(toMonth),
        waiveLateFee,
      );
      setIsSubmitting(false);

      if (!result.success) {
        toast.error(result.error.message);
        return null;
      }

      toast.success(
        t("billing.backfill.toast.generated", { count: result.data.count, months: result.data.months }),
      );
      await refreshAll();
      return result.data.batch_id;
    },
    [residentialId, refreshAll, t],
  );

  /** Undoes the last import / range generation. */
  const revertBatch = useCallback(
    async (batchId: string): Promise<boolean> => {
      setIsSubmitting(true);
      const result = await billingService.revertBatch(residentialId, batchId);
      setIsSubmitting(false);

      if (!result.success) {
        toast.error(result.error.message);
        return false;
      }

      toast.success(t("billing.backfill.toast.reverted", { count: result.data }));
      await refreshAll();
      return true;
    },
    [residentialId, refreshAll, t],
  );

  const deletePayment = useCallback(
    async (paymentId: string): Promise<boolean> => {
      setIsSubmitting(true);
      const result = await billingService.deletePayment(paymentId);
      setIsSubmitting(false);

      if (!result.success) {
        toast.error(result.error.message);
        return false;
      }

      await refreshAll();
      return true;
    },
    [refreshAll],
  );

  const setCancelled = useCallback(
    async (installmentId: string, cancelled: boolean): Promise<boolean> => {
      setIsSubmitting(true);
      const result = await billingService.setCancelled(installmentId, cancelled);
      setIsSubmitting(false);

      if (!result.success) {
        toast.error(result.error.message);
        return false;
      }

      await refreshAll();
      return true;
    },
    [refreshAll],
  );

  /** Creates any installments still missing for the selected month, for every active charge. */
  const generateMonth = useCallback(async () => {
    setIsSubmitting(true);
    const result = await chargeService.generateInstallments(residentialId, monthToPeriod(month));
    setIsSubmitting(false);

    if (!result.success) {
      toast.error(result.error.message);
      return;
    }

    toast.success(t("billing.toast.generated", { count: result.data }));
    await refreshAll();
  }, [residentialId, month, refreshAll, t]);

  return {
    month,
    setMonth,
    timezone,
    summary,
    periodRows,
    delinquents,
    history,
    historyFilters,
    setHistoryFilters,
    charges,
    units,
    unitInfoById,
    isLoading,
    isSubmitting,
    reload: refreshAll,
    recordPayments,
    importPayments,
    importInstallments,
    generateRange,
    revertBatch,
    deletePayment,
    setCancelled,
    generateMonth,
  };
}
