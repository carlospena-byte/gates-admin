/**
 * Categories and suppliers of one residential's finance module. They change
 * rarely and feed every form, so they're loaded once by the Finance page and
 * reloaded after an edit.
 */

import { useCallback, useEffect, useState } from "react";
import { financeService } from "@/services";
import type { FinCategory, FinPayee, ResidentialMember } from "@/types/finance.types";

export function useFinanceCatalogs(residentialId: string, enabled: boolean, canManage: boolean) {
  const [categories, setCategories] = useState<FinCategory[]>([]);
  const [payees, setPayees] = useState<FinPayee[]>([]);
  const [members, setMembers] = useState<ResidentialMember[]>([]);
  const [countryCode, setCountryCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!enabled) return;
    const [cats, pays, mems, country] = await Promise.all([
      financeService.listCategories(residentialId),
      financeService.listPayees(residentialId),
      canManage ? financeService.listMembers(residentialId) : Promise.resolve(null),
      financeService.getCountryCode(residentialId),
    ]);
    if (cats.success) setCategories(cats.data);
    else setError(cats.error.message);
    if (pays.success) setPayees(pays.data);
    else setError(pays.error.message);
    if (mems?.success) setMembers(mems.data);
    if (country.success) setCountryCode(country.data);
  }, [residentialId, enabled, canManage]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { categories, payees, members, countryCode, error, reload };
}
