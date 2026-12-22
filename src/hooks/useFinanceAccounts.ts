/**
 * Finance settings + accounts (with derived balances) for one residential.
 * Shared by the Finance page and by Billing, which needs the accounts a
 * payment can be deposited into. `isActive` is false until an admin
 * activates finance, in which case Billing simply hides the account picker.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { financeService } from "@/services";
import type { FinAccount, FinSettings } from "@/types/finance.types";

export function useFinanceAccounts(residentialId: string) {
  const [settings, setSettings] = useState<FinSettings | null>(null);
  const [accounts, setAccounts] = useState<FinAccount[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setIsLoading(true);
    const settingsResult = await financeService.getSettings(residentialId);
    if (!settingsResult.success) {
      setError(settingsResult.error.message);
      setIsLoading(false);
      return;
    }
    setSettings(settingsResult.data);

    if (settingsResult.data) {
      const accountsResult = await financeService.listAccounts(residentialId);
      if (accountsResult.success) {
        setAccounts(accountsResult.data);
        setError(null);
      } else {
        setError(accountsResult.error.message);
      }
    } else {
      setAccounts([]);
      setError(null);
    }
    setIsLoading(false);
  }, [residentialId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Active accounts in the residential's currency: where a billing payment can land. */
  const billingAccounts = useMemo(
    () => (settings ? accounts.filter((a) => a.is_active && a.currency === settings.currency) : []),
    [accounts, settings],
  );

  return { settings, accounts, billingAccounts, isActive: settings !== null, isLoading, error, reload };
}
