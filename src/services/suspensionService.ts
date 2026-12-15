/**
 * Data for the lock screen of a deactivated residential (see migration 20261216000200).
 * get_suspension_info returns the contact of the residential's country and, only for its owner/admins when
 * the reason is non-payment, the payment accounts and pending invoices.
 */

import { requireSupabase } from "@/lib/supabaseClient";
import { wrapResult, type ApiResult } from "./apiResult";

export type SuspensionReason = "discontinued" | "non_payment";

export interface SuspensionInfo {
  residential_id: string;
  residential_name: string;
  is_active: boolean;
  reason: SuspensionReason | null;
  country_code: string;
  is_admin: boolean;
  contact: {
    whatsapp: string | null;
    email: string | null;
    phone: string | null;
    hours: string | null;
    message: string | null;
  } | null;
  accounts: {
    id: string;
    label: string;
    kind: string;
    bank_name: string | null;
    account_holder: string | null;
    account_number: string | null;
    account_type: string | null;
    instructions: string | null;
  }[];
  invoices: { id: string; period_start: string; period_end: string; due_date: string; amount: number }[];
}

function getSuspensionInfo(residentialId: string): Promise<ApiResult<SuspensionInfo | null>> {
  return wrapResult("Failed to load suspension info", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (requireSupabase() as any).rpc("get_suspension_info", { _residential_id: residentialId });
    if (error) throw error;
    return (data as SuspensionInfo | null) ?? null;
  });
}

export const suspensionService = { getSuspensionInfo };
