/**
 * Platform billing — what each residential pays Vecinoo. Invoices are issued
 * monthly on the residential's billing day (after its free trial); payments are
 * recorded by hand. Tabs: received, pending, overdue (10 days overdue ->
 * the residential is deactivated, and can be reactivated by hand until its
 * next billing cycle) and residentials still in trial.
 */

import { confirmDialog } from "@/lib/confirm";
import { IconRefresh, IconSearch } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { AppSidebar } from "@/components/AppSidebar";
import { InvoicePaymentDialog } from "@/components/billing/InvoicePaymentDialog";
import { Pagination } from "@/components/Pagination";
import { Spinner } from "@/components/LoadingStates";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { SummaryStat } from "@/components/ui/summary-stat";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { navigateToPlatformResidentialDetail } from "@/config/routes";
import { usePaginatedSortedData } from "@/hooks/usePaginatedSortedData";
import { usePlatformBillingData } from "@/hooks/usePlatformBillingData";
import { useI18n } from "@/i18n/useI18n";
import { formatCurrency } from "@/lib/utils";
import { authService } from "@/services";
import { useSession } from "@/state/useSession";
import type { PaymentMethod } from "@/types/billing.types";
import type { ResidentialInvoice } from "@/types/platformBilling.types";

type Tab = "received" | "pending" | "overdue" | "trial";

const sum = (rows: ResidentialInvoice[]) => rows.reduce((total, row) => total + row.amount, 0);

