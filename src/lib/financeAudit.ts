/** Turns audit_logs rows of the finance tables into readable log entries. */

import type { MessageKey } from "@/i18n/messages";
import type { AuditRow } from "@/types/finance.types";

export const AUDIT_MODULES = [
  "movements",
  "accounts",
  "bills",
  "approvals",
  "catalog",
  "settings",
  "periods",
] as const;
export type AuditModule = (typeof AUDIT_MODULES)[number];

export interface AuditChange {
  labelKey: MessageKey;
  from: string;
  to: string;
}

export interface AuditEntry {
  titleKey: MessageKey;
  /** What it was about: description or name, account, category, month. */
  details: string[];
  amount: number | null;
  /** Void/reopen reason or vote comment. */
  note: string | null;
  changes: AuditChange[];
}

/** Fields worth showing as "before → after" when a record is edited. */
const FIELDS: Record<string, MessageKey> = {
  name: "finance.log.field.name",
  amount: "finance.log.field.amount",
  description: "finance.log.field.description",
  reference: "finance.log.field.reference",
  is_active: "finance.log.field.active",
  max_expense: "finance.account.maxExpense",
  float_amount: "finance.log.field.float",
  bank_name: "finance.log.field.bank",
  account_ref: "finance.log.field.accountNumber",
  bank_account_number: "finance.log.field.accountNumber",
  tax_id: "finance.log.field.taxId",
  phone: "finance.log.field.phone",
  email: "finance.log.field.email",
  due_on: "finance.log.field.dueOn",
  day_of_month: "finance.log.field.day",
  payee_id: "finance.expense.payee",
  category_id: "finance.expense.category",
  default_income_account_id: "finance.log.field.incomeAccount",
  approval_threshold: "finance.log.field.threshold",
  approvals_required: "finance.approvals.requiredInput",
  currency: "finance.log.field.currency",
};

type Data = Record<string, unknown>;

const text = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

function titleKey(row: AuditRow, data: Data, before: Data): MessageKey {
  const { table_name: table, action } = row;
  const statusTo = before.status !== data.status ? data.status : undefined;
  const generic =
    action === "INSERT"
      ? "created"
      : action === "DELETE"
        ? "deleted"
        : "updated";

  switch (table) {
    case "fin_transactions":
      if (statusTo === "voided") return "finance.log.movement.voided";
      if (action !== "INSERT")
        return action === "DELETE"
          ? "finance.log.movement.deleted"
          : "finance.log.movement.updated";
      return `finance.log.movement.${data.kind as "income" | "expense" | "transfer" | "adjustment"}`;
    case "fin_bills":
      if (statusTo === "paid") return "finance.log.bill.paid";
      if (statusTo === "voided") return "finance.log.bill.voided";
      if (statusTo === "open") return "finance.log.bill.reopened";
      return `finance.log.bill.${generic}`;
    case "fin_approvals":
      if (row.vote)
        return row.vote.approve
          ? "finance.log.approval.voteYes"
          : "finance.log.approval.voteNo";
      if (action === "INSERT") return "finance.log.approval.created";
      if (statusTo)
        return `finance.log.approval.${statusTo as "approved" | "rejected" | "cancelled" | "paid"}`;
      return "finance.log.approval.updated";
    case "fin_periods":
      return action === "DELETE"
        ? "finance.log.period.reopened"
        : "finance.log.period.closed";
    case "fin_accounts":
      return `finance.log.account.${generic}`;
    case "fin_cash_counts":
      return `finance.log.count.${generic}`;
    case "fin_recurring_expenses":
      return `finance.log.recurring.${generic}`;
    case "fin_payees":
      return `finance.log.payee.${generic}`;
    case "fin_categories":
      return `finance.log.category.${generic}`;
    case "fin_budget_lines":
      return `finance.log.budget.${generic}`;
    case "fin_attachments":
      return `finance.log.attachment.${generic}`;
    default:
      return "finance.log.settings.updated";
  }
}

export function describeAudit(
  row: AuditRow,
  names: Record<string, string>,
  format: {
    money: (n: number) => string;
    yes: string;
    no: string;
    none: string;
  },
): AuditEntry {
  const data: Data = row.new_data ?? row.old_data ?? {};
  const before: Data = row.old_data ?? data;
  const key = titleKey(row, data, before);

  const named = (id: unknown) =>
    typeof id === "string" ? (names[id] ?? "") : "";
  const month = text(data.period).slice(0, 7);
  const details = [
    text(data.name) || text(data.description) || text(data.file_name),
    named(data.account_id),
    named(data.category_id),
    named(data.payee_id),
    month,
  ].filter(Boolean);

  const show = (field: string, value: unknown): string => {
    if (value === null || value === undefined || value === "")
      return format.none;
    if (typeof value === "boolean") return value ? format.yes : format.no;
    if (field.endsWith("_id")) return named(value) || format.none;
    if (
      ["amount", "max_expense", "float_amount", "approval_threshold"].includes(
        field,
      )
    ) {
      return format.money(Number(value));
    }
    return String(value);
  };
  const edited =
    row.action === "UPDATE" && !row.vote && before.status === data.status;
  const changes = edited
    ? Object.entries(FIELDS)
        .filter(([field]) => field in data && before[field] !== data[field])
        .map(([field, labelKey]) => ({
          labelKey,
          from: show(field, before[field]),
          to: show(field, data[field]),
        }))
    : [];

  const amount = data.counted_amount ?? data.amount;
  const note =
    row.vote?.comment ??
    row.period_reason ??
    (key.endsWith(".voided")
      ? text(data.void_reason)
      : text(data.decision_reason) && key.endsWith(".rejected")
        ? text(data.decision_reason)
        : "");

  return {
    titleKey: key,
    details,
    amount: amount === undefined || amount === null ? null : Number(amount),
    note: note || null,
    changes,
  };
}
