/**
 * Types for the Finance module (accounts + ledger). Mirrors the tables and
 * RPCs of migration 20261217000000_finance_accounts_ledger.sql.
 */

export type FinAccountType = "bank" | "cash" | "petty_cash" | "reserve" | "other";
export type FinKind = "income" | "expense" | "transfer" | "adjustment";
export type FinDirection = "in" | "out";
export type FinPaymentMethod = "cash" | "transfer" | "check" | "card" | "other";
export type FinSource = "manual" | "charge_payment" | "cash_count";

export interface FinSettings {
  residential_id: string;
  currency: string;
  default_income_account_id: string | null;
}

/** A row of v_fin_account_balances: the account plus its derived balance. */
export interface FinAccount {
  id: string;
  residential_id: string;
  name: string;
  type: FinAccountType;
  currency: string;
  bank_name: string | null;
  account_ref: string | null;
  opening_balance: number;
  /** YYYY-MM-DD; movements before it are not counted. */
  opening_date: string;
  float_amount: number | null;
  custodian_user_id: string | null;
  max_expense: number | null;
  is_active: boolean;
  balance: number;
  movement_count: number;
  created_at: string;
}

export interface NewFinAccount {
  residential_id: string;
  name: string;
  type: FinAccountType;
  currency: string;
  bank_name?: string | null;
  account_ref?: string | null;
  opening_balance: number;
  opening_date: string;
  /** Petty cash only. */
  float_amount?: number | null;
  custodian_user_id?: string | null;
  max_expense?: number | null;
}

export type FinAccountPatch = Partial<
  Pick<
    NewFinAccount,
    | "name"
    | "type"
    | "bank_name"
    | "account_ref"
    | "opening_balance"
    | "opening_date"
    | "float_amount"
    | "custodian_user_id"
    | "max_expense"
  > & {
    is_active: boolean;
  }
>;

export interface FinCategory {
  id: string;
  residential_id: string;
  kind: "income" | "expense";
  name: string;
  system_key: string | null;
  parent_id: string | null;
  is_active: boolean;
  sort_order: number;
}

export interface StatementRow {
  id: string;
  occurred_on: string;
  created_at: string;
  kind: FinKind;
  direction: FinDirection;
  amount: number;
  description: string;
  reference: string | null;
  payment_method: FinPaymentMethod | null;
  category_id: string | null;
  source: FinSource;
  source_id: string | null;
  transfer_group_id: string | null;
  is_replenishment: boolean;
  status: "posted" | "voided";
  void_reason: string | null;
  running_balance: number;
  /** For transfers: the account on the other side. */
  counterpart_account: string | null;
  /** Who registered it / who voided it (null for system actions). */
  created_by_name: string | null;
  voided_by_name: string | null;
  voided_at: string | null;
  payee_name: string | null;
  attachment_count: number;
}

export interface AccountHistoryChange {
  field: "name" | "type" | "bank_name" | "account_ref" | "opening_balance" | "opening_date" | "is_active" | "is_billing";
  /** Raw audit values: strings from the row, booleans for is_billing. */
  old: string | boolean | null;
  new: string | boolean | null;
}

export interface AccountHistoryEvent {
  id: string;
  at: string;
  action: "created" | "updated";
  actor_id: string | null;
  /** null when the change was made by the system (no signed-in user). */
  actor_name: string | null;
  changes: AccountHistoryChange[];
}

export interface AccountStatement {
  opening_balance: number;
  total_in: number;
  total_out: number;
  closing_balance: number;
  /** Newest first. */
  rows: StatementRow[];
}

export interface NewTransfer {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  date: string;
  note?: string;
  isReplenishment?: boolean;
}

// ---------------------------------------------------------------------------
// Phase 2: suppliers, expenses, receipts, petty cash
// ---------------------------------------------------------------------------

export type FinPayeeKind = "supplier" | "employee" | "utility" | "contractor" | "other";

export const PAYEE_KINDS: FinPayeeKind[] = ["supplier", "employee", "utility", "contractor", "other"];

export const PAYEE_DOCUMENT_TYPES = ["invoice", "tax_credit", "simple_receipt", "none"] as const;
export type PayeeDocumentType = (typeof PAYEE_DOCUMENT_TYPES)[number];

export const PAYEE_BANK_ACCOUNT_TYPES = ["checking", "savings", "other"] as const;
export type PayeeBankAccountType = (typeof PAYEE_BANK_ACCOUNT_TYPES)[number];

/** Days to pay after receiving the invoice; 0 = cash on delivery. */
export const PAYEE_PAYMENT_TERMS = [0, 15, 30] as const;

/** Everything about a supplier beyond its name; all optional. */
export interface FinPayeeProfile {
  contact_name: string | null;
  address: string | null;
  service_description: string | null;
  /** Expense category pre-filled when registering an expense for this supplier. */
  default_category_id: string | null;
  document_type: PayeeDocumentType | null;
  payment_terms_days: number | null;
  bank_name: string | null;
  bank_account_type: PayeeBankAccountType | null;
  bank_account_number: string | null;
  bank_account_holder: string | null;
  contract_start: string | null;
  contract_end: string | null;
  contract_monthly_amount: number | null;
}

