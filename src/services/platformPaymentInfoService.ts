/**
 * Payment accounts and support contact per country, shown to residentials that must pay Vecinoo.
 * Platform admins only (RLS); the tables aren't in the generated types, so the cast is scoped here.
 */

import { requireSupabase } from "@/lib/supabaseClient";
import { unwrap, wrapResult, type ApiResult } from "./apiResult";
import type { PaymentAccount, PaymentAccountInput, PlatformContact } from "@/types/platformPaymentInfo.types";

const db = () => requireSupabase() as any; // eslint-disable-line @typescript-eslint/no-explicit-any

function listAccounts(): Promise<ApiResult<PaymentAccount[]>> {
  return wrapResult("Failed to load payment accounts", async () => {
    const rows = await unwrap<PaymentAccount[]>(
      db().from("platform_payment_accounts").select("*").order("sort_order").order("created_at"),
    );
    return rows ?? [];
  });
}

function saveAccount(input: PaymentAccountInput): Promise<ApiResult<void>> {
  return wrapResult("Failed to save payment account", async () => {
    const { id, ...fields } = input;
    const query = id
      ? db().from("platform_payment_accounts").update(fields).eq("id", id)
      : db().from("platform_payment_accounts").insert(fields);
    const { error } = await query;
    if (error) throw error;
  });
}

function setAccountActive(id: string, isActive: boolean): Promise<ApiResult<void>> {
  return wrapResult("Failed to update payment account", async () => {
    const { error } = await db().from("platform_payment_accounts").update({ is_active: isActive }).eq("id", id);
    if (error) throw error;
  });
}

function deleteAccount(id: string): Promise<ApiResult<void>> {
  return wrapResult("Failed to delete payment account", async () => {
    const { error } = await db().from("platform_payment_accounts").delete().eq("id", id);
    if (error) throw error;
  });
}

function listContacts(): Promise<ApiResult<PlatformContact[]>> {
  return wrapResult("Failed to load contacts", async () => {
    const rows = await unwrap<PlatformContact[]>(db().from("platform_contacts").select("*"));
    return rows ?? [];
  });
}

function saveContact(contact: PlatformContact): Promise<ApiResult<void>> {
  return wrapResult("Failed to save contact", async () => {
    const { error } = await db().from("platform_contacts").upsert(contact, { onConflict: "country_code" });
    if (error) throw error;
  });
}

export const platformPaymentInfoService = {
  listAccounts,
  saveAccount,
  setAccountActive,
  deleteAccount,
  listContacts,
  saveContact,
};
