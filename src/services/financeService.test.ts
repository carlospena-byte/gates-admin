import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRpc = vi.fn();
const mockFrom = vi.fn();

vi.mock("@/lib/supabaseClient", () => ({
  requireSupabase: () => ({ rpc: mockRpc, from: mockFrom }),
}));

const { financeService } = await import("./financeService");

describe("financeService", () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockFrom.mockReset();
  });

  it("creates a transfer through the RPC with trimmed note and replenishment flag", async () => {
    mockRpc.mockResolvedValue({ data: "group-1", error: null });

    const result = await financeService.createTransfer({
      fromAccountId: "a",
      toAccountId: "b",
      amount: 200,
      date: "2026-02-01",
      note: "  reposición ",
      isReplenishment: true,
    });

    expect(result).toEqual({ success: true, data: "group-1" });
    expect(mockRpc).toHaveBeenCalledWith("fin_create_transfer", {
      _from_account: "a",
      _to_account: "b",
      _amount: 200,
      _date: "2026-02-01",
      _note: "reposición",
      _is_replenishment: true,
    });
  });

  it("loads the change history of an account through the RPC", async () => {
    const events = [{ id: "e1", at: "2026-12-17T23:30:00Z", action: "created", actor_id: "u", actor_name: "Ana", changes: [] }];
    mockRpc.mockResolvedValue({ data: events, error: null });

    const result = await financeService.getAccountHistory("acc-1");

    expect(result).toEqual({ success: true, data: events });
    expect(mockRpc).toHaveBeenCalledWith("fin_account_history", { _account_id: "acc-1" });
  });

  it("records an expense through the RPC with trimmed text and null for blanks", async () => {
    mockRpc.mockResolvedValue({ data: "tx-1", error: null });

    const result = await financeService.recordExpense({
      accountId: "a",
      amount: 25.5,
      date: "2026-12-18",
      categoryId: "c",
      payeeId: null,
      description: "  Gasolina ",
      reference: "   ",
      paymentMethod: "cash",
    });

    expect(result).toEqual({ success: true, data: "tx-1" });
    expect(mockRpc).toHaveBeenCalledWith("fin_record_expense", {
      _account_id: "a",
      _amount: 25.5,
      _date: "2026-12-18",
      _category_id: "c",
      _payee_id: null,
      _description: "Gasolina",
      _reference: null,
      _payment_method: "cash",
    });
  });

  it("lists expenses with optional filters as nulls", async () => {
    mockRpc.mockResolvedValue({ data: { rows: [], totals: [] }, error: null });
    await financeService.listExpenses("res", { from: "2026-12-01", to: "2026-12-31", categoryId: "c" });
    expect(mockRpc).toHaveBeenCalledWith("fin_expense_list", {
      _residential_id: "res",
      _from: "2026-12-01",
      _to: "2026-12-31",
      _account_id: null,
      _category_id: "c",
      _payee_id: null,
      _search: null,
      _search_category_ids: null,
      _limit: 25,
      _offset: 0,
    });
  });

  it("passes the page, the search and the matching categories to the server", async () => {
    mockRpc.mockResolvedValue({ data: { rows: [], total_rows: 0, totals: [], by_day: [], by_category: [] }, error: null });
    await financeService.listExpenses("res", { from: "2026-12-01", to: "2026-12-31", search: "  gasolina ", searchCategoryIds: ["c1"], limit: 25, offset: 50 });
    expect(mockRpc).toHaveBeenCalledWith(
      "fin_expense_list",
      expect.objectContaining({ _search: "gasolina", _search_category_ids: ["c1"], _limit: 25, _offset: 50 }),
    );
  });

  it("records a cash count and passes the adjust flag", async () => {
    mockRpc.mockResolvedValue({ data: { difference: -11.64 }, error: null });
    await financeService.recordCashCount({ accountId: "a", countedAmount: 50, countedOn: "2026-12-18", notes: " ok ", adjust: true });
    expect(mockRpc).toHaveBeenCalledWith("fin_record_cash_count", {
      _account_id: "a",
      _counted_amount: 50,
      _counted_on: "2026-12-18",
      _notes: "ok",
      _adjust: true,
    });
  });

  it("refuses a receipt that is too large or of a disallowed type before touching storage", async () => {
    const big = new File([new Uint8Array(11 * 1024 * 1024)], "big.pdf", { type: "application/pdf" });
    const tooBig = await financeService.uploadReceipt({ residentialId: "r", transactionId: "t", file: big });
    expect(tooBig.success).toBe(false);

    const exe = new File(["x"], "virus.exe", { type: "application/x-msdownload" });
    const badType = await financeService.uploadReceipt({ residentialId: "r", transactionId: "t", file: exe });
    expect(badType.success).toBe(false);
    if (!badType.success) expect(badType.error.message).toContain("receipt type not allowed");
  });

  it("sends a null note when it is blank", async () => {
    mockRpc.mockResolvedValue({ data: "g", error: null });
    await financeService.createTransfer({ fromAccountId: "a", toAccountId: "b", amount: 1, date: "2026-02-01", note: "   " });
    expect(mockRpc.mock.calls[0][1]).toMatchObject({ _note: null, _is_replenishment: false });
  });

  it("turns an RPC error into a failed result that keeps the database message", async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: "accounts have different currencies" } });

    const result = await financeService.createTransfer({ fromAccountId: "a", toAccountId: "b", amount: 1, date: "2026-02-01" });

    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.message).toContain("accounts have different currencies");
  });

  it("returns null settings while finance is not activated", async () => {
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      maybeSingle: vi.fn(() => Promise.resolve({ data: null, error: null })),
    };
    mockFrom.mockReturnValue(chain);

    const result = await financeService.getSettings("res-1");

    expect(result).toEqual({ success: true, data: null });
    expect(mockFrom).toHaveBeenCalledWith("fin_settings");
    expect(chain.eq).toHaveBeenCalledWith("residential_id", "res-1");
  });

  it("voids a movement with its reason", async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    await financeService.voidTransaction("tx-1", "captura errónea");
    expect(mockRpc).toHaveBeenCalledWith("fin_void_transaction", { _transaction_id: "tx-1", _reason: "captura errónea" });
  });
});
