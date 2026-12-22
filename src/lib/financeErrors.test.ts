import { describe, expect, it } from "vitest";
import { financeErrorMessage } from "@/lib/financeErrors";
import type { MessageKey } from "@/i18n/messages";

const t = (key: MessageKey) => `T:${key}`;

describe("financeErrorMessage", () => {
  it("translates known database errors, even wrapped in a service prefix", () => {
    expect(financeErrorMessage("Failed to create transfer: accounts have different currencies", t)).toBe(
      "T:finance.error.currencyMismatch",
    );
    expect(financeErrorMessage("movement date is before the account opening date (2026-01-01)", t)).toBe(
      "T:finance.error.beforeOpening",
    );
    expect(financeErrorMessage('duplicate key value violates unique constraint "fin_accounts_residential_id_name_key"', t)).toBe(
      "T:finance.error.duplicateName",
    );
  });

  it("translates the overdraft guards", () => {
    expect(financeErrorMessage("Failed to create transfer: insufficient funds in the source account", t)).toBe(
      "T:finance.error.insufficientFunds",
    );
    expect(financeErrorMessage("voiding would leave an account with a negative balance", t)).toBe(
      "T:finance.error.voidOverdraw",
    );
  });

  it("translates the phase 2 rules", () => {
    expect(financeErrorMessage("amount exceeds the petty cash limit per expense (50.00)", t)).toBe("T:finance.error.pettyLimit");
    expect(financeErrorMessage("invalid expense category", t)).toBe("T:finance.error.categoryInvalid");
    expect(financeErrorMessage("system categories cannot be renamed", t)).toBe("T:finance.error.systemCategory");
    expect(financeErrorMessage("a cash count adjustment cannot be voided", t)).toBe("T:finance.error.countAdjustment");
  });

  it("leaves unknown messages untouched so the cause is never hidden", () => {
    expect(financeErrorMessage("connection reset", t)).toBe("connection reset");
  });
});
