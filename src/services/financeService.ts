/**
 * Finance Service
 * Accounts, balances and the ledger. The ledger is read-only for clients:
 * every write goes through an RPC (transfer, void) or is mirrored from
 * Billing by a trigger, so the only table writes here are accounts and the
 * residential's finance settings.
 */

import { requireSupabase } from "@/lib/supabaseClient";
import { unwrap, wrapResult, type ApiResult } from "./apiResult";
import type {
  BudgetVsActual,
  MonthMovement,
  PeriodEvent,
  PeriodsOverview,
  FinRecurring,
  GenerateRecurringResult,
  RecurringInput,
  FinBill,
  FinBillsSummary,
  NewFinBill,
  PayBillInput,
  CashFlow,
  FinOverview,
  IncomeStatement,
  PettyCashSummary,
  AccountHistoryEvent,
  AccountStatement,
  ApprovalList,
  AuditPage,
  CashCountResult,
  ExpenseFilters,
  ExpenseList,
  FinAccount,
  FinAccountPatch,
  FinAttachment,
  FinCashCount,
  FinCategory,
  FinCategoryPatch,
  FinPayee,
  FinPayeePatch,
  FinSettings,
  NewCashCount,
  NewExpense,
  NewFinAccount,
  NewFinCategory,
  NewFinPayee,
  NewTransfer,
  ResidentialMember,
} from "@/types/finance.types";

export const MOVEMENTS_LIMIT = 1000;
export const RECEIPTS_BUCKET = "finance-receipts";
export const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;
export const RECEIPT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
];

// The finance tables/views/RPCs aren't in the generated types; the cast is scoped to this module.
const db = () => requireSupabase() as any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Finance settings, or null while finance hasn't been activated for the residential. */
function getSettings(
  residentialId: string,
): Promise<ApiResult<FinSettings | null>> {
  return wrapResult("Failed to load finance settings", () =>
    unwrap<FinSettings | null>(
      db()
        .from("fin_settings")
        .select("residential_id, currency, default_income_account_id")
        .eq("residential_id", residentialId)
        .maybeSingle(),
    ),
  );
}

/** Activates finance (settings row + standard categories). Idempotent. */
function initialize(
  residentialId: string,
  currency: string,
): Promise<ApiResult<FinSettings>> {
  return wrapResult("Failed to activate finance", () =>
    unwrap<FinSettings>(
      db().rpc("fin_initialize", {
        _residential_id: residentialId,
        _currency: currency,
      }),
    ),
  );
}

function setDefaultIncomeAccount(
  residentialId: string,
  accountId: string | null,
): Promise<ApiResult<void>> {
  return wrapResult("Failed to set the billing account", () =>
    unwrap<void>(
      db()
        .from("fin_settings")
        .update({ default_income_account_id: accountId })
        .eq("residential_id", residentialId),
    ),
  );
}

function listAccounts(residentialId: string): Promise<ApiResult<FinAccount[]>> {
  return wrapResult("Failed to load accounts", async () => {
    const rows = await unwrap<FinAccount[]>(
      db()
        .from("v_fin_account_balances")
        .select("*")
        .eq("residential_id", residentialId)
        .order("is_active", { ascending: false })
        .order("name"),
    );
    return rows ?? [];
  });
}

function createAccount(account: NewFinAccount): Promise<ApiResult<FinAccount>> {
  return wrapResult("Failed to create account", async () => {
    const created = await unwrap<{ id: string }>(
      db().from("fin_accounts").insert(account).select("id").single(),
    );
    return unwrap<FinAccount>(
      db()
        .from("v_fin_account_balances")
        .select("*")
        .eq("id", created.id)
        .single(),
    );
  });
}

function updateAccount(
  id: string,
  patch: FinAccountPatch,
): Promise<ApiResult<void>> {
  return wrapResult("Failed to update account", () =>
    unwrap<void>(db().from("fin_accounts").update(patch).eq("id", id)),
  );
}

