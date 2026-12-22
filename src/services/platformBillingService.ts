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
import type { ResidentialInvoice, UpcomingCharge } from "@/types/platformBilling.types";

// The view and new columns aren't in the generated types; the cast is scoped to this module.
const db = () => requireSupabase() as any; // eslint-disable-line @typescript-eslint/no-explicit-any

const LIMIT = 2000;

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

/** Next charge of every active residential (in trial or waiting for their next invoice). */
function listUpcoming(): Promise<ApiResult<UpcomingCharge[]>> {
  return wrapResult("Failed to load upcoming charges", async () => {
    const rows = await unwrap<UpcomingCharge[]>(
      db().from("v_residential_upcoming").select("*").order("next_due_date", { ascending: true }),
    );
    return (rows ?? []).map((row) => ({ ...row, amount: Number(row.amount), price_per_unit: Number(row.price_per_unit) }));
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

/** Adjusts the amount of a pending invoice (e.g. a discount for paying several months upfront). */
function updateInvoiceAmount(invoiceId: string, amount: number, notes?: string): Promise<ApiResult<void>> {
  return wrapResult("Failed to update invoice amount", async () => {
    const { error } = await db().rpc("update_residential_invoice_amount", {
      _invoice_id: invoiceId,
      _amount: amount,
      _notes: notes ?? null,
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

/** Issues the residential's next invoice now instead of 7 days before its due date. */
function generateInvoiceNow(residentialId: string): Promise<ApiResult<string>> {
  return wrapResult("Failed to issue invoice", async () => {
    const { data, error } = await db().rpc("generate_residential_invoice_now", { _residential_id: residentialId });
    if (error) throw error;
    return String(data);
  });
}

export const platformBillingService = { refresh, listInvoices, listUpcoming, generateInvoiceNow, updateInvoiceAmount, markPaid, reopen, voidInvoice, reactivate };
