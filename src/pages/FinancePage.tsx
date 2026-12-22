/**
 * Finance — the community's accounts: balances, a statement per account and
 * transfers between accounts. Payments recorded in Billing land here as income
 * (see the billing mirror in the finance migration). Owner, admin and treasurer
 * operate it; the board reads it and approves expenses over the limit.
 */

import {
  IconArrowsExchange,
  IconPlus,
  IconReceipt2,
  IconRefresh,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AppSidebar } from "@/components/AppSidebar";
import {
  AccountDialog,
  type AccountFormValues,
} from "@/components/finance/AccountDialog";
import { ApprovalsTab } from "@/components/finance/ApprovalsTab";
import { AuditTab } from "@/components/finance/AuditTab";
import {
  RequestApprovalDialog,
  type ApprovalRequest,
} from "@/components/finance/RequestApprovalDialog";
import { AccountStatementSheet } from "@/components/finance/AccountStatementSheet";
import { CashCountDialog } from "@/components/finance/CashCountDialog";
import { CategoriesTab } from "@/components/finance/CategoriesTab";
import {
  ExpenseDialog,
  type ExpenseSubmission,
} from "@/components/finance/ExpenseDialog";
import { FinanceSummary } from "@/components/finance/FinanceSummary";
import {
  ExpensesTab,
  type ExpensesPreset,
} from "@/components/finance/ExpensesTab";
import { PayeeDialog } from "@/components/finance/PayeeDialog";
import { toPayeeColumns, type PayeeFormValues } from "@/lib/payeeForm";
import { PeriodsTab } from "@/components/finance/PeriodsTab";
import { BillsTab } from "@/components/finance/BillsTab";
import { BudgetTab } from "@/components/finance/BudgetTab";
import {
  ReportsTab,
  type ReportsPreset,
} from "@/components/finance/ReportsTab";
import { PayeesImportDialog } from "@/components/finance/PayeesImportDialog";
import type { PayeeImportRow } from "@/lib/payeeImport";
import { PayeesTab } from "@/components/finance/PayeesTab";
import { PettyCashTab } from "@/components/finance/PettyCashTab";
import { TransferDialog } from "@/components/finance/TransferDialog";
import { Spinner } from "@/components/LoadingStates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useCategoryLabel } from "@/hooks/useCategoryLabel";
import { useFinanceAccounts } from "@/hooks/useFinanceAccounts";
import { useFinanceCatalogs } from "@/hooks/useFinanceCatalogs";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { navigateTo, type RouteType } from "@/config/routes";
import { financeErrorMessage } from "@/lib/financeErrors";
import { DEFAULT_CURRENCY, formatMoney } from "@/lib/money";
import { authService, financeService } from "@/services";
import { canManageFinance } from "@/state/useAccess";
import { useSession } from "@/state/useSession";
import type { ResidentialRole } from "@/types/database.types";
import type {
  ApprovalList,
  ApprovalRow,
  FinAccount,
  FinAccountType,
  FinCategory,
  FinPayee,
  NewCashCount,
  NewTransfer,
} from "@/types/finance.types";

const APPROVAL_TABLES = ["fin_approvals"] as const;

/**
 * The Finance sections, one sidebar entry (route) per group; the first tab of a
 * group is its landing one.
 */
const FINANCE_GROUPS: {
  route: RouteType;
  titleKey: MessageKey;
  descriptionKey: MessageKey;
  tabs: [string, MessageKey][];
}[] = [
  {
    route: "finance",
    titleKey: "appSidebar.nav.financeAccounts",
    descriptionKey: "finance.page.description",
    tabs: [
      ["accounts", "finance.tab.balances"],
      ["petty", "finance.tab.petty"],
    ],
  },
  {
    route: "financeSpending",
    titleKey: "appSidebar.nav.financeSpending",
    descriptionKey: "finance.page.spending",
    tabs: [
      ["expenses", "finance.tab.spent"],
      ["bills", "finance.tab.bills"],
      ["approvals", "finance.tab.approvals"],
    ],
  },
  {
    route: "financeReports",
    titleKey: "appSidebar.nav.financeReports",
    descriptionKey: "finance.page.reports",
    tabs: [
      ["reports", "finance.tab.summary"],
      ["budget", "finance.tab.budget"],
    ],
  },
  {
    route: "financeControl",
    titleKey: "appSidebar.nav.financeControl",
    descriptionKey: "finance.page.control",
    tabs: [
      ["periods", "finance.tab.periods"],
      ["log", "finance.tab.log"],
    ],
  },
  {
    route: "financeCatalogs",
    titleKey: "appSidebar.nav.financeCatalogs",
    descriptionKey: "finance.page.catalogs",
    tabs: [
      ["payees", "finance.tab.payees"],
      ["categories", "finance.tab.categories"],
    ],
  },
];