function listCategories(
  residentialId: string,
): Promise<ApiResult<FinCategory[]>> {
  return wrapResult("Failed to load categories", async () => {
    const rows = await unwrap<FinCategory[]>(
      db()
        .from("fin_categories")
        .select(
          "id, residential_id, kind, name, system_key, parent_id, is_active, sort_order",
        )
        .eq("residential_id", residentialId)
        .order("sort_order")
        .order("name"),
    );
    return rows ?? [];
  });
}

/** Moves money between two accounts of the same currency; returns the transfer group id. */
function createTransfer(transfer: NewTransfer): Promise<ApiResult<string>> {
  return wrapResult("Failed to create transfer", () =>
    unwrap<string>(
      db().rpc("fin_create_transfer", {
        _from_account: transfer.fromAccountId,
        _to_account: transfer.toAccountId,
        _amount: transfer.amount,
        _date: transfer.date,
        _note: transfer.note?.trim() || null,
        _is_replenishment: transfer.isReplenishment ?? false,
      }),
    ),
  );
}

/** Voids a movement (both legs of a transfer). A reason is required. */
function voidTransaction(
  transactionId: string,
  reason: string,
): Promise<ApiResult<void>> {
  return wrapResult("Failed to void movement", () =>
    unwrap<void>(
      db().rpc("fin_void_transaction", {
        _transaction_id: transactionId,
        _reason: reason,
      }),
    ),
  );
}

function getStatement(
  accountId: string,
  from: string,
  to: string,
): Promise<ApiResult<AccountStatement>> {
  return wrapResult("Failed to load statement", () =>
    unwrap<AccountStatement>(
      db().rpc("fin_account_statement", {
        _account_id: accountId,
        _from: from,
        _to: to,
      }),
    ),
  );
}

function getAccountHistory(
  accountId: string,
): Promise<ApiResult<AccountHistoryEvent[]>> {
  return wrapResult("Failed to load account history", () =>
    unwrap<AccountHistoryEvent[]>(
      db().rpc("fin_account_history", { _account_id: accountId }),
    ),
  );
}

const PAYEE_COLUMNS =
  "id, residential_id, name, kind, tax_id, phone, email, notes, is_active, contact_name, address, service_description, default_category_id, document_type, payment_terms_days, bank_name, bank_account_type, bank_account_number, bank_account_holder, contract_start, contract_end, contract_monthly_amount";

function listPayees(residentialId: string): Promise<ApiResult<FinPayee[]>> {
  return wrapResult("Failed to load suppliers", async () => {
    const rows = await unwrap<FinPayee[]>(
      db()
        .from("fin_payees")
        .select(PAYEE_COLUMNS)
        .eq("residential_id", residentialId)
        .order("name"),
    );
    return rows ?? [];
  });
}

function createPayee(payee: NewFinPayee): Promise<ApiResult<FinPayee>> {
  return wrapResult("Failed to create supplier", () =>
    unwrap<FinPayee>(
      db().from("fin_payees").insert(payee).select(PAYEE_COLUMNS).single(),
    ),
  );
}

/** Creates many suppliers in one call (CSV import); all or nothing. */
function createPayees(payees: NewFinPayee[]): Promise<ApiResult<void>> {
  return wrapResult("Failed to import suppliers", () =>
    unwrap<void>(db().from("fin_payees").insert(payees)),
  );
}

function updatePayee(
  id: string,
  patch: FinPayeePatch,
): Promise<ApiResult<void>> {
  return wrapResult("Failed to update supplier", () =>
    unwrap<void>(db().from("fin_payees").update(patch).eq("id", id)),
  );
}

function createCategory(
  category: NewFinCategory,
): Promise<ApiResult<FinCategory>> {
  return wrapResult("Failed to create category", () =>
    unwrap<FinCategory>(
      db()
        .from("fin_categories")
        .insert(category)
        .select(
          "id, residential_id, kind, name, system_key, parent_id, is_active, sort_order",
        )
        .single(),
    ),
  );
}

function updateCategory(
  id: string,
  patch: FinCategoryPatch,
): Promise<ApiResult<void>> {
  return wrapResult("Failed to update category", () =>
    unwrap<void>(db().from("fin_categories").update(patch).eq("id", id)),
  );
}