export interface FinPayee extends FinPayeeProfile {
  id: string;
  residential_id: string;
  name: string;
  kind: FinPayeeKind;
  tax_id: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  is_active: boolean;
}

export interface NewFinPayee extends Partial<FinPayeeProfile> {
  residential_id: string;
  name: string;
  kind: FinPayeeKind;
  tax_id?: string | null;
  phone?: string | null;
  email?: string | null;
  notes?: string | null;
}

export type FinPayeePatch = Partial<Omit<NewFinPayee, "residential_id"> & { is_active: boolean }>;

export interface NewFinCategory {
  residential_id: string;
  kind: "income" | "expense";
  name: string;
}

export type FinCategoryPatch = Partial<{ name: string; is_active: boolean; sort_order: number }>;

export interface NewExpense {
  accountId: string;
  amount: number;
  date: string;
  categoryId: string;
  payeeId?: string | null;
  description?: string;
  reference?: string;
  paymentMethod?: FinPaymentMethod | null;
  /** The approval this expense pays, when it needed one. */
  approvalId?: string | null;
}

/** One expense of the residential, with the names the list needs. */
export interface ExpenseRow {
  id: string;
  occurred_on: string;
  created_at: string;
  amount: number;
  description: string;
  reference: string | null;
  payment_method: FinPaymentMethod | null;
  status: "posted" | "voided";
  void_reason: string | null;
  voided_at: string | null;
  created_by_name: string | null;
  voided_by_name: string | null;
  account_id: string;
  account_name: string;
  account_type: FinAccountType;
  currency: string;
  category_id: string | null;
  payee_id: string | null;
  payee_name: string | null;
  attachment_count: number;
}

export interface ExpenseList {
  /** One page of rows. */
  rows: ExpenseRow[];
  /** Rows matching the filters and the search (all pages). */
  total_rows: number;
  /** Posted expenses of the whole filtered period, ignoring search and page. */
  totals: { currency: string; total: number; count: number }[];
  by_day: { date: string; currency: string; total: number }[];
  by_category: { category_id: string | null; currency: string; total: number }[];
}

export interface ExpenseFilters {
  from: string;
  to: string;
  accountId?: string | null;
  categoryId?: string | null;
  payeeId?: string | null;
  /** Free text, matched on the server. */
  search?: string;
  /** Categories whose (translated) name matched the search. */
  searchCategoryIds?: string[];
  limit?: number;
  offset?: number;
}

export interface FinAttachment {
  id: string;
  transaction_id: string;
  storage_path: string;
  file_name: string;
  mime_type: string | null;
  size_bytes: number | null;
  created_at: string;
}

export interface FinCashCount {
  id: string;
  counted_on: string;
  expected_amount: number;
  counted_amount: number;
  difference: number;
  notes: string | null;
  adjustment_tx_id: string | null;
  created_at: string;
  counted_by_name: string | null;
}

export interface NewCashCount {
  accountId: string;
  countedAmount: number;
  countedOn: string;
  notes?: string;
  adjust: boolean;
}

export interface CashCountResult {
  id: string;
  expected_amount: number;
  counted_amount: number;
  difference: number;
  adjustment_tx_id: string | null;
}

export interface ResidentialMember {
  user_id: string;
  name: string | null;
  email: string | null;
  role: string;
}

// ---------------------------------------------------------------------------
// Reports and budget (migration 20261222000000_finance_reports_budget.sql)
// ---------------------------------------------------------------------------

export interface CashFlowMonth {
  /** First day of the month, YYYY-MM-DD. */
  period: string;
  currency: string;
  income: number;
  expense: number;
  /** Net of cash-count adjustments (negative = shortage). */
  adjustments: number;
}

export interface CashFlowAccount {
  id: string;
  name: string;
  type: FinAccountType;
  currency: string;
  is_active: boolean;
  opening: number;
  income: number;
  expense: number;
  adjustments: number;
  /** Net of transfers in and out. */
  transfers: number;
  closing: number;
}

export interface CashFlow {
  months: CashFlowMonth[];
  accounts: CashFlowAccount[];
}

export interface IncomeStatementLine {
  kind: "income" | "expense";
  /** null = movements without a category. */
  category_id: string | null;
  currency: string;
  total: number;
  count: number;
}

export interface IncomeStatementTotals {
  currency: string;
  income: number;
  expense: number;
  adjustments: number;
  result: number;
}

export interface IncomeStatement {
  lines: IncomeStatementLine[];
  totals: IncomeStatementTotals[];
}

export interface BudgetMonth {
  month: number;
  budget: number;
  actual: number;
}

