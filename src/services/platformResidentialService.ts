/**
 * Platform admins create residentials (name, plan, code) together with their owner account.
 * Goes through the create-residential Edge Function, which needs the service role.
 */

import { requireSupabase } from "@/lib/supabaseClient";
import { unwrap, wrapResult, type ApiResult } from "./apiResult";

/** 4-10 characters, digits and uppercase letters only. */
export const RESIDENTIAL_CODE_RE = /^[0-9A-Z]{4,10}$/;

export interface CreateResidentialParams {
  name: string;
  address: string;
  lat: number;
  lng: number;
  code: string;
  /** Contracted number of units (e.g. 100, 200, 300); creating more is blocked. */
  unitLimit: number;
  /** Agreed price per unit/mo; omit to use the list price. */
  pricePerUnitOverride?: number;
  priceNote?: string;
  /** ISO country code (e.g. "SV"); decides which payment accounts the residential sees. */
  countryCode?: string;
  /** IANA timezone (e.g. "America/El_Salvador"); what "today" means for every user of the residential. */
  timezone?: string;
  /** Last day of the free trial (yyyy-mm-dd); omit for one month from today. */
  trialEndsAt?: string;
  ownerEmail: string;
  ownerFirstName?: string;
  ownerLastName?: string;
}

async function invokeFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await requireSupabase().functions.invoke<T>(name, { body });
  if (error) {
    let message = error.message;
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      try {
        message = String(((await ctx.json()) as { error?: string }).error ?? message);
      } catch {
        /* keep default */
      }
    }
    throw new Error(message);
  }
  if (!data) throw new Error(`No response from ${name}`);
  return data;
}

async function createResidential(params: CreateResidentialParams): Promise<ApiResult<{ residentialId: string; code: string }>> {
  return wrapResult("Failed to create residential", () =>
    invokeFunction<{ residentialId: string; code: string }>("create-residential", { ...params }),
  );
}

/** Changes the owner's sign-in email (auth + profile). Rejects with "email_taken" if another account has it. */
async function updateOwnerEmail(residentialId: string, email: string): Promise<ApiResult<{ email: string }>> {
  return wrapResult("Failed to update owner email", () =>
    invokeFunction<{ email: string }>("update-residential-owner-email", { residentialId, email }),
  );
}

export type PriceHistoryEntry = {
  id: string;
  /** null = list price */
  price_per_unit_override: number | null;
  price_note: string | null;
  created_at: string;
  profiles: { email: string | null } | null;
};

async function listPriceHistory(residentialId: string): Promise<ApiResult<PriceHistoryEntry[]>> {
  return wrapResult("Failed to load price history", async () => {
    const rows = await unwrap<PriceHistoryEntry[]>(
      requireSupabase()
        .from("residential_price_history")
        .select("id, price_per_unit_override, price_note, created_at, profiles!residential_price_history_changed_by_fkey(email)")
        .eq("residential_id", residentialId)
        .order("created_at", { ascending: false }),
    );
    return rows ?? [];
  });
}

export type DeactivationReason = "discontinued" | "non_payment";

/** Turns a residential off with a reason; see migration 20261216000200 for what each reason restricts. */
async function deactivate(residentialId: string, reason: DeactivationReason): Promise<ApiResult<void>> {
  return wrapResult("Failed to deactivate residential", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (requireSupabase() as any).rpc("deactivate_residential", {
      _residential_id: residentialId,
      _reason: reason,
    });
    if (error) throw error;
  });
}

/** Reactivates a residential that stopped, restarting its monthly billing at `firstCharge` (yyyy-mm-dd). */
async function reactivateWithBilling(residentialId: string, firstCharge: string): Promise<ApiResult<void>> {
  return wrapResult("Failed to reactivate residential", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (requireSupabase() as any).rpc("reactivate_residential_with_billing", {
      _residential_id: residentialId,
      _first_charge: firstCharge,
    });
    if (error) throw error;
  });
}

export interface DeleteResidentialResult {
  name: string;
  /** Members that also belong to another residential: their accounts were kept. */
  keptUsers: number;
  /** Accounts that only belonged to this residential: removed. */
  accountsRemoved: number;
  filesRemoved: number;
  warnings: string[];
}

/**
 * Permanently deletes a residential and all of its data. `confirmName` must match the residential's name.
 * Users who also belong to another residential (and platform admins) are never affected.
 */
async function deleteResidential(residentialId: string, confirmName: string): Promise<ApiResult<DeleteResidentialResult>> {
  return wrapResult("Failed to delete residential", () =>
    invokeFunction<DeleteResidentialResult>("delete-residential", { residentialId, confirmName }),
  );
}

export const platformResidentialService = {
  create: createResidential,
  delete: deleteResidential,
  updateOwnerEmail,
  listPriceHistory,
  deactivate,
  reactivateWithBilling,
};
