/**
 * Home cards for admins: total balance across active accounts and this
 * month's result. Renders nothing when finance is not set up (or the
 * viewer can't see it), so residentials that don't use it see no change.
 * "This month" is the residential's own month (its timezone), computed in
 * the database.
 */

import { Fragment } from "react";
import { SummaryStat } from "@/components/ui/summary-stat";
import { navigateTo } from "@/config/routes";
import { useQuery } from "@/hooks";
import { useI18n } from "@/i18n/useI18n";
import { formatMoney, roundCents } from "@/lib/money";
import { financeService } from "@/services";

export function FinanceOverviewCards({ residentialId, enabled }: { residentialId: string; enabled: boolean }) {
  const { t } = useI18n();
  const { data } = useQuery(() => financeService.getOverview(residentialId), { enabled });

  if (!enabled || !data?.active || !data.currencies?.length) return null;

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {data.currencies.map((row) => {
        const result = roundCents(row.month_income - row.month_expense);
        return (
          <Fragment key={row.currency}>
            <button type="button" className="text-left" onClick={() => navigateTo("finance")} aria-label={t("dashboard.finance.open")}>
              <SummaryStat
                title={t("dashboard.finance.balance")}
                value={formatMoney(row.balance, row.currency)}
                detail={t("dashboard.finance.balanceDetail")}
                className="h-full transition-colors hover:bg-accent"
              />
            </button>
            <button type="button" className="text-left" onClick={() => navigateTo("finance")} aria-label={t("dashboard.finance.open")}>
              <SummaryStat
                title={t("dashboard.finance.monthResult")}
                value={formatMoney(result, row.currency)}
                detail={t("dashboard.finance.monthDetail", {
                  income: formatMoney(row.month_income, row.currency),
                  expense: formatMoney(row.month_expense, row.currency),
                })}
                status={result < 0 ? t("dashboard.finance.deficit") : undefined}
                statusTone="error"
                className="h-full transition-colors hover:bg-accent"
              />
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}