/** Deletes a custom category nothing uses; rejects with "category is in use" otherwise. */
function deleteCategory(id: string): Promise<ApiResult<void>> {
  return wrapResult("Failed to delete category", () =>
    unwrap<void>(db().rpc("fin_delete_category", { _category_id: id })),
  );
}

/** Deletes a supplier with no movements; rejects with "supplier is in use" otherwise. */
function deletePayee(id: string): Promise<ApiResult<void>> {
  return wrapResult("Failed to delete supplier", () =>
    unwrap<void>(db().rpc("fin_delete_payee", { _payee_id: id })),
  );
}

function getCashFlow(
  residentialId: string,
  from: string,
  to: string,
): Promise<ApiResult<CashFlow>> {
  return wrapResult("Failed to load cash flow", () =>
    unwrap<CashFlow>(
      db().rpc("fin_cash_flow", {
        _residential_id: residentialId,
        _from: from,
        _to: to,
      }),
    ),
  );
}

function getIncomeStatement(
  residentialId: string,
  from: string,
  to: string,
): Promise<ApiResult<IncomeStatement>> {
  return wrapResult("Failed to load income statement", () =>
    unwrap<IncomeStatement>(
      db().rpc("fin_income_statement", {
        _residential_id: residentialId,
        _from: from,
        _to: to,
      }),
    ),
  );
}

function getBudgetVsActual(
  residentialId: string,
  year: number,
): Promise<ApiResult<BudgetVsActual>> {
  return wrapResult("Failed to load budget", () =>
    unwrap<BudgetVsActual>(
      db().rpc("fin_budget_vs_actual", {
        _residential_id: residentialId,
        _year: year,
      }),
    ),
  );
}

/** Sets (or clears, with null) a category's budget for a month; applyToYear repeats it for all twelve. */
function setBudget(params: {
  residentialId: string;
  categoryId: string;
  /** Any day of the month (YYYY-MM-DD). */
  period: string;
  amount: number | null;
  applyToYear: boolean;
}): Promise<ApiResult<void>> {
  return wrapResult("Failed to save budget", () =>
    unwrap<void>(
      db().rpc("fin_set_budget", {
        _residential_id: params.residentialId,
        _category_id: params.categoryId,
        _period: params.period,
        _amount: params.amount,
        _apply_to_year: params.applyToYear,
      }),
    ),
  );
}

function getPettyCashSummary(
  accountId: string,
  from: string,
  to: string,
): Promise<ApiResult<PettyCashSummary>> {
  return wrapResult("Failed to load petty cash summary", () =>
    unwrap<PettyCashSummary>(
      db().rpc("fin_petty_cash_summary", {
        _account_id: accountId,
        _from: from,
        _to: to,
      }),
    ),
  );
}

/** Total balance and this month's income / expense (month in the residential's timezone). */
const BILL_COLUMNS =
  "id, residential_id, payee_id, category_id, currency, amount, issued_on, due_on, reference, description, notes, status, paid_on, paid_transaction_id, void_reason, recurring_id, period, created_at";

function listBills(residentialId: string): Promise<ApiResult<FinBill[]>> {
  return wrapResult("Failed to load bills", async () => {
    const rows = await unwrap<FinBill[]>(
      db()
        .from("fin_bills")
        .select(BILL_COLUMNS)
        .eq("residential_id", residentialId)
        .order("due_on")
        .order("created_at"),
    );
    return rows ?? [];
  });
}

function createBill(bill: NewFinBill): Promise<ApiResult<FinBill>> {
  return wrapResult("Failed to create bill", () =>
    unwrap<FinBill>(
      db()
        .from("fin_bills")
        .insert({
          residential_id: bill.residentialId,
          payee_id: bill.payeeId,
          category_id: bill.categoryId,
          amount: bill.amount,
          issued_on: bill.issuedOn,
          due_on: bill.dueOn,
          reference: bill.reference?.trim() || null,
          description: bill.description?.trim() ?? "",
          notes: bill.notes?.trim() || null,
        })
        .select(BILL_COLUMNS)
        .single(),
    ),
  );
}