export interface BudgetRow {
  category_id: string;
  kind: "income" | "expense";
  months: BudgetMonth[];
}

export interface BudgetVsActual {
  /** null while finance is not set up. */
  currency: string | null;
  rows: BudgetRow[];
}

export interface PettyCashSummary {
  currency: string;
  float_amount: number | null;
  balance: number;
  spent: number;
  replenished: number;
  by_category: { category_id: string | null; total: number; count: number }[];
  cash_counts: { counted_on: string; expected: number; counted: number; difference: number }[];
}

export type FinBillStatus = "open" | "paid" | "voided";

/** A supplier's invoice, owed until it is paid (the expense enters the ledger then). */
export interface FinBill {
  id: string;
  residential_id: string;
  payee_id: string;
  category_id: string;
  currency: string;
  amount: number;
  issued_on: string;
  due_on: string;
  reference: string | null;
  description: string;
  notes: string | null;
  status: FinBillStatus;
  paid_on: string | null;
  paid_transaction_id: string | null;
  void_reason: string | null;
  /** Set when the bill was generated from a recurring template. */
  recurring_id: string | null;
  /** First day of the month a generated bill belongs to. */
  period: string | null;
  created_at: string;
}

export interface NewFinBill {
  residentialId: string;
  payeeId: string;
  categoryId: string;
  amount: number;
  issuedOn: string;
  dueOn: string;
  reference?: string;
  description?: string;
  notes?: string;
}

export interface PayBillInput {
  billId: string;
  accountId: string;
  paidOn: string;
  paymentMethod?: FinPaymentMethod | null;
  reference?: string;
}

/** A monthly template that generates a pending bill each month. */
export interface FinRecurring {
  id: string;
  residential_id: string;
  payee_id: string;
  category_id: string;
  amount: number;
  description: string;
  day_of_month: number;
  start_on: string;
  end_on: string | null;
  is_active: boolean;
  created_at: string;
}

export interface RecurringInput {
  payeeId: string;
  categoryId: string;
  amount: number;
  description: string;
  dayOfMonth: number;
  startOn: string;
  endOn: string | null;
  isActive?: boolean;
}

export interface GenerateRecurringResult {
  created: number;
  /** Templates left out because their supplier or category is inactive. */
  skipped: number;
}

export interface FinBillsSummary {
  active: boolean;
  currency?: string;
  today?: string;
  open_count?: number;
  open_total?: number;
  overdue_count?: number;
  overdue_total?: number;
  due_week_count?: number;
  due_week_total?: number;
}

/** One month in the close screen. */
export interface PeriodRow {
  /** First day of the month (ISO). */
  period: string;
  closed: boolean;
  closed_at: string | null;
  closed_by: string | null;
  income: number;
  expense: number;
  movements: number;
  /** Pending bills due in this month. */
  open_bills: number;
}

export interface PeriodsOverview {
  active: boolean;
  currency?: string;
  current_month?: string;
  months?: PeriodRow[];
}

export interface MonthMovement {
  id: string;
  occurred_on: string;
  created_at: string;
  kind: FinKind;
  direction: FinDirection;
  amount: number;
  description: string;
  reference: string | null;
  category_id: string | null;
  is_replenishment: boolean;
  account_name: string;
}

export interface ApprovalRow {
  id: string;
  status: "pending" | "approved" | "rejected" | "cancelled" | "paid";
  amount: number;
  occurred_on: string | null;
  category_id: string | null;
  payee_id: string | null;
  description: string;
  reference: string | null;
  bill_id: string | null;
  created_at: string;
  decided_at: string | null;
  decision_reason: string | null;
  requested_by: string | null;
  account_name: string | null;
  category_name: string | null;
  category_key: string | null;
  payee_name: string | null;
  requested_by_name: string | null;
  decided_by_name: string | null;
  /** Approvals this request needs, whether the current user already voted, and the votes so far. */
  needed: number;
  voted: boolean;
  votes: { name: string | null; approve: boolean; comment: string | null; at: string }[];
}

export interface ApprovalList {
  /** Expenses above this wait for approval; null = approvals are off. */
  threshold: number | null;
  /** Approvals each request needs. */
  required: number;
  rows: ApprovalRow[];
}

export interface PeriodEvent {
  id: string;
  period: string;
  action: "closed" | "reopened";
  reason: string | null;
  user_name: string | null;
  created_at: string;
}

export interface FinOverview {
  active: boolean;
  month_start?: string;
  currencies?: { currency: string; balance: number; month_income: number; month_expense: number }[];
}

/** A finance row of audit_logs, with the actor's name. */
export interface AuditRow {
  id: string;
  table_name: string;
  action: "INSERT" | "UPDATE" | "DELETE";
  created_at: string;
  actor_name: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  period_reason: string | null;
  vote: { approve: boolean; comment: string | null } | null;
}

export interface AuditPage {
  /** Account, category and supplier names by id. */
  names: Record<string, string>;
  rows: AuditRow[];
}