const groupOfTab = (tab: string) =>
  FINANCE_GROUPS.find((g) => g.tabs.some(([value]) => value === tab)) ??
  FINANCE_GROUPS[0];

const landingTab = (route: RouteType) =>
  route === "financeApprovals"
    ? "approvals"
    : (FINANCE_GROUPS.find((g) => g.route === route) ?? FINANCE_GROUPS[0])
        .tabs[0][0];

export function FinancePage({
  residentialId,
  role,
  route,
}: {
  residentialId: string;
  role: ResidentialRole;
  route: RouteType;
}) {
  const { t } = useI18n();
  const { session } = useSession();
  const canManage = canManageFinance(role);
  const isOwner = role === "owner";
  const canApprove = isOwner || role === "board";
  const {
    settings,
    accounts,
    billingAccounts,
    isActive,
    isLoading,
    error,
    reload,
  } = useFinanceAccounts(residentialId);

  const {
    categories,
    payees,
    members,
    countryCode,
    error: catalogError,
    reload: reloadCatalogs,
  } = useFinanceCatalogs(residentialId, isActive, canManage);
  const categoryLabel = useCategoryLabel();
  const [tab, setTab] = useState(() => landingTab(route));
  const [shownRoute, setShownRoute] = useState(route);
  const [approvals, setApprovals] = useState<ApprovalList | null>(null);
  const [approvalsKey, setApprovalsKey] = useState(0);
  // Reports have their own totals, so the summary above them folds to one line until asked for.
  const [reportsPreset, setReportsPreset] = useState<ReportsPreset | null>(
    null,
  );
  const [expensesPreset, setExpensesPreset] = useState<ExpensesPreset | null>(
    null,
  );
  // A filter sent from Reports only applies to the visit it was sent for.
  const activeGroup = groupOfTab(tab);
  const isMoney = activeGroup.route === "finance";
  const changeTab = (next: string) => {
    setTab(next);
    if (next !== "expenses") setExpensesPreset(null);
    if (next !== "reports") setReportsPreset(null);
    // Keep the sidebar (and the URL) on the section being shown.
    const target =
      next === "approvals" ? "financeApprovals" : groupOfTab(next).route;
    if (target !== route) navigateTo(target);
  };
  // The sidebar, the bell or "back" moved to another section.
  if (route !== shownRoute) {
    setShownRoute(route);
    if (route === "financeApprovals" || groupOfTab(tab).route !== route) {
      setTab(landingTab(route));
      setExpensesPreset(null);
      setReportsPreset(null);
    }
  }
  const [refreshKey, setRefreshKey] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [accountDialog, setAccountDialog] = useState<{
    open: boolean;
    account: FinAccount | null;
    defaultType?: FinAccountType;
  }>({
    open: false,
    account: null,
  });
  const [transferState, setTransferState] = useState<{
    open: boolean;
    fromId: string | null;
    toId: string | null;
    amount: number | null;
    replenishment: boolean;
  }>({
    open: false,
    fromId: null,
    toId: null,
    amount: null,
    replenishment: false,
  });
  const [expenseDialog, setExpenseDialog] = useState<{
    open: boolean;
    accountId: string | null;
  }>({ open: false, accountId: null });
  const [payingApproval, setPayingApproval] = useState<ApprovalRow | null>(
    null,
  );
  const [requestDialog, setRequestDialog] = useState<{
    open: boolean;
    initial: Partial<ApprovalRequest> | null;
  }>({ open: false, initial: null });
  const [payeesImportOpen, setPayeesImportOpen] = useState(false);
  const [payeeDialog, setPayeeDialog] = useState<{
    open: boolean;
    payee: FinPayee | null;
  }>({ open: false, payee: null });
  const [countAccount, setCountAccount] = useState<FinAccount | null>(null);
  const [statementAccountId, setStatementAccountId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  useEffect(() => {
    if (catalogError) toast.error(catalogError);
  }, [catalogError]);

  useEffect(() => {
    if (!isActive) return;
    let stale = false;
    void financeService.listApprovals(residentialId).then((result) => {
      if (!stale && result.success) setApprovals(result.data);
    });
    return () => {
      stale = true;
    };
  }, [residentialId, isActive, refreshKey, approvalsKey]);
  // Requests and votes from other people show up without reloading.
  useLiveRefresh(isActive ? residentialId : undefined, APPROVAL_TABLES, () =>
    setApprovalsKey((n) => n + 1),
  );
  const pendingApprovals =
    approvals?.rows.filter((r) => r.status === "pending").length ?? 0;

  const currency = settings?.currency ?? DEFAULT_CURRENCY;
  const defaultAccountId = settings?.default_income_account_id ?? null;
  const defaultAccount =
    accounts.find((a) => a.id === defaultAccountId) ?? null;
  const visibleAccounts = useMemo(
    () => (showInactive ? accounts : accounts.filter((a) => a.is_active)),
    [accounts, showInactive],
  );
  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.is_active),
    [accounts],
  );
  const statementAccount =
    accounts.find((a) => a.id === statementAccountId) ?? null;

  const run = useCallback(
    async <T,>(
      action: () => Promise<
        | { success: true; data: T }
        | { success: false; error: { message: string } }
      >,
    ) => {
      setIsSubmitting(true);
      const result = await action();
      setIsSubmitting(false);
      if (!result.success) {
        toast.error(financeErrorMessage(result.error.message, t));
        return null;
      }
      return { data: result.data };
    },
    [t],
  );

  const handleActivate = async () => {
    const done = await run(() =>
      financeService.initialize(residentialId, DEFAULT_CURRENCY),
    );
    if (!done) return;
    toast.success(t("finance.setup.activated"));
    await reload();
    setAccountDialog({ open: true, account: null });
  };

  const handleSaveAccount = async (
    values: AccountFormValues,
  ): Promise<boolean> => {
    const existing = accountDialog.account;
    let accountId = existing?.id ?? null;

    if (existing) {
      const done = await run(() =>
        financeService.updateAccount(existing.id, {
          name: values.name,
          type: values.type,
          bank_name: values.bankName || null,
          account_ref: values.accountRef || null,
          opening_balance: values.openingBalance,
          opening_date: values.openingDate,
          is_active: values.isActive,
          float_amount: values.floatAmount,
          max_expense: values.maxExpense,
          custodian_user_id: values.custodianId,
        }),
      );
      if (!done) return false;
    } else {
      const created = await run(() =>
        financeService.createAccount({
          residential_id: residentialId,
          name: values.name,
          type: values.type,
          currency,
          bank_name: values.bankName || null,
          account_ref: values.accountRef || null,
          opening_balance: values.openingBalance,
          opening_date: values.openingDate,
          float_amount: values.floatAmount,
          max_expense: values.maxExpense,
          custodian_user_id: values.custodianId,
        }),
      );
      if (!created) return false;
      accountId = created.data.id;
    }

    // The default billing account is a setting, not an account column.
    if (accountId && values.isBilling && defaultAccountId !== accountId) {
      if (
        !(await run(() =>
          financeService.setDefaultIncomeAccount(residentialId, accountId),
        ))
      )
        return false;
    } else if (
      accountId &&
      !values.isBilling &&
      defaultAccountId === accountId
    ) {
      if (
        !(await run(() =>
          financeService.setDefaultIncomeAccount(residentialId, null),
        ))
      )
        return false;
    }

    toast.success(
      t(existing ? "finance.account.saved" : "finance.account.created"),
    );
    await reload();
    return true;
  };

  const handleSetBilling = async (accountId: string) => {
    const done = await run(() =>
      financeService.setDefaultIncomeAccount(residentialId, accountId),
    );
    if (!done) return;
    const name = accounts.find((a) => a.id === accountId)?.name ?? "";
    toast.success(t("finance.summary.billing.done", { name }));
    await reload();
  };

  const handleTransfer = async (transfer: NewTransfer): Promise<boolean> => {
    const done = await run(() => financeService.createTransfer(transfer));
    if (!done) return false;
    toast.success(
      t(
        transfer.isReplenishment
          ? "finance.petty.replenished"
          : "finance.transfer.done",
      ),
    );
    await reload();
    setRefreshKey((n) => n + 1);
    return true;
  };

  const openTransfer = (fromId: string | null) =>
    setTransferState({
      open: true,
      fromId,
      toId: null,
      amount: null,
      replenishment: false,
    });

  /** Petty-cash top-up: from the billing account (or the richest other account) up to the float. */
  const openReplenish = (account: FinAccount) => {
    const sources = activeAccounts.filter(
      (a) =>
        a.id !== account.id &&
        a.currency === account.currency &&
        a.type !== "petty_cash",
    );
    const source =
      sources.find((a) => a.id === defaultAccountId) ??
      [...sources].sort((a, b) => b.balance - a.balance)[0];
    const missing = Math.max(0, (account.float_amount ?? 0) - account.balance);
    setTransferState({
      open: true,
      fromId: source?.id ?? null,
      toId: account.id,
      amount: missing > 0 ? missing : null,
      replenishment: true,
    });
  };

  const openExpense = (accountId: string | null) => {
    setPayingApproval(null);
    setExpenseDialog({ open: true, accountId });
  };
  const openRequest = (initial: Partial<ApprovalRequest> | null = null) =>
    setRequestDialog({ open: true, initial });
  // The owner never needs approval.
  const approvalLimit = isOwner ? null : (approvals?.threshold ?? null);

  const handleRequest = async (request: ApprovalRequest): Promise<boolean> => {
    const done = await run(() =>
      financeService.requestApproval({ residentialId, ...request }),
    );
    if (!done) return false;
    toast.success(t("finance.approvals.sent"));
    setApprovalsKey((n) => n + 1);
    return true;
  };

  const handleExpense = async ({
    expense,
    receipts,
  }: ExpenseSubmission): Promise<boolean> => {
    const done = await run(() => financeService.recordExpense(expense));
    if (!done) return false;
    const transactionId = done.data;
    let failed = 0;
    for (const file of receipts) {
      const uploaded = await financeService.uploadReceipt({
        residentialId,
        transactionId,
        file,
      });
      if (!uploaded.success) failed += 1;
    }
    toast.success(t("finance.expense.done"));
    if (failed > 0)
      toast.error(t("finance.expense.receiptsFailed", { count: failed }));
    await reload();
    setRefreshKey((n) => n + 1);
    return true;
  };

  const handleCreatePayee = async (
    values: PayeeFormValues,
  ): Promise<FinPayee | null> => {
    const done = await run(() =>
      financeService.createPayee({
        residential_id: residentialId,
        ...toPayeeColumns(values),
      }),
    );
    if (!done) return null;
    toast.success(t("finance.payee.created"));
    await reloadCatalogs();
    return done.data;
  };

  const handleSavePayee = async (values: PayeeFormValues): Promise<boolean> => {
    const existing = payeeDialog.payee;
    if (!existing) return (await handleCreatePayee(values)) !== null;
    const done = await run(() =>
      financeService.updatePayee(existing.id, {
        ...toPayeeColumns(values),
        is_active: values.isActive,
      }),
    );
    if (!done) return false;
    toast.success(t("finance.payee.saved"));
    await reloadCatalogs();
    return true;
  };

  const handleCreateCategory = async (
    kind: "income" | "expense",
    name: string,
  ): Promise<boolean> => {
    const done = await run(() =>
      financeService.createCategory({
        residential_id: residentialId,
        kind,
        name,
      }),
    );
    if (!done) return false;
    toast.success(t("finance.categories.created"));
    await reloadCatalogs();
    return true;
  };

  const handleRenameCategory = async (
    category: FinCategory,
    name: string,
  ): Promise<boolean> => {
    const done = await run(() =>
      financeService.updateCategory(category.id, { name }),
    );
    if (!done) return false;
    toast.success(t("finance.categories.saved"));
    await reloadCatalogs();
    return true;
  };

  const handleToggleCategory = async (
    category: FinCategory,
    isActiveNext: boolean,
  ): Promise<void> => {
    const done = await run(() =>
      financeService.updateCategory(category.id, { is_active: isActiveNext }),
    );
    if (done) await reloadCatalogs();
  };

  const handleImportPayees = async (
    rows: PayeeImportRow[],
  ): Promise<boolean> => {
    const done = await run(() =>
      financeService.createPayees(
        rows.map((r) => ({
          residential_id: residentialId,
          name: r.name,
          kind: r.kind,
          tax_id: r.tax_id,
          phone: r.phone,
          email: r.email,
          notes: r.notes,
        })),
      ),
    );
    if (!done) return false;
    await reloadCatalogs();
    return true;
  };

  const handleTogglePayee = async (
    payee: FinPayee,
    isActiveNext: boolean,
  ): Promise<void> => {
    const done = await run(() =>
      financeService.updatePayee(payee.id, { is_active: isActiveNext }),
    );
    if (done) await reloadCatalogs();
  };

  const handleDeletePayee = async (payee: FinPayee): Promise<boolean> => {
    const done = await run(() => financeService.deletePayee(payee.id));
    if (!done) return false;
    toast.success(t("finance.payees.deleted"));
    await reloadCatalogs();
    return true;
  };

  const handleDeleteCategory = async (
    category: FinCategory,
  ): Promise<boolean> => {
    const done = await run(() => financeService.deleteCategory(category.id));
    if (!done) return false;
    toast.success(t("finance.categories.deleted"));
    await reloadCatalogs();
    return true;
  };

  const handleCashCount = async (count: NewCashCount): Promise<boolean> => {
    const done = await run(() => financeService.recordCashCount(count));
    if (!done) return false;
    const { difference } = done.data;
    toast.success(
      difference === 0
        ? t("finance.cashCount.doneBalanced")
        : t("finance.cashCount.doneDifference", {
            amount: formatMoney(
              Math.abs(difference),
              countAccount?.currency ?? currency,
            ),
          }),
    );
    await reload();
    setRefreshKey((n) => n + 1);
    return true;
  };

  const onMoneyChanged = () => {
    void reload();
    setRefreshKey((n) => n + 1);
  };

  const expenseAccounts = useMemo(
    () => activeAccounts.filter((a) => a.currency === currency),
    [activeAccounts, currency],
  );
  const activeExpenseCategories = useMemo(
    () => categories.filter((c) => c.kind === "expense" && c.is_active),
    [categories],
  );
  const activePayees = useMemo(
    () => payees.filter((p) => p.is_active),
    [payees],
  );

  return (
    <div className="min-h-screen">
      <AppSidebar
        userEmail={session?.user?.email}
        residentialId={residentialId}
        role={role}
        onSignOut={() => authService.signOut()}
        showUserMenu
      />

      <div className="lg:pl-64">
        <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
          <Card>
            <CardHeader className="flex flex-col gap-5 space-y-0 border-b border-border pb-5 sm:pb-6 xl:flex-row xl:items-center xl:justify-between">
              <div className="min-w-0 space-y-2 xl:max-w-xl">
                <CardTitle>
                  {t(isActive ? activeGroup.titleKey : "finance.page.title")}
                </CardTitle>
                <CardDescription className="text-sm leading-relaxed">
                  {t(
                    isActive
                      ? activeGroup.descriptionKey
                      : "finance.page.description",
                  )}
                </CardDescription>
              </div>
              {isActive && (
                <div className="flex flex-wrap items-center gap-2">
                  {canManage &&
                    (isMoney || activeGroup.route === "financeSpending") && (
                      <Button
                        className="rounded-full"
                        onClick={() => openExpense(null)}
                        disabled={isSubmitting || expenseAccounts.length === 0}
                      >
                        <IconReceipt2 className="mr-1.5 h-4 w-4" />{" "}
                        {t("finance.expenses.new")}
                      </Button>
                    )}
                  {canManage && isMoney && (
                    <Button
                      variant="outline"
                      className="rounded-full"
                      onClick={() => openTransfer(null)}
                      disabled={isSubmitting}
                    >
                      <IconArrowsExchange className="mr-1.5 h-4 w-4" />{" "}
                      {t("finance.accounts.transfer")}
                    </Button>
                  )}
                  {canManage && isMoney && (
                    <Button
                      variant="outline"
                      className="rounded-full"
                      onClick={() =>
                        setAccountDialog({ open: true, account: null })
                      }
                      disabled={isSubmitting}
                    >
                      <IconPlus className="mr-1.5 h-4 w-4" />{" "}
                      {t("finance.accounts.new")}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-10 rounded-full"
                    aria-label={t("common.refresh")}
                    title={t("common.refresh")}
                    onClick={onMoneyChanged}
                    disabled={isLoading}
                  >
                    <IconRefresh
                      className={isLoading ? "h-4 w-4 animate-spin" : "h-4 w-4"}
                    />
                  </Button>
                </div>
              )}
            </CardHeader>

            {isActive && isMoney && (
              <CardContent className="pt-4 sm:pt-6">
                <FinanceSummary
                  accounts={activeAccounts}
                  defaultAccount={defaultAccount}
                  canManage={canManage}
                  isSubmitting={isSubmitting}
                  onSetBilling={(id) => void handleSetBilling(id)}
                  onOpenStatement={setStatementAccountId}
                  onOpenPetty={() => changeTab("petty")}
                />
              </CardContent>
            )}
          </Card>

          {isLoading && !settings ? (
            <div className="flex justify-center py-16">
              <Spinner />
            </div>
          ) : !isActive ? (
            <Card>
              <CardContent className="pt-4 sm:pt-6">
                <EmptyState
                  title={t("finance.setup.title")}
                  description={t("finance.setup.description")}
                  action={
                    canManage ? (
                      <div className="flex flex-col items-center gap-3">
                        <div className="w-48">
                          <Input
                            label={t("finance.setup.currency")}
                            value={DEFAULT_CURRENCY}
                            readOnly
                          />
                        </div>
                        <p className="max-w-sm text-xs text-muted-foreground">
                          {t("finance.setup.currencyHelp")}
                        </p>
                        <Button
                          onClick={() => void handleActivate()}
                          disabled={isSubmitting}
                        >
                          {isSubmitting ? (
                            <Spinner size="sm" />
                          ) : (
                            t("finance.setup.activate")
                          )}
                        </Button>
                      </div>
                    ) : undefined
                  }
                />
              </CardContent>
            </Card>
          ) : (
            <Tabs value={tab} onValueChange={changeTab} className="space-y-4">
              {/* Sections of the sidebar entry being shown. */}
              <TabsList className="gap-2 bg-transparent p-0">
                {activeGroup.tabs.map(([value, labelKey]) => (
                  <TabsTrigger
                    key={value}
                    value={value}
                    className="h-9 border border-input bg-gates-surface px-4 data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
                  >
                    {t(labelKey)}
                    {value === "approvals" && pendingApprovals > 0 && (
                      <Badge variant="warning">{pendingApprovals}</Badge>
                    )}
                  </TabsTrigger>
                ))}
              </TabsList>

              <TabsContent value="log">
                <Card>
                  <CardContent className="pt-4 sm:pt-6">
                    <AuditTab
                      residentialId={residentialId}
                      currency={currency}
                      refreshKey={refreshKey + approvalsKey}
                    />
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="approvals">
                <Card>
                  <CardContent className="pt-4 sm:pt-6">
                    <ApprovalsTab
                      residentialId={residentialId}
                      currency={currency}
                      data={approvals}
                      userId={session?.user?.id}
                      isOwner={isOwner}
                      canApprove={canApprove}
                      canManage={canManage}
                      onRequest={() => openRequest()}
                      onPay={(approval) => {
                        setPayingApproval(approval);
                        setExpenseDialog({ open: true, accountId: null });
                      }}
                      onChanged={() => {
                        setApprovalsKey((n) => n + 1);
                        onMoneyChanged();
                      }}
                    />
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="accounts">
                <Card>
                  <CardContent className="space-y-5 pt-4 sm:pt-6">
                    <div className="flex justify-end">
                      <label className="flex items-center gap-2 text-sm text-muted-foreground">
                        {t("finance.accounts.showInactive")}
                        <Switch
                          checked={showInactive}
                          onCheckedChange={setShowInactive}
                          aria-label={t("finance.accounts.showInactive")}
                        />
                      </label>
                    </div>
                    {visibleAccounts.length === 0 ? (
                      <EmptyState
                        title={t("finance.accounts.empty.title")}
                        description={t("finance.accounts.empty.description")}
                        action={
                          canManage ? (
                            <Button
                              onClick={() =>
                                setAccountDialog({
                                  open: true,
                                  account: null,
                                })
                              }
                            >
                              <IconPlus className="mr-1 h-4 w-4" />{" "}
                              {t("finance.accounts.new")}
                            </Button>
                          ) : undefined
                        }
                      />
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>{t("common.name")}</TableHead>
                            <TableHead>{t("common.type")}</TableHead>
                            <TableHead className="text-right">
                              {t("finance.accounts.col.opening")}
                            </TableHead>
                            <TableHead className="text-right">
                              {t("finance.accounts.col.balance")}
                            </TableHead>
                            <TableHead className="text-right">
                              {t("common.actions")}
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {visibleAccounts.map((account) => (
                            <TableRow
                              key={account.id}
                              className={
                                account.is_active ? undefined : "opacity-60"
                              }
                            >
                              <TableCell>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-medium">
                                    {account.name}
                                  </span>
                                  {account.id === defaultAccountId && (
                                    <Badge variant="info">
                                      {t("finance.accounts.billingBadge")}
                                    </Badge>
                                  )}
                                  {!account.is_active && (
                                    <Badge variant="secondary">
                                      {t("common.inactive")}
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-xs text-muted-foreground">
                                  {[account.bank_name, account.account_ref]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              </TableCell>
                              <TableCell>
                                {t(`finance.accountType.${account.type}`)}
                              </TableCell>
                              <TableCell className="text-right text-muted-foreground">
                                {formatMoney(
                                  account.opening_balance,
                                  account.currency,
                                )}
                                <span className="block text-xs">
                                  {account.opening_date}
                                </span>
                              </TableCell>
                              <TableCell className="text-right text-base font-semibold">
                                {formatMoney(account.balance, account.currency)}
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="flex flex-wrap justify-end gap-1">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      setStatementAccountId(account.id)
                                    }
                                  >
                                    {t("finance.accounts.statement")}
                                  </Button>
                                  {canManage && account.is_active && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => openTransfer(account.id)}
                                    >
                                      {t("finance.accounts.transfer")}
                                    </Button>
                                  )}
                                  {canManage && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() =>
                                        setAccountDialog({
                                          open: true,
                                          account,
                                        })
                                      }
                                    >
                                      {t("common.edit")}
                                    </Button>
                                  )}
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="expenses">
                <Card>
                  <CardContent className="pt-4 sm:pt-6">
                    <ExpensesTab
                      residentialId={residentialId}
                      accounts={accounts}
                      categories={categories}
                      payees={payees}
                      canManage={canManage}
                      preset={expensesPreset}
                      refreshKey={refreshKey}
                      onNewExpense={() => openExpense(null)}
                      hideNewButton
                      onChanged={onMoneyChanged}
                    />
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="bills">
                <Card>
                  <CardContent className="pt-4 sm:pt-6">
                    <BillsTab
                      residentialId={residentialId}
                      currency={currency}
                      accounts={accounts}
                      categories={activeExpenseCategories}
                      payees={payees}
                      canManage={canManage}
                      approvalLimit={approvalLimit}
                      approvals={approvals?.rows ?? []}
                      refreshKey={refreshKey}
                      onChanged={onMoneyChanged}
                    />
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="petty">
                <PettyCashTab
                  residentialId={residentialId}
                  accounts={accounts}
                  categories={categories}
                  payees={payees}
                  members={members}
                  canManage={canManage}
                  refreshKey={refreshKey}
                  onCreate={() =>
                    setAccountDialog({
                      open: true,
                      account: null,
                      defaultType: "petty_cash",
                    })
                  }
                  onEdit={(account) =>
                    setAccountDialog({ open: true, account })
                  }
                  onNewExpense={(accountId) => openExpense(accountId)}
                  onReplenish={openReplenish}
                  onCount={setCountAccount}
                  onChanged={onMoneyChanged}
                />
              </TabsContent>

              <TabsContent value="reports">
                <Card>
                  <CardContent className="pt-4 sm:pt-6">
                    <ReportsTab
                      residentialId={residentialId}
                      currency={currency}
                      accounts={accounts}
                      categories={categories}
                      preset={reportsPreset}
                      onOpenExpenses={(categoryId, from, to) => {
                        setExpensesPreset({
                          nonce: Date.now(),
                          categoryId,
                          from,
                          to,
                        });
                        changeTab("expenses");
                      }}
                    />
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="budget">
                <Card>
                  <CardContent className="pt-4 sm:pt-6">
                    <BudgetTab
                      residentialId={residentialId}
                      currency={currency}
                      categories={categories}
                      canManage={canManage}
                    />
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="payees">
                <Card>
                  <CardContent className="pt-4 sm:pt-6">
                    <PayeesTab
                      payees={payees}
                      canManage={canManage}
                      onNew={() => setPayeeDialog({ open: true, payee: null })}
                      onImport={() => setPayeesImportOpen(true)}
                      onEdit={(payee) => setPayeeDialog({ open: true, payee })}
                      isSubmitting={isSubmitting}
                      onToggle={handleTogglePayee}
                      onDelete={handleDeletePayee}
                    />
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="periods">
                <Card>
                  <CardContent className="pt-4 sm:pt-6">
                    <PeriodsTab
                      residentialId={residentialId}
                      canManage={canManage}
                      refreshKey={refreshKey}
                      onOpenReport={(period) => {
                        const [y, m] = period.split("-").map(Number);
                        const last = new Date(y, m, 0).getDate();
                        setReportsPreset({
                          nonce: Date.now(),
                          from: period,
                          to: `${period.slice(0, 8)}${String(last).padStart(2, "0")}`,
                          showMovements: true,
                        });
                        changeTab("reports");
                      }}
                    />
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="categories">
                <Card>
                  <CardContent className="pt-4 sm:pt-6">
                    <CategoriesTab
                      categories={categories}
                      canManage={canManage}
                      isSubmitting={isSubmitting}
                      onCreate={handleCreateCategory}
                      onRename={handleRenameCategory}
                      onToggle={handleToggleCategory}
                      onDelete={handleDeleteCategory}
                    />
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          )}
        </div>
      </div>

      <AccountDialog
        open={accountDialog.open}
        account={accountDialog.account}
        defaultType={accountDialog.defaultType}
        members={members}
        currency={accountDialog.account?.currency ?? currency}
        isBillingAccount={accountDialog.account?.id === defaultAccountId}
        suggestBilling={
          (billingAccounts.length === 0 || defaultAccountId === null) &&
          accountDialog.defaultType !== "petty_cash"
        }
        isSubmitting={isSubmitting}
        onOpenChange={(open) => setAccountDialog((prev) => ({ ...prev, open }))}
        onSubmit={handleSaveAccount}
      />

      <TransferDialog
        open={transferState.open}
        accounts={activeAccounts}
        initialFromId={transferState.fromId}
        initialToId={transferState.toId}
        initialAmount={transferState.amount}
        replenishment={transferState.replenishment}
        isSubmitting={isSubmitting}
        onOpenChange={(open) => setTransferState((prev) => ({ ...prev, open }))}
        onSubmit={handleTransfer}
      />

      <RequestApprovalDialog
        open={requestDialog.open}
        initial={requestDialog.initial}
        categories={activeExpenseCategories}
        payees={activePayees}
        isSubmitting={isSubmitting}
        onOpenChange={(open) => setRequestDialog((prev) => ({ ...prev, open }))}
        onSubmit={handleRequest}
      />
      <ExpenseDialog
        approvalLimit={approvalLimit}
        isOwner={isOwner}
        approval={payingApproval}
        onRequestApproval={openRequest}
        open={expenseDialog.open}
        accounts={expenseAccounts}
        categories={activeExpenseCategories}
        categoryLabel={categoryLabel}
        payees={activePayees}
        countryCode={countryCode}
        initialAccountId={expenseDialog.accountId}
        isSubmitting={isSubmitting}
        onOpenChange={(open) => setExpenseDialog((prev) => ({ ...prev, open }))}
        onSubmit={handleExpense}
        onCreatePayee={handleCreatePayee}
      />

      <PayeeDialog
        open={payeeDialog.open}
        payee={payeeDialog.payee}
        categories={categories}
        countryCode={countryCode}
        isSubmitting={isSubmitting}
        onOpenChange={(open) => setPayeeDialog((prev) => ({ ...prev, open }))}
        onSubmit={handleSavePayee}
      />

      <PayeesImportDialog
        open={payeesImportOpen}
        existing={payees}
        isSubmitting={isSubmitting}
        onOpenChange={setPayeesImportOpen}
        onImport={handleImportPayees}
      />

      <CashCountDialog
        open={countAccount !== null}
        account={countAccount}
        isSubmitting={isSubmitting}
        onOpenChange={(open) => !open && setCountAccount(null)}
        onSubmit={handleCashCount}
      />

      <AccountStatementSheet
        account={statementAccount}
        categories={categories}
        canManage={canManage}
        onClose={() => setStatementAccountId(null)}
        onChanged={onMoneyChanged}
      />
    </div>
  );
}