type BillChanges = Omit<NewFinBill, "residentialId">;

function updateBill(
  billId: string,
  bill: BillChanges,
): Promise<ApiResult<FinBill>> {
  return wrapResult("Failed to update bill", () =>
    unwrap<FinBill>(
      db()
        .from("fin_bills")
        .update({
          payee_id: bill.payeeId,
          category_id: bill.categoryId,
          amount: bill.amount,
          issued_on: bill.issuedOn,
          due_on: bill.dueOn,
          reference: bill.reference?.trim() || null,
          description: bill.description?.trim() ?? "",
          notes: bill.notes?.trim() || null,
        })
        .eq("id", billId)
        .select(BILL_COLUMNS)
        .single(),
    ),
  );
}

/** Pays an open bill from an account; returns the id of the expense it created. */
function payBill(input: PayBillInput): Promise<ApiResult<string>> {
  return wrapResult("Failed to pay bill", () =>
    unwrap<string>(
      db().rpc("fin_pay_bill", {
        _bill_id: input.billId,
        _account_id: input.accountId,
        _paid_on: input.paidOn,
        _payment_method: input.paymentMethod ?? null,
        _reference: input.reference?.trim() || null,
      }),
    ),
  );
}

function voidBill(billId: string, reason: string): Promise<ApiResult<void>> {
  return wrapResult("Failed to void bill", () =>
    unwrap<void>(
      db().rpc("fin_void_bill", { _bill_id: billId, _reason: reason }),
    ),
  );
}

const RECURRING_COLUMNS =
  "id, residential_id, payee_id, category_id, amount, description, day_of_month, start_on, end_on, is_active, created_at";

function recurringRow(input: RecurringInput) {
  return {
    payee_id: input.payeeId,
    category_id: input.categoryId,
    amount: input.amount,
    description: input.description.trim(),
    day_of_month: input.dayOfMonth,
    start_on: input.startOn,
    end_on: input.endOn,
    ...(input.isActive === undefined ? {} : { is_active: input.isActive }),
  };
}

function listRecurring(
  residentialId: string,
): Promise<ApiResult<FinRecurring[]>> {
  return wrapResult("Failed to load recurring expenses", async () => {
    const rows = await unwrap<FinRecurring[]>(
      db()
        .from("fin_recurring_expenses")
        .select(RECURRING_COLUMNS)
        .eq("residential_id", residentialId)
        .order("created_at"),
    );
    return rows ?? [];
  });
}

function createRecurring(
  residentialId: string,
  input: RecurringInput,
): Promise<ApiResult<FinRecurring>> {
  return wrapResult("Failed to create recurring expense", () =>
    unwrap<FinRecurring>(
      db()
        .from("fin_recurring_expenses")
        .insert({ residential_id: residentialId, ...recurringRow(input) })
        .select(RECURRING_COLUMNS)
        .single(),
    ),
  );
}

function updateRecurring(
  id: string,
  input: RecurringInput,
): Promise<ApiResult<FinRecurring>> {
  return wrapResult("Failed to update recurring expense", () =>
    unwrap<FinRecurring>(
      db()
        .from("fin_recurring_expenses")
        .update(recurringRow(input))
        .eq("id", id)
        .select(RECURRING_COLUMNS)
        .single(),
    ),
  );
}

function setRecurringActive(
  id: string,
  isActive: boolean,
): Promise<ApiResult<void>> {
  return wrapResult("Failed to update recurring expense", async () => {
    await unwrap(
      db()
        .from("fin_recurring_expenses")
        .update({ is_active: isActive })
        .eq("id", id),
    );
  });
}

function deleteRecurring(id: string): Promise<ApiResult<void>> {
  return wrapResult("Failed to delete recurring expense", async () => {
    await unwrap(db().from("fin_recurring_expenses").delete().eq("id", id));
  });
}

/** Creates the pending bills of a month (this one or the next); safe to repeat. */
function generateRecurring(
  residentialId: string,
  month: string,
): Promise<ApiResult<GenerateRecurringResult>> {
  return wrapResult("Failed to generate recurring bills", () =>
    unwrap<GenerateRecurringResult>(
      db().rpc("fin_generate_recurring", {
        _residential_id: residentialId,
        _month: month,
      }),
    ),
  );
}

