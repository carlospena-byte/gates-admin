/**
 * Petty cash: the fund's state (balance vs float, custodian, per-expense
 * limit), quick actions (new expense, top-up, cash count) and the account's
 * expenses and counts.
 */

import {
  IconCash,
  IconCoin,
  IconPlus,
  IconReceipt2,
  IconReload,
} from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import { PettyCashSummary } from "@/components/finance/PettyCashSummary";
import { ExpensesTab } from "@/components/finance/ExpensesTab";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useI18n } from "@/i18n/useI18n";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { financeService } from "@/services";
import type {
  FinAccount,
  FinCashCount,
  FinCategory,
  FinPayee,
  ResidentialMember,
} from "@/types/finance.types";

interface PettyCashTabProps {
  residentialId: string;
  accounts: FinAccount[];
  categories: FinCategory[];
  payees: FinPayee[];
  members: ResidentialMember[];
  canManage: boolean;
  refreshKey: number;
  onCreate: () => void;
  onEdit: (account: FinAccount) => void;
  onNewExpense: (accountId: string) => void;
  onReplenish: (account: FinAccount) => void;
  onCount: (account: FinAccount) => void;
  onChanged: () => void;
}

export function PettyCashTab({
  residentialId,
  accounts,
  categories,
  payees,
  members,
  canManage,
  refreshKey,
  onCreate,
  onEdit,
  onNewExpense,
  onReplenish,
  onCount,
  onChanged,
}: PettyCashTabProps) {
  const { t, locale } = useI18n();
  const pettyAccounts = useMemo(
    () => accounts.filter((a) => a.type === "petty_cash"),
    [accounts],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [counts, setCounts] = useState<FinCashCount[] | null>(null);

  useEffect(() => {
    if (!pettyAccounts.some((a) => a.id === selectedId))
      setSelectedId(pettyAccounts[0]?.id ?? null);
  }, [pettyAccounts, selectedId]);

  const account = pettyAccounts.find((a) => a.id === selectedId) ?? null;

  useEffect(() => {
    if (!account) {
      setCounts(null);
      return;
    }
    let cancelled = false;
    setCounts(null);
    void financeService.listCashCounts(account.id).then((result) => {
      if (!cancelled) setCounts(result.success ? result.data : []);
    });
    return () => {
      cancelled = true;
    };
  }, [account, refreshKey]);

  if (!account) {
    return (
      <EmptyState
        title={t("finance.petty.empty.title")}
        description={t("finance.petty.empty.description")}
        action={
          canManage ? (
            <Button onClick={onCreate}>
              <IconPlus className="mr-1 h-4 w-4" /> {t("finance.petty.create")}
            </Button>
          ) : undefined
        }
      />
    );
  }

  const custodian = members.find(
    (m) => m.user_id === account.custodian_user_id,
  );
  const float = account.float_amount ?? 0;
  const usedPct =
    float > 0
      ? Math.min(
          100,
          Math.max(0, Math.round(((float - account.balance) / float) * 100)),
        )
      : 0;
  const low = float > 0 && account.balance <= float * 0.25;
  const lastCount = counts?.[0] ?? null;
  const dateFmt = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString(locale, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });

  return (
    <div className="space-y-5">
      {pettyAccounts.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {pettyAccounts.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setSelectedId(option.id)}
              className={cn(
                "h-9 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                option.id === account.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-input bg-gates-surface hover:bg-accent",
              )}
            >
              {option.name}
            </button>
          ))}
        </div>
      )}

      <Card>
        <CardContent className="space-y-5 pt-4 sm:pt-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold">{account.name}</h2>
                {!account.is_active && (
                  <Badge variant="secondary">{t("common.inactive")}</Badge>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {custodian
                  ? t("finance.petty.custodian", {
                      name: custodian.name ?? custodian.email ?? "—",
                    })
                  : t("finance.petty.noCustodian")}
              </p>
            </div>
            {canManage && (
              <Button variant="ghost" size="sm" onClick={() => onEdit(account)}>
                {t("common.edit")}
              </Button>
            )}
          </div>

          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0 flex-1 lg:max-w-xl">
              <p className="text-xs font-medium text-muted-foreground">
                {t("finance.petty.balance")}
              </p>
              <p className="text-4xl font-semibold tracking-tight tabular-nums">
                {formatMoney(account.balance, account.currency)}
              </p>
              {float > 0 && (
                <div className="mt-3 space-y-1.5">
                  <div
                    className="h-2.5 overflow-hidden rounded-full bg-muted"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={100 - usedPct}
                    aria-label={t("finance.petty.fundLevel")}
                  >
                    <div
                      className={cn(
                        "h-full rounded-full transition-all",
                        low ? "bg-destructive" : "bg-primary",
                      )}
                      style={{ width: `${100 - usedPct}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      {t("finance.petty.floatUsed", {
                        used: usedPct,
                        float: formatMoney(float, account.currency),
                      })}
                    </span>
                    {low && (
                      <span className="font-semibold text-destructive">
                        {t("finance.petty.low")}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {canManage && account.is_active && (
              <div className="flex flex-wrap gap-2 lg:justify-end">
                <Button onClick={() => onNewExpense(account.id)}>
                  <IconReceipt2 className="mr-1.5 h-4 w-4" />{" "}
                  {t("finance.expenses.new")}
                </Button>
                <Button variant="outline" onClick={() => onReplenish(account)}>
                  <IconReload className="mr-1.5 h-4 w-4" />{" "}
                  {t("finance.petty.replenish")}
                </Button>
                <Button variant="outline" onClick={() => onCount(account)}>
                  <IconCoin className="mr-1.5 h-4 w-4" />{" "}
                  {t("finance.petty.count")}
                </Button>
              </div>
            )}
          </div>

          <dl className="grid gap-3 sm:grid-cols-3">
            {[
              {
                key: "max",
                label: t("finance.petty.maxExpense"),
                value:
                  account.max_expense !== null
                    ? formatMoney(account.max_expense, account.currency)
                    : t("finance.petty.noLimit"),
                tone: "",
              },
              {
                key: "count",
                label: t("finance.petty.lastCount"),
                value: lastCount
                  ? `${dateFmt(lastCount.counted_on)} · ${
                      lastCount.difference === 0
                        ? t("finance.cashCount.balanced")
                        : `${lastCount.difference > 0 ? "+" : "−"}${formatMoney(Math.abs(lastCount.difference), account.currency)}`
                    }`
                  : t("finance.petty.neverCounted"),
                tone: lastCount
                  ? lastCount.difference === 0
                    ? "text-gates-text-brand"
                    : lastCount.difference < 0
                      ? "text-destructive"
                      : "text-amber-700"
                  : "text-muted-foreground",
              },
              {
                key: "float",
                label: t("finance.petty.toFloat"),
                value: formatMoney(
                  Math.max(0, float - account.balance),
                  account.currency,
                ),
                tone: "",
              },
            ].map((stat) => (
              <div
                key={stat.key}
                className="rounded-lg border bg-secondary/40 px-4 py-3"
              >
                <dt className="text-xs text-muted-foreground">{stat.label}</dt>
                <dd
                  className={cn(
                    "mt-0.5 text-sm font-semibold tabular-nums",
                    stat.tone,
                  )}
                >
                  {stat.value}
                </dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>

      <Tabs defaultValue="summary">
        <TabsList>
          <TabsTrigger value="summary">
            {t("finance.petty.tab.summary")}
          </TabsTrigger>
          <TabsTrigger value="expenses">
            {t("finance.petty.tab.expenses")}
          </TabsTrigger>
          <TabsTrigger value="counts">
            {t("finance.petty.tab.counts")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="summary" className="mt-5">
          <Card>
            <CardContent className="pt-4 sm:pt-6">
              <PettyCashSummary
                key={account.id}
                account={account}
                categories={categories}
                refreshKey={refreshKey}
              />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="expenses" className="mt-5">
          <Card>
            <CardContent className="pt-4 sm:pt-6">
              <ExpensesTab
                residentialId={residentialId}
                accounts={accounts}
                categories={categories}
                payees={payees}
                canManage={canManage}
                fixedAccountId={account.id}
                refreshKey={refreshKey}
                onNewExpense={() => onNewExpense(account.id)}
                onChanged={onChanged}
              />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="counts" className="mt-5">
          <Card>
            <CardContent className="pt-4 sm:pt-6">
              {counts === null ? null : counts.length === 0 ? (
                <EmptyState
                  title={t("finance.petty.counts.empty.title")}
                  description={t("finance.petty.counts.empty.description")}
                />
              ) : (
                <ul className="divide-y">
                  {counts.map((count) => (
                    <li key={count.id} className="flex items-center gap-3 py-3">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
                        <IconCash className="size-[18px]" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">
                          {dateFmt(count.counted_on)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {t("finance.petty.counts.line", {
                            expected: formatMoney(
                              count.expected_amount,
                              account.currency,
                            ),
                            counted: formatMoney(
                              count.counted_amount,
                              account.currency,
                            ),
                          })}
                          {count.counted_by_name
                            ? ` · ${t("finance.statement.registeredBy", { name: count.counted_by_name })}`
                            : ""}
                        </p>
                        {count.notes && (
                          <p className="text-xs text-muted-foreground">
                            {count.notes}
                          </p>
                        )}
                      </div>
                      <div className="shrink-0 text-right text-sm font-semibold tabular-nums">
                        <p
                          className={
                            count.difference === 0
                              ? "text-gates-text-brand"
                              : count.difference < 0
                                ? "text-destructive"
                                : "text-amber-700"
                          }
                        >
                          {count.difference === 0
                            ? t("finance.cashCount.balanced")
                            : `${count.difference > 0 ? "+" : "−"}${formatMoney(Math.abs(count.difference), account.currency)}`}
                        </p>
                        <p className="text-xs font-normal text-muted-foreground">
                          {count.adjustment_tx_id
                            ? t("finance.petty.counts.adjusted")
                            : count.difference !== 0
                              ? t("finance.petty.counts.notAdjusted")
                              : ""}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
