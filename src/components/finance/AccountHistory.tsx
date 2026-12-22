/**
 * Change history of a finance account: who created or edited it, when, and
 * what each edit changed (old value → new value). Read from the audit trail.
 */

import { IconHistory } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { Spinner } from "@/components/LoadingStates";
import { useI18n } from "@/i18n/useI18n";
import { fromIso } from "@/lib/date-iso";
import { formatMoney } from "@/lib/money";
import { financeService } from "@/services";
import type {
  AccountHistoryChange,
  AccountHistoryEvent,
  FinAccountType,
} from "@/types/finance.types";

const FIELD_LABELS = {
  name: "finance.account.name",
  type: "finance.account.type",
  bank_name: "finance.account.bankName",
  account_ref: "finance.account.ref",
  opening_balance: "finance.account.openingBalance",
  opening_date: "finance.account.openingDate",
  is_active: "finance.account.active",
  is_billing: "finance.account.billing",
} as const;

interface AccountHistoryProps {
  accountId: string;
  currency: string;
  /** Bumped by the parent after a save so the list reloads. */
  refreshKey?: number;
}

export function AccountHistory({
  accountId,
  currency,
  refreshKey = 0,
}: AccountHistoryProps) {
  const { t, locale } = useI18n();
  const [events, setEvents] = useState<AccountHistoryEvent[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setEvents(null);
    setFailed(false);
    void financeService.getAccountHistory(accountId).then((result) => {
      if (cancelled) return;
      if (result.success) setEvents(result.data);
      else setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [accountId, refreshKey]);

  const when = (iso: string) => {
    const date = new Date(iso);
    return `${date.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" })} · ${date.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })}`;
  };

  const show = (
    change: AccountHistoryChange,
    value: string | boolean | null,
  ): string => {
    if (value === null || value === "") return "—";
    switch (change.field) {
      case "is_active":
        return value === "true" || value === true
          ? t("common.yes")
          : t("common.no");
      case "is_billing":
        return value === true ? t("common.yes") : t("common.no");
      case "opening_balance":
        return formatMoney(Number(value), currency);
      case "opening_date": {
        const date = fromIso(String(value));
        return date
          ? date.toLocaleDateString(locale, {
              day: "numeric",
              month: "short",
              year: "numeric",
            })
          : String(value);
      }
      case "type":
        return t(`finance.accountType.${value as FinAccountType}`);
      default:
        return String(value);
    }
  };

  return (
    <section aria-label={t("finance.account.history")} className="space-y-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <IconHistory className="size-4 text-muted-foreground" aria-hidden />
        {t("finance.account.history")}
      </h3>

      {events === null && !failed ? (
        <div className="flex justify-center py-4">
          <Spinner size="sm" />
        </div>
      ) : failed ? (
        <p className="text-sm text-muted-foreground">
          {t("finance.account.history.loadError")}
        </p>
      ) : events!.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("finance.account.history.empty")}
        </p>
      ) : (
        <ol className="max-h-56 space-y-3 overflow-y-auto rounded-lg border bg-gates-surface p-3">
          {events!.map((event) => {
            const who = event.actor_name ?? t("finance.account.history.system");
            return (
              <li key={event.id} className="text-sm">
                <p className="font-medium leading-5">
                  {t(
                    event.action === "created"
                      ? "finance.account.history.created"
                      : "finance.account.history.updated",
                    { who },
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  <time dateTime={event.at}>{when(event.at)}</time>
                </p>
                {event.changes.length > 0 && (
                  <ul className="mt-1.5 space-y-0.5 border-l-2 border-border pl-3 text-xs">
                    {event.changes.map((change) => (
                      <li key={change.field}>
                        <span className="text-muted-foreground">
                          {t(FIELD_LABELS[change.field])}:{" "}
                        </span>
                        <span className="text-muted-foreground line-through">
                          {show(change, change.old)}
                        </span>
                        <span aria-hidden> → </span>
                        <span className="sr-only"> → </span>
                        <span className="font-medium">
                          {show(change, change.new)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