export function PlatformBillingPage() {
  const { t, locale } = useI18n();
  const { session } = useSession();
  const { invoices, upcoming, generateInvoice, isLoading, isSubmitting, reload, markPaid, reopen, reactivate } = usePlatformBillingData();
  const [tab, setTab] = useState<Tab>("overdue");
  const [search, setSearch] = useState("");
  const [payingId, setPayingId] = useState<string | null>(null);

  const fmtDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(locale);

  const received = useMemo(() => invoices.filter((i) => i.status === "paid"), [invoices]);
  const pending = useMemo(() => invoices.filter((i) => i.status === "pending" && !i.is_overdue), [invoices]);
  const overdue = useMemo(() => invoices.filter((i) => i.is_overdue), [invoices]);

  const query = search.trim().toLowerCase();
  const rows = useMemo(() => {
    const base = tab === "received" ? received : tab === "pending" ? pending : tab === "overdue" ? overdue : [];
    return query ? base.filter((i) => i.residential_name.toLowerCase().includes(query)) : base;
  }, [tab, received, pending, overdue, query]);
  const inTrialCount = useMemo(() => upcoming.filter((r) => r.in_trial).length, [upcoming]);
  const upcomingRows = useMemo(
    () => (query ? upcoming.filter((r) => r.residential_name.toLowerCase().includes(query)) : upcoming),
    [upcoming, query],
  );

  const { paginatedData, totalItems, totalPages, startIndex, endIndex, currentPage, setCurrentPage } =
    usePaginatedSortedData<ResidentialInvoice, "due_date">({
      data: rows,
      defaultSortField: "due_date",
      defaultSortOrder: tab === "received" ? "desc" : "asc",
      itemsPerPage: 15,
    });

  const payingInvoice = payingId ? invoices.find((i) => i.id === payingId) ?? null : null;

  const handleReopen = (row: ResidentialInvoice) => {
    confirmDialog({
      title: t("platformBilling.reopen.title", { name: row.residential_name }),
      description: t("platformBilling.reopen.description"),
      confirmLabel: t("platformBilling.action.reopen"),
      onConfirm: async () => {
        await reopen(row.id);
      },
    });
  };

  const handlePay = async (fields: { paidOn: string; method: PaymentMethod; reference: string; notes: string; amount: number }) =>
    payingInvoice
      ? markPaid(payingInvoice.id, { ...fields, amount: fields.amount !== payingInvoice.amount ? fields.amount : undefined })
      : false;

  const residentialState = (row: ResidentialInvoice) => {
    if (!row.residential_is_active) {
      return <StatusBadge tone="error">{t("platformBilling.residential.suspended")}</StatusBadge>;
    }
    if (row.residential_grace_until) {
      return (
        <StatusBadge tone="info">
          {t("platformBilling.residential.graceUntil", { date: fmtDate(row.residential_grace_until) })}
        </StatusBadge>
      );
    }
    return null;
  };

  const statusCell = (row: ResidentialInvoice) => {
    if (row.status === "paid") {
      return (
        <div className="space-y-0.5">
          <StatusBadge tone="success">{t("platformBilling.status.paid")}</StatusBadge>
          <p className="text-xs text-muted-foreground">
            {row.paid_at ? fmtDate(row.paid_at) : ""}
            {row.method ? ` · ${t(`billing.method.${row.method}`)}` : ""}
            {row.reference ? ` · ${row.reference}` : ""}
          </p>
        </div>
      );
    }
    if (row.is_overdue) {
      return (
        <div className="space-y-1">
          <StatusBadge tone="error">{t("platformBilling.status.overdue", { days: row.days_overdue })}</StatusBadge>
          {row.residential_is_active && (
            <p className="text-xs text-muted-foreground">
              {t("platformBilling.suspendOn", { date: fmtDate(row.suspend_on) })}
            </p>
          )}
          {residentialState(row)}
        </div>
      );
    }
    return <StatusBadge tone="warning">{t("platformBilling.status.pending")}</StatusBadge>;
  };

  const emptyKey = tab === "received" ? "received" : tab === "pending" ? "pending" : "overdue";

  return (
    <div className="min-h-screen">
      <AppSidebar userEmail={session?.user?.email} onSignOut={() => authService.signOut()} showUserMenu isPlatformAdmin />

      <div className="lg:pl-64">
        <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
          <Card>
            <CardHeader className="flex flex-col gap-4 space-y-0 border-b border-border pb-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-2">
                <CardTitle>{t("platformBilling.title")}</CardTitle>
                <CardDescription className="text-sm leading-relaxed">{t("platformBilling.description")}</CardDescription>
              </div>
              <Button
                variant="outline"
                size="icon"
                className="h-12 w-12 shrink-0"
                aria-label={t("common.refresh")}
                onClick={() => void reload()}
                disabled={isLoading}
              >
                <IconRefresh className="h-5 w-5" />
              </Button>
            </CardHeader>
            <CardContent className="pt-5 sm:pt-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <SummaryStat
                  title={t("platformBilling.kpi.received")}
                  value={formatCurrency(sum(received))}
                  detail={t("platformBilling.kpi.count", { count: received.length })}
                />
                <SummaryStat
                  title={t("platformBilling.kpi.pending")}
                  value={formatCurrency(sum(pending))}
                  detail={t("platformBilling.kpi.count", { count: pending.length })}
                />
                <SummaryStat
                  title={t("platformBilling.kpi.overdue")}
                  value={formatCurrency(sum(overdue))}
                  detail={t("platformBilling.kpi.count", { count: overdue.length })}
                  status={overdue.length > 0 ? String(overdue.length) : undefined}
                  statusTone="error"
                />
                <SummaryStat
                  title={t("platformBilling.kpi.trial")}
                  value={String(inTrialCount)}
                  detail={t("platformBilling.kpi.trialDetail")}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-4 pt-4 sm:pt-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
                  <TabsList>
                    <TabsTrigger value="overdue">
                      {t("platformBilling.tab.overdue")} ({overdue.length})
                    </TabsTrigger>
                    <TabsTrigger value="pending">
                      {t("platformBilling.tab.pending")} ({pending.length})
                    </TabsTrigger>
                    <TabsTrigger value="received">
                      {t("platformBilling.tab.received")} ({received.length})
                    </TabsTrigger>
                    <TabsTrigger value="trial">
                      {t("platformBilling.tab.trial")} ({upcoming.length})
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
                <div className="relative w-full sm:w-64">
                  <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t("platformBilling.search")}
                    className="pl-9"
                  />
                </div>
              </div>

              {isLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Spinner />
                </div>
              ) : tab === "trial" ? (
                upcomingRows.length === 0 ? (
                  <div className="py-8 text-center text-sm text-muted-foreground">{t("platformBilling.empty.trial")}</div>
                ) : (
                  <div className="rounded-lg border bg-card">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t("platformBilling.col.residential")}</TableHead>
                          <TableHead>{t("platformBilling.col.trialUntil")}</TableHead>
                          <TableHead>{t("platformBilling.col.nextCharge")}</TableHead>
                          <TableHead>{t("platformBilling.col.units")}</TableHead>
                          <TableHead>{t("platformBilling.col.amount")}</TableHead>
                          <TableHead>{t("platformBilling.col.status")}</TableHead>
                          <TableHead className="text-right" />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {upcomingRows.map((r) => (
                          <TableRow key={r.residential_id}>
                            <TableCell className="font-medium">{r.residential_name}</TableCell>
                            <TableCell>{fmtDate(r.trial_ends_at)}</TableCell>
                            <TableCell>{fmtDate(r.next_due_date)}</TableCell>
                            <TableCell>{r.units}</TableCell>
                            <TableCell>
                              {formatCurrency(r.amount)}
                              {r.billing_interval_months > 1 ? (
                                <span className="block text-xs text-muted-foreground">
                                  {t("platformBilling.interval.every", { count: r.billing_interval_months })}
                                </span>
                              ) : null}
                            </TableCell>
                            <TableCell>
                              {r.in_trial ? (
                                <StatusBadge tone="info">{t("platformBilling.upcoming.inTrial")}</StatusBadge>
                              ) : (
                                <StatusBadge tone="warning">{t("platformBilling.upcoming.active")}</StatusBadge>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex flex-wrap justify-end gap-2">
                                {r.can_issue_now ? (
                                  <Button
                                    size="sm"
                                    disabled={isSubmitting}
                                    onClick={async () => {
                                      const id = await generateInvoice(r.residential_id);
                                      if (id) setPayingId(id);
                                    }}
                                  >
                                    {t("platformBilling.action.issueNow")}
                                  </Button>
                                ) : null}
                                <Button size="sm" variant="secondary" onClick={() => navigateToPlatformResidentialDetail(r.residential_id)}>
                                  {t("dashboard.platform.open")}
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )
              ) : rows.length === 0 ? (
                <div className="py-8 text-center text-sm text-muted-foreground">
                  {invoices.length === 0 || query === ""
                    ? t(`platformBilling.empty.${emptyKey}`)
                    : t("platformBilling.empty.noResults")}
                </div>
              ) : (
                <>
                  <div className="rounded-lg border bg-card">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t("platformBilling.col.residential")}</TableHead>
                          <TableHead>{t("platformBilling.col.cycle")}</TableHead>
                          <TableHead>{t("platformBilling.col.units")}</TableHead>
                          <TableHead>{t("platformBilling.col.amount")}</TableHead>
                          <TableHead>{t("platformBilling.col.due")}</TableHead>
                          <TableHead>{t("platformBilling.col.status")}</TableHead>
                          <TableHead className="text-right">{t("common.actions")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {paginatedData.map((row) => (
                          <TableRow key={row.id}>
                            <TableCell className="font-medium">
                              <button
                                type="button"
                                className="text-left hover:underline"
                                onClick={() => navigateToPlatformResidentialDetail(row.residential_id)}
                              >
                                {row.residential_name}
                              </button>
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                              {fmtDate(row.period_start)} – {fmtDate(row.period_end)}
                            </TableCell>
                            <TableCell>{row.units_count}</TableCell>
                            <TableCell>{formatCurrency(row.amount)}</TableCell>
                            <TableCell>{fmtDate(row.due_date)}</TableCell>
                            <TableCell>{statusCell(row)}</TableCell>
                            <TableCell className="text-right">
                              <div className="flex flex-wrap justify-end gap-2">
                                {row.status === "pending" && (
                                  <Button size="sm" onClick={() => setPayingId(row.id)} disabled={isSubmitting}>
                                    {t("platformBilling.action.recordPayment")}
                                  </Button>
                                )}
                                {row.is_overdue && !row.residential_is_active && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => void reactivate(row.residential_id, row.residential_name)}
                                    disabled={isSubmitting}
                                  >
                                    {t("platformBilling.action.reactivate")}
                                  </Button>
                                )}
                                {row.status === "paid" && (
                                  <Button size="sm" variant="ghost" onClick={() => handleReopen(row)} disabled={isSubmitting}>
                                    {t("platformBilling.action.reopen")}
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  <Pagination
                    currentPage={currentPage}
                    totalPages={totalPages}
                    totalItems={totalItems}
                    startIndex={startIndex}
                    endIndex={endIndex}
                    onPageChange={setCurrentPage}
                  />
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <InvoicePaymentDialog
        invoice={payingInvoice}
        isSubmitting={isSubmitting}
        onOpenChange={(open) => {
          if (!open) setPayingId(null);
        }}
        onSubmit={handlePay}
      />
    </div>
  );
}
