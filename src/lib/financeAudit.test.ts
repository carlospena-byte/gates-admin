import { describe, expect, it } from "vitest";
import { describeAudit } from "@/lib/financeAudit";
import type { AuditRow } from "@/types/finance.types";

const format = {
  money: (n: number) => `$${n}`,
  yes: "Yes",
  no: "No",
  none: "—",
};
const names = { a1: "Bank", c1: "Repairs" };
const row = (over: Partial<AuditRow>): AuditRow => ({
  id: "1",
  table_name: "fin_transactions",
  action: "INSERT",
  created_at: "2026-12-21T10:00:00Z",
  actor_name: "Ana",
  old_data: null,
  new_data: null,
  period_reason: null,
  vote: null,
  ...over,
});

describe("describeAudit", () => {
  it("describes a new expense with its account and category", () => {
    const entry = describeAudit(
      row({
        new_data: {
          kind: "expense",
          amount: 50,
          description: "Pump",
          account_id: "a1",
          category_id: "c1",
        },
      }),
      names,
      format,
    );
    expect(entry.titleKey).toBe("finance.log.movement.expense");
    expect(entry.details).toEqual(["Pump", "Bank", "Repairs"]);
    expect(entry.amount).toBe(50);
    expect(entry.changes).toEqual([]);
  });

  it("shows a void with its reason", () => {
    const entry = describeAudit(
      row({
        action: "UPDATE",
        old_data: { status: "posted", amount: 5 },
        new_data: { status: "voided", amount: 5, void_reason: "duplicate" },
      }),
      names,
      format,
    );
    expect(entry.titleKey).toBe("finance.log.movement.voided");
    expect(entry.note).toBe("duplicate");
  });

  it("lists what an edit changed", () => {
    const entry = describeAudit(
      row({
        table_name: "fin_accounts",
        action: "UPDATE",
        old_data: { name: "Box", max_expense: 50, is_active: true },
        new_data: { name: "Box", max_expense: 80, is_active: false },
      }),
      names,
      format,
    );
    expect(entry.changes).toEqual([
      { labelKey: "finance.log.field.active", from: "Yes", to: "No" },
      { labelKey: "finance.account.maxExpense", from: "$50", to: "$80" },
    ]);
  });

  it("tells a vote apart from the status change", () => {
    const data = { status: "pending", amount: 300 };
    const entry = describeAudit(
      row({
        table_name: "fin_approvals",
        action: "UPDATE",
        old_data: data,
        new_data: data,
        vote: { approve: true, comment: "ok" },
      }),
      names,
      format,
    );
    expect(entry.titleKey).toBe("finance.log.approval.voteYes");
    expect(entry.note).toBe("ok");
  });
});