function getPeriodsOverview(
  residentialId: string,
): Promise<ApiResult<PeriodsOverview>> {
  return wrapResult("Failed to load periods", () =>
    unwrap<PeriodsOverview>(
      db().rpc("fin_periods_overview", { _residential_id: residentialId }),
    ),
  );
}

function listPeriodEvents(
  residentialId: string,
): Promise<ApiResult<PeriodEvent[]>> {
  return wrapResult("Failed to load period history", async () => {
    const rows = await unwrap<PeriodEvent[]>(
      db().rpc("fin_period_events_list", {
        _residential_id: residentialId,
        _limit: 50,
      }),
    );
    return rows ?? [];
  });
}

/** Posted movements dated between two days (inclusive), newest first. */
function listMovements(
  residentialId: string,
  from: string,
  to: string,
  accountId: string | null = null,
  limit = MOVEMENTS_LIMIT,
): Promise<ApiResult<MonthMovement[]>> {
  return wrapResult("Failed to load the movements", async () => {
    const rows = await unwrap<
      Array<
        Omit<MonthMovement, "account_name"> & {
          fin_accounts: { name: string } | null;
        }
      >
    >(
      (() => {
        let query = db()
          .from("fin_transactions")
          .select(
            "id, occurred_on, created_at, kind, direction, amount, description, reference, category_id, is_replenishment, fin_accounts(name)",
          )
          .eq("residential_id", residentialId)
          .eq("status", "posted")
          .gte("occurred_on", from)
          .lte("occurred_on", to);
        if (accountId) query = query.eq("account_id", accountId);
        return query
          .order("occurred_on", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(limit);
      })(),
    );
    return (rows ?? []).map(({ fin_accounts, ...row }) => ({
      ...row,
      amount: Number(row.amount),
      account_name: fin_accounts?.name ?? "—",
    }));
  });
}

function listApprovals(residentialId: string): Promise<ApiResult<ApprovalList>> {
  return wrapResult("Failed to load approvals", () =>
    unwrap<ApprovalList>(db().rpc("fin_approvals_list", { _residential_id: residentialId })),
  );
}

/** Asks for approval of an expense still to be made, or of an open bill. */
function requestApproval(input: {
  residentialId: string;
  amount?: number;
  categoryId?: string;
  payeeId?: string | null;
  description?: string;
  billId?: string;
}): Promise<ApiResult<string>> {
  return wrapResult("Failed to request approval", () =>
    unwrap<string>(
      db().rpc("fin_request_approval", {
        _residential_id: input.residentialId,
        _amount: input.amount ?? null,
        _category_id: input.categoryId ?? null,
        _payee_id: input.payeeId ?? null,
        _description: input.description ?? null,
        _bill_id: input.billId ?? null,
      }),
    ),
  );
}

/** The finance activity log, newest first; pass the last row seen for the next page. */
function listAudit(
  residentialId: string,
  module: string | null,
  before?: { created_at: string; id: string },
): Promise<ApiResult<AuditPage>> {
  return wrapResult("Failed to load the activity log", () =>
    unwrap<AuditPage>(
      db().rpc("fin_audit_list", {
        _residential_id: residentialId,
        _module: module,
        _before: before?.created_at ?? null,
        _before_id: before?.id ?? null,
      }),
    ),
  );
}

function decideApproval(approvalId: string, approve: boolean, reason?: string): Promise<ApiResult<void>> {
  return wrapResult("Failed to decide the request", async () => {
    await unwrap(db().rpc("fin_decide_approval", { _approval_id: approvalId, _approve: approve, _reason: reason ?? null }));
  });
}

function cancelApproval(approvalId: string): Promise<ApiResult<void>> {
  return wrapResult("Failed to cancel the request", async () => {
    await unwrap(db().rpc("fin_cancel_approval", { _approval_id: approvalId }));
  });
}

/** Owner only (enforced in the database). A null threshold turns the limit off. */
function setApprovalRules(residentialId: string, threshold: number | null, required: number): Promise<ApiResult<void>> {
  return wrapResult("Failed to save the approval rules", async () => {
    await unwrap(
      db()
        .from("fin_settings")
        .update({ approval_threshold: threshold, approvals_required: required })
        .eq("residential_id", residentialId),
    );
  });
}

function closePeriod(
  residentialId: string,
  period: string,
): Promise<ApiResult<void>> {
  return wrapResult("Failed to close period", () =>
    unwrap<void>(
      db().rpc("fin_close_period", {
        _residential_id: residentialId,
        _period: period,
      }),
    ),
  );
}

function reopenPeriod(
  residentialId: string,
  period: string,
  reason: string,
): Promise<ApiResult<void>> {
  return wrapResult("Failed to reopen period", () =>
    unwrap<void>(
      db().rpc("fin_reopen_period", {
        _residential_id: residentialId,
        _period: period,
        _reason: reason,
      }),
    ),
  );
}

function getBillsSummary(
  residentialId: string,
): Promise<ApiResult<FinBillsSummary>> {
  return wrapResult("Failed to load bills summary", () =>
    unwrap<FinBillsSummary>(
      db().rpc("fin_bills_summary", { _residential_id: residentialId }),
    ),
  );
}

function getOverview(residentialId: string): Promise<ApiResult<FinOverview>> {
  return wrapResult("Failed to load finance overview", () =>
    unwrap<FinOverview>(
      db().rpc("fin_overview", { _residential_id: residentialId }),
    ),
  );
}

/** Registers an expense; returns the movement id (receipts hang from it). */
function recordExpense(expense: NewExpense): Promise<ApiResult<string>> {
  return wrapResult("Failed to record expense", () =>
    unwrap<string>(
      db().rpc("fin_record_expense", {
        _account_id: expense.accountId,
        _amount: expense.amount,
        _date: expense.date,
        _category_id: expense.categoryId,
        _payee_id: expense.payeeId ?? null,
        _description: expense.description?.trim() || null,
        _reference: expense.reference?.trim() || null,
        _payment_method: expense.paymentMethod ?? null,
        ...(expense.approvalId ? { _approval_id: expense.approvalId } : {}),
      }),
    ),
  );
}

function listExpenses(
  residentialId: string,
  filters: ExpenseFilters,
): Promise<ApiResult<ExpenseList>> {
  return wrapResult("Failed to load expenses", () =>
    unwrap<ExpenseList>(
      db().rpc("fin_expense_list", {
        _residential_id: residentialId,
        _from: filters.from,
        _to: filters.to,
        _account_id: filters.accountId ?? null,
        _category_id: filters.categoryId ?? null,
        _payee_id: filters.payeeId ?? null,
        _search: filters.search?.trim() || null,
        _search_category_ids: filters.searchCategoryIds?.length
          ? filters.searchCategoryIds
          : null,
        _limit: filters.limit ?? 25,
        _offset: filters.offset ?? 0,
      }),
    ),
  );
}

function recordCashCount(
  count: NewCashCount,
): Promise<ApiResult<CashCountResult>> {
  return wrapResult("Failed to record the cash count", () =>
    unwrap<CashCountResult>(
      db().rpc("fin_record_cash_count", {
        _account_id: count.accountId,
        _counted_amount: count.countedAmount,
        _counted_on: count.countedOn,
        _notes: count.notes?.trim() || null,
        _adjust: count.adjust,
      }),
    ),
  );
}

function listCashCounts(accountId: string): Promise<ApiResult<FinCashCount[]>> {
  return wrapResult("Failed to load cash counts", () =>
    unwrap<FinCashCount[]>(
      db().rpc("fin_list_cash_counts", { _account_id: accountId }),
    ),
  );
}

/** Country of the residential (ISO code): decides the name and shape of tax ids. */
function getCountryCode(
  residentialId: string,
): Promise<ApiResult<string | null>> {
  return wrapResult("Failed to load residential country", async () => {
    const row = await unwrap<{ country_code: string | null } | null>(
      db()
        .from("residentials")
        .select("country_code")
        .eq("id", residentialId)
        .maybeSingle(),
    );
    return row?.country_code ?? null;
  });
}

function listMembers(
  residentialId: string,
): Promise<ApiResult<ResidentialMember[]>> {
  return wrapResult("Failed to load members", () =>
    unwrap<ResidentialMember[]>(
      db().rpc("fin_list_members", { _residential_id: residentialId }),
    ),
  );
}

function listAttachments(
  transactionId: string,
): Promise<ApiResult<FinAttachment[]>> {
  return wrapResult("Failed to load receipts", async () => {
    const rows = await unwrap<FinAttachment[]>(
      db()
        .from("fin_attachments")
        .select(
          "id, transaction_id, storage_path, file_name, mime_type, size_bytes, created_at",
        )
        .eq("transaction_id", transactionId)
        .order("created_at"),
    );
    return rows ?? [];
  });
}

/** Uploads a receipt to the private bucket and links it to the movement. */
function uploadReceipt(params: {
  residentialId: string;
  transactionId: string;
  file: File;
}): Promise<ApiResult<FinAttachment>> {
  const { residentialId, transactionId, file } = params;
  return wrapResult("Failed to upload receipt", async () => {
    if (file.size > RECEIPT_MAX_BYTES) throw new Error("receipt too large");
    if (!RECEIPT_MIME_TYPES.includes(file.type))
      throw new Error("receipt type not allowed");
    const client = requireSupabase();
    const { data: userData } = await client.auth.getUser();
    const extension = file.name.includes(".")
      ? file.name
          .split(".")
          .pop()!
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "")
      : "";
    const path = `${residentialId}/${transactionId}/${crypto.randomUUID()}${extension ? `.${extension}` : ""}`;

    const { error: uploadError } = await client.storage
      .from(RECEIPTS_BUCKET)
      .upload(path, file, { contentType: file.type });
    if (uploadError) throw uploadError;

    return unwrap<FinAttachment>(
      db()
        .from("fin_attachments")
        .insert({
          residential_id: residentialId,
          transaction_id: transactionId,
          storage_path: path,
          file_name: file.name,
          mime_type: file.type,
          size_bytes: file.size,
          created_by: userData.user?.id ?? null,
        })
        .select(
          "id, transaction_id, storage_path, file_name, mime_type, size_bytes, created_at",
        )
        .single(),
    );
  });
}

