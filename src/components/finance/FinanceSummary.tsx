/**
 * Top of Finance: where the money is (balance split by account), where
 * billing payments land (with a prompt when nothing is set) and the state
 * of the petty cash fund.
 */

import {
  IconAlertTriangle,
  IconChevronDown,
  IconCoin,
  IconWallet,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/i18n/useI18n";
import { formatMoney, sumMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { FinAccount } from "@/types/finance.types";

// Platform palette: brand green, warm gold, lilac, sage, slate.
const SERIES = [
  "hsl(147 21% 26%)",
  "hsl(41 65% 50%)",
  "hsl(259 40% 65%)",
  "hsl(147 32% 55%)",
  "hsl(138 5% 55%)",
];

interface FinanceSummaryProps {
  accounts: FinAccount[];
  defaultAccount: FinAccount | null;
  canManage: boolean;
  isSubmitting: boolean;
  onSetBilling: (accountId: string) => void;
  onOpenStatement: (accountId: string) => void;
  onOpenPetty: () => void;
}

export function FinanceSummary({
  accounts,
  defaultAccount,
  canManage,
  isSubmitting,
  onSetBilling,
  onOpenStatement,
  onOpenPetty,
}: FinanceSummaryProps) {
  const { t } = useI18n();

  const currencies = [...new Set(accounts.map((a) => a.currency))];
  if (currencies.length === 0) currencies.push("USD");
  const petty = accounts.find((a) => a.type === "petty_cash") ?? null;
  const pettyFloat = petty?.float_amount ?? 0;
  const pettyPct =
    pettyFloat > 0 && petty
      ? Math.min(
          100,
          Math.max(0, Math.round((petty.balance / pettyFloat) * 100)),
        )
      : 0;
  const pettyLow =
    petty !== null && pettyFloat > 0 && petty.balance <= pettyFloat * 0.25;

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {currencies.map((code) => {
        const group = accounts
          .filter((a) => a.currency === code)
          .sort((a, b) => b.balance - a.balance);
        const total = sumMoney(group.map((a) => a.balance));
        const positive = group.filter((a) => a.balance > 0);
        const positiveTotal = sumMoney(positive.map((a) => a.balance));
        return (
          <section
            key={code}
            className={cn(
              "rounded-xl border bg-gates-surface p-4 sm:p-5",
              currencies.length === 1 && "lg:col-span-1",
            )}
          >
            <p className="text-xs font-medium text-muted-foreground">
              {t("finance.kpi.totalBalance")} ({code})
            </p>
            <p className="mt-0.5 text-3xl font-semibold tracking-tight tabular-nums">
              {formatMoney(total, code)}
            </p>
            <p className="text-xs text-muted-foreground">
              {t("finance.kpi.totalBalanceDetail", { count: group.length })}
            </p>

            {positiveTotal > 0 && (
              <div
                className="mt-4 flex h-2 gap-0.5 overflow-hidden rounded-full"
                aria-hidden
              >
                {positive.map((account, i) => (
                  <div
                    key={account.id}
                    style={{
                      width: `${(account.balance / positiveTotal) * 100}%`,
                      backgroundColor: SERIES[i % SERIES.length],
                    }}
                  />
                ))}
              </div>
            )}

            <ul className="mt-3 space-y-1">
              {group.slice(0, 4).map((account) => (
                <li key={account.id}>
                  <button
                    type="button"
                    onClick={() => onOpenStatement(account.id)}
                    className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{
                        backgroundColor:
                          account.balance > 0
                            ? SERIES[positive.indexOf(account) % SERIES.length]
                            : "transparent",
                        border:
                          account.balance > 0
                            ? undefined
                            : "1px solid hsl(var(--border))",
                      }}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {account.name}
                    </span>
                    <span className="shrink-0 font-medium tabular-nums">
                      {formatMoney(account.balance, code)}
                    </span>
                  </button>
                </li>
              ))}
              {group.length > 4 && (
                <li className="px-1.5 text-xs text-muted-foreground">
                  +{group.length - 4}
                </li>
              )}
            </ul>
          </section>
        );
      })}

      {/* Where billing payments land */}
      <section
        className={cn(
          "flex flex-col rounded-xl border p-4 sm:p-5",
          defaultAccount
            ? "bg-gates-surface"
            : "border-[hsl(41_67%_70%)] bg-gates-warm/40",
        )}
      >
        <p className="text-xs font-medium text-muted-foreground">
          {t("finance.kpi.billingAccount")}
        </p>
        {defaultAccount ? (
          <>
            <div className="mt-1 flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
                <IconWallet className="size-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="truncate text-lg font-semibold leading-tight">
                  {defaultAccount.name}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t(`finance.accountType.${defaultAccount.type}`)}
                </p>
              </div>
            </div>
            <p className="mt-3 text-sm tabular-nums">
              <span className="text-muted-foreground">
                {t("finance.accounts.col.balance")}:{" "}
              </span>
              <span className="font-semibold">
                {formatMoney(defaultAccount.balance, defaultAccount.currency)}
              </span>
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("finance.kpi.billingAccountDetail")}
            </p>
          </>
        ) : (
          <>
            <p className="mt-1 flex items-start gap-2 text-base font-semibold leading-snug">
              <IconAlertTriangle
                className="mt-0.5 size-5 shrink-0 text-gates-warning"
                aria-hidden
              />
              {t("finance.summary.billing.missingTitle")}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("finance.summary.billing.missingHelp")}
            </p>
          </>
        )}
        {canManage && accounts.length > 0 && (
          <div className="mt-auto pt-4">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant={defaultAccount ? "outline" : "default"}
                  size="sm"
                  className="rounded-full"
                  disabled={isSubmitting}
                >
                  {defaultAccount
                    ? t("finance.summary.billing.change")
                    : t("finance.summary.billing.choose")}
                  <IconChevronDown className="ml-1.5 h-4 w-4" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="min-w-56">
                <DropdownMenuLabel>
                  {t("finance.kpi.billingAccount")}
                </DropdownMenuLabel>
                {accounts.map((account) => (
                  <DropdownMenuItem
                    key={account.id}
                    disabled={account.id === defaultAccount?.id}
                    onSelect={() => onSetBilling(account.id)}
                  >
                    <span className="flex-1 truncate">{account.name}</span>
                    <span className="ml-3 text-xs text-muted-foreground">
                      {t(`finance.accountType.${account.type}`)}
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </section>

      {/* Petty cash level */}
      {petty && (
        <section className="flex flex-col rounded-xl border bg-gates-surface p-4 sm:p-5">
          <p className="text-xs font-medium text-muted-foreground">
            {t("finance.summary.petty.label")}
          </p>
          <p className="mt-0.5 truncate text-lg font-semibold leading-tight">
            {petty.name}
          </p>
          <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">
            {formatMoney(petty.balance, petty.currency)}
          </p>
          {pettyFloat > 0 && (
            <>
              <div
                className="mt-3 h-2.5 overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pettyPct}
                aria-label={t("finance.petty.fundLevel")}
              >
                <div
                  className={cn(
                    "h-full rounded-full",
                    pettyLow ? "bg-destructive" : "bg-primary",
                  )}
                  style={{ width: `${pettyPct}%` }}
                />
              </div>
              <p className="mt-1.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  {t("finance.summary.petty.of", {
                    float: formatMoney(pettyFloat, petty.currency),
                  })}
                </span>
                {pettyLow && (
                  <span className="font-semibold text-destructive">
                    {t("finance.petty.low")}
                  </span>
                )}
              </p>
            </>
          )}
          <div className="mt-auto pt-4">
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={onOpenPetty}
            >
              <IconCoin className="mr-1.5 h-4 w-4" aria-hidden />{" "}
              {t("finance.summary.petty.view")}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
