/** Who did what in Finance, newest first, filterable by module. */

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Spinner } from "@/components/LoadingStates";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useI18n } from "@/i18n/useI18n";
import {
  AUDIT_MODULES,
  describeAudit,
  type AuditModule,
} from "@/lib/financeAudit";
import { financeErrorMessage } from "@/lib/financeErrors";
import { dayLabel } from "@/lib/financeFormat";
import { formatMoney } from "@/lib/money";
import { financeService } from "@/services";
import type { AuditRow } from "@/types/finance.types";

const PAGE = 50;
const ALL = "__all__";

interface AuditTabProps {
  residentialId: string;
  currency: string;
  /** Bumped when something changes, to reload from the newest entry. */
  refreshKey: number;
}

interface Page {
  rows: AuditRow[];
  names: Record<string, string>;
  more: boolean;
}

const localDay = (iso: string) => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export function AuditTab({
  residentialId,
  currency,
  refreshKey,
}: AuditTabProps) {
  const { t, locale } = useI18n();
  const [module, setModule] = useState<AuditModule | null>(null);
  const [page, setPage] = useState<Page | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let stale = false;
    setPage(null);
    void financeService.listAudit(residentialId, module).then((result) => {
      if (stale) return;
      if (!result.success) {
        toast.error(financeErrorMessage(result.error.message, t));
        setPage({ rows: [], names: {}, more: false });
        return;
      }
      setPage({ ...result.data, more: result.data.rows.length === PAGE });
    });
    return () => {
      stale = true;
    };
  }, [residentialId, module, refreshKey, t]);

  const loadMore = async () => {
    const last = page?.rows.at(-1);
    if (!page || !last) return;
    setLoadingMore(true);
    const result = await financeService.listAudit(residentialId, module, last);
    setLoadingMore(false);
    if (!result.success) {
      toast.error(financeErrorMessage(result.error.message, t));
      return;
    }
    setPage({
      rows: [...page.rows, ...result.data.rows],
      names: result.data.names,
      more: result.data.rows.length === PAGE,
    });
  };

  const format = {
    money: (n: number) => formatMoney(n, currency),
    yes: t("common.yes"),
    no: t("common.no"),
    none: "—",
  };

  const days: { date: string; rows: AuditRow[] }[] = [];
  for (const row of page?.rows ?? []) {
    const date = localDay(row.created_at);
    const day = days.at(-1);
    if (day?.date === date) day.rows.push(row);
    else days.push({ date, rows: [row] });
  }

  return (
    <div className="space-y-5">
      <Select
        value={module ?? ALL}
        onValueChange={(v) =>
          v && setModule(v === ALL ? null : (v as AuditModule))
        }
      >
        <SelectTrigger
          aria-label={t("finance.log.module")}
          className="h-10 w-full sm:w-64"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{t("finance.log.module.all")}</SelectItem>
          {AUDIT_MODULES.map((key) => (
            <SelectItem key={key} value={key}>
              {t(`finance.log.module.${key}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {!page ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : days.length === 0 ? (
        <EmptyState
          title={t("finance.log.empty.title")}
          description={t("finance.log.empty.description")}
        />
      ) : (
        <div className="space-y-4">
          {days.map((day, index) => (
            <div key={day.date} className="relative pl-6">
              {index < days.length - 1 && (
                <span
                  aria-hidden
                  className="absolute -bottom-4 left-[4px] top-4 w-px bg-border"
                />
              )}
              <span
                aria-hidden
                className="absolute left-0 top-[5px] size-2.5 rounded-full bg-primary"
              />
              <p className="mb-2 text-sm font-semibold first-letter:uppercase">
                {dayLabel(day.date, locale)}
              </p>
              <ul className="divide-y overflow-hidden rounded-xl border bg-gates-surface">
                {day.rows.map((row) => {
                  const entry = describeAudit(row, page.names, format);
                  return (
                    <li key={row.id} className="flex gap-3 px-3.5 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">
                          {t(entry.titleKey)}
                        </p>
                        {entry.details.length > 0 && (
                          <p className="text-xs text-muted-foreground">
                            {entry.details.join(" · ")}
                          </p>
                        )}
                        {entry.changes.map((change) => (
                          <p
                            key={change.labelKey}
                            className="text-xs text-muted-foreground"
                          >
                            {t(change.labelKey)}: {change.from} → {change.to}
                          </p>
                        ))}
                        {entry.note && (
                          <p className="text-xs text-muted-foreground">
                            “{entry.note}”
                          </p>
                        )}
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {row.actor_name ?? t("finance.log.system")} ·{" "}
                          {new Date(row.created_at).toLocaleTimeString(locale, {
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </p>
                      </div>
                      {entry.amount !== null && (
                        <span className="shrink-0 text-sm font-semibold tabular-nums">
                          {formatMoney(entry.amount, currency)}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {page.more && (
            <div className="flex justify-center">
              <Button
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => void loadMore()}
                disabled={loadingMore}
              >
                {loadingMore ? <Spinner size="sm" /> : t("finance.log.more")}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