/** Short-lived link to read a receipt. */
function getReceiptUrl(path: string): Promise<ApiResult<string>> {
  return wrapResult("Failed to open receipt", async () => {
    const { data, error } = await requireSupabase()
      .storage.from(RECEIPTS_BUCKET)
      .createSignedUrl(path, 60 * 10);
    if (error) throw error;
    return data.signedUrl;
  });
}

export const financeService = {
  getSettings,
  initialize,
  setDefaultIncomeAccount,
  listAccounts,
  createAccount,
  updateAccount,
  listCategories,
  createTransfer,
  voidTransaction,
  getStatement,
  getAccountHistory,
  listPayees,
  createPayee,
  getCashFlow,
  getIncomeStatement,
  getBudgetVsActual,
  setBudget,
  getPettyCashSummary,
  getOverview,
  listBills,
  createBill,
  updateBill,
  payBill,
  voidBill,
  getBillsSummary,
  getPeriodsOverview,
  listPeriodEvents,
  listMovements,
  listApprovals,
  requestApproval,
  decideApproval,
  listAudit,
  cancelApproval,
  setApprovalRules,
  closePeriod,
  reopenPeriod,
  listRecurring,
  createRecurring,
  updateRecurring,
  setRecurringActive,
  deleteRecurring,
  generateRecurring,
  createPayees,
  updatePayee,
  deletePayee,
  createCategory,
  updateCategory,
  deleteCategory,
  recordExpense,
  listExpenses,
  recordCashCount,
  listCashCounts,
  getCountryCode,
  listMembers,
  listAttachments,
  uploadReceipt,
  getReceiptUrl,
};
