/** Suppliers and beneficiaries of the residential: search, filter by kind, add, edit, activate/deactivate and delete (when unused). */

import { IconPlus, IconSearch, IconUpload, IconX } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { RowActions } from "@/components/finance/RowActions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDeleteDialog } from "@/components/finance/ConfirmDeleteDialog";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useI18n } from "@/i18n/useI18n";
import { toIso } from "@/lib/date-iso";
import { normalize } from "@/lib/financeFormat";
import { contractStatus } from "@/lib/payeeContract";
import { cn } from "@/lib/utils";
import {
  PAYEE_KINDS,
  type FinPayee,
  type FinPayeeKind,
} from "@/types/finance.types";

/** "Contract expires in N days" / "Contract expired" next to the supplier's name. */
function ContractBadge({ end }: { end: string | null }) {
  const { t } = useI18n();
  const status = contractStatus(end, toIso(new Date()));
  if (!status) return null;
  if (status.state === "expired")
    return (
      <Badge variant="destructive">{t("finance.payee.contractExpired")}</Badge>
    );
  return (
    <Badge variant="warning">
      {status.days === 0
        ? t("finance.payee.contractExpiresToday")
        : t("finance.payee.contractExpiresIn", { days: status.days })}
    </Badge>
  );
}

interface PayeesTabProps {
  payees: FinPayee[];
  canManage: boolean;
  onNew: () => void;
  onImport: () => void;
  onEdit: (payee: FinPayee) => void;
  isSubmitting: boolean;
  onToggle: (payee: FinPayee, isActive: boolean) => Promise<void>;
  /** Resolves true when it was deleted. */
  onDelete: (payee: FinPayee) => Promise<boolean>;
}

export function PayeesTab({
  payees,
  canManage,
  onNew,
  onImport,
  onEdit,
  isSubmitting,
  onToggle,
  onDelete,
}: PayeesTabProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<FinPayeeKind | "all">("all");
  const [showInactive, setShowInactive] = useState(false);
  const [deleting, setDeleting] = useState<FinPayee | null>(null);

  const rows = useMemo(() => {
    const terms = normalize(query).split(/\s+/).filter(Boolean);
    return payees.filter((payee) => {
      if (!showInactive && !payee.is_active) return false;
      if (kind !== "all" && payee.kind !== kind) return false;
      if (terms.length === 0) return true;
      const haystack = normalize(
        [payee.name, payee.tax_id, payee.phone, payee.email, payee.notes]
          .filter(Boolean)
          .join(" "),
      );
      return terms.every((term) => haystack.includes(term));
    });
  }, [payees, query, kind, showInactive]);

  const chip = (active: boolean) =>
    cn(
      "h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      active
        ? "border-primary bg-primary text-primary-foreground"
        : "border-input bg-gates-surface text-foreground hover:bg-accent",
    );

  if (payees.length === 0) {
    return (
      <EmptyState
        title={t("finance.payees.empty.title")}
        description={t("finance.payees.empty.description")}
        action={
          canManage ? (
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={onNew}>
                <IconPlus className="mr-1 h-4 w-4" /> {t("finance.payees.new")}
              </Button>
              <Button variant="outline" onClick={onImport}>
                <IconUpload className="mr-1 h-4 w-4" />{" "}
                {t("finance.payees.import")}
              </Button>
            </div>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[16rem] flex-1">
          <IconSearch
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("finance.payees.search")}
            aria-label={t("common.search")}
            className="h-11 w-full rounded-lg border border-input bg-gates-surface pl-10 pr-10 text-sm outline-none ring-offset-background placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring focus:ring-offset-2 [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={t("finance.statement.searchClear")}
              className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <IconX className="size-4" />
            </button>
          )}
        </div>
        {canManage && (
          <>
            <Button
              size="sm"
              variant="outline"
              className="rounded-full"
              onClick={onImport}
            >
              <IconUpload className="mr-1.5 h-4 w-4" />{" "}
              {t("finance.payees.import")}
            </Button>
            <Button size="sm" className="rounded-full" onClick={onNew}>
              <IconPlus className="mr-1.5 h-4 w-4" /> {t("finance.payees.new")}
            </Button>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          <button
            type="button"
            className={chip(kind === "all")}
            onClick={() => setKind("all")}
          >
            {t("common.all")}
          </button>
          {PAYEE_KINDS.map((option) => (
            <button
              key={option}
              type="button"
              className={chip(kind === option)}
              onClick={() => setKind(option)}
            >
              {t(`finance.payeeKind.${option}`)}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          {t("finance.accounts.showInactive")}
          <Switch
            checked={showInactive}
            onCheckedChange={setShowInactive}
            aria-label={t("finance.accounts.showInactive")}
          />
        </label>
      </div>

      {rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {t("finance.statement.emptyFiltered")}
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("common.name")}</TableHead>
              <TableHead>{t("common.type")}</TableHead>
              <TableHead>{t("finance.payees.col.contact")}</TableHead>
              {canManage && (
                <TableHead className="text-right">
                  {t("common.actions")}
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((payee) => (
              <TableRow
                key={payee.id}
                className={payee.is_active ? undefined : "opacity-60"}
              >
                <TableCell>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{payee.name}</span>
                    {!payee.is_active && (
                      <Badge variant="secondary">{t("common.inactive")}</Badge>
                    )}
                    <ContractBadge end={payee.contract_end} />
                  </div>
                  {payee.tax_id && (
                    <p className="text-xs text-muted-foreground">
                      {payee.tax_id}
                    </p>
                  )}
                </TableCell>
                <TableCell>{t(`finance.payeeKind.${payee.kind}`)}</TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {[payee.phone, payee.email].filter(Boolean).join(" · ") ||
                    "—"}
                </TableCell>
                {canManage && (
                  <TableCell className="text-right">
                    <RowActions
                      name={payee.name}
                      active={payee.is_active}
                      onToggle={(checked) => void onToggle(payee, checked)}
                      onEdit={() => onEdit(payee)}
                      onDelete={() => setDeleting(payee)}
                      disabled={isSubmitting}
                    />
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <ConfirmDeleteDialog
        open={deleting !== null}
        title={t("finance.payees.deleteTitle")}
        description={t("finance.payees.deleteDescription", {
          name: deleting?.name ?? "",
        })}
        onOpenChange={(open) => !open && setDeleting(null)}
        onConfirm={() =>
          deleting ? onDelete(deleting) : Promise.resolve(false)
        }
      />
    </div>
  );
}
