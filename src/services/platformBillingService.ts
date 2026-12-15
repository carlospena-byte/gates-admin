/**
 * Platform Billing Service
 * Invoices each residential owes the platform. Invoices are generated and
 * residentials auto-suspended by a nightly job (run_residential_billing);
 * payments are recorded by hand through RPCs that also lift the suspension
 * when nothing blocks the residential any more.
 */

import { requireSupabase } from "@/lib/supabaseClient";
import { unwrap, wrapResult, type ApiResult } from "./apiResult";
import type { PaymentMethod } from "@/types/billing.types";
import type { ResidentialInvoice, TrialResidential } from "@/types/platformBilling.types";

// The view and new columns aren't in the generated types; the cast is scoped to this module.
const db = () => requireSupabase() as any; // eslint-disable-line @typescript-eslint/no-explicit-any

const LIMIT = 2000;

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** Runs invoice generation + auto-suspension now (the nightly job does the same). */
function refresh(): Promise<ApiResult<void>> {
  return wrapResult("Failed to refresh billing", async () => {
    const { error } = await db().rpc("refresh_residential_billing");
    if (error) throw error;
  });
}

function listInvoices(): Promise<ApiResult<ResidentialInvoice[]>> {
  return wrapResult("Failed to load invoices", async () => {
    const rows = await unwrap<ResidentialInvoice[]>(
      db().from("v_residential_invoices").select("*").order("due_date", { ascending: false }).limit(LIMIT),
    );
    return (rows ?? []).map((row) => ({ ...row, amount: Number(row.amount), price_per_unit: Number(row.price_per_unit) }));
  });
}

/** Residentials still inside their free trial. */
function listTrials(): Promise<ApiResult<TrialResidential[]>> {
  return wrapResult("Failed to load trials", async () => {
    const rows = await unwrap<TrialResidential[]>(
      db()
        .from("residentials")
        .select("id, name, trial_ends_at")
        .gt("trial_ends_at", todayIso())
        .order("trial_ends_at", { ascending: true }),
    );
    return rows ?? [];
  });
}

function markPaid(
  invoiceId: string,
  fields: { paidOn: string; method: PaymentMethod; reference?: string; notes?: string },
): Promise<ApiResult<void>> {
  return wrapResult("Failed to record payment", async () => {
    const { error } = await db().rpc("mark_residential_invoice_paid", {
      _invoice_id: invoiceId,
      _paid_on: fields.paidOn,
      _method: fields.method,
      _reference: fields.reference ?? null,
      _notes: fields.notes ?? null,
    });
    if (error) throw error;
  });
}

function reopen(invoiceId: string): Promise<ApiResult<void>> {
  return wrapResult("Failed to reopen invoice", async () => {
    const { error } = await db().rpc("reopen_residential_invoice", { _invoice_id: invoiceId });
    if (error) throw error;
  });
}

function voidInvoice(invoiceId: string, notes?: string): Promise<ApiResult<void>> {
  return wrapResult("Failed to void invoice", async () => {
    const { error } = await db().rpc("void_residential_invoice", { _invoice_id: invoiceId, _notes: notes ?? null });
    if (error) throw error;
  });
}

/** Turns a residential back on until its next billing cycle; resolves to that date (YYYY-MM-DD). */
function reactivate(residentialId: string): Promise<ApiResult<string>> {
  return wrapResult("Failed to reactivate residential", async () => {
    const { data, error } = await db().rpc("reactivate_residential", { _residential_id: residentialId });
    if (error) throw error;
    return String(data);
  });
}

export const platformBillingService = { refresh, listInvoices, listTrials, markPaid, reopen, voidInvoice, reactivate };
