/**
 * Types for the platform billing screen: what each residential pays Vecinoo.
 * Rows come from the v_residential_invoices view, which adds the computed
 * overdue state and the auto-suspension date on top of the stored invoice.
 */

import type { PaymentMethod } from "./billing.types";

export type InvoiceStatus = "pending" | "paid" | "void";

export interface ResidentialInvoice {
  id: string;
  residential_id: string;
  residential_name: string;
  residential_is_active: boolean;
  residential_auto_suspended_at: string | null;
  /** Manual reactivation lasts until this date (YYYY-MM-DD). */
  residential_grace_until: string | null;
  period_start: string;
  period_end: string;
  due_date: string;
  units_count: number;
  price_per_unit: number;
  amount: number;
  status: InvoiceStatus;
  paid_at: string | null;
  method: PaymentMethod | null;
  reference: string | null;
  notes: string | null;
  is_overdue: boolean;
  days_overdue: number;
  /** Date the residential gets deactivated if still unpaid (due date + 10 days). */
  suspend_on: string;
}

export interface TrialResidential {
  id: string;
  name: string;
  trial_ends_at: string;
}
