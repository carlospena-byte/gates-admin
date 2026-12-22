/**
 * Expenses over the approval limit wait here: the board (or the owner)
 * approves or rejects them, and only then does the money move.
 */

import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { useCategoryLabel } from "@/hooks/useCategoryLabel";
import { useI18n } from "@/i18n/useI18n";
import { dateTime } from "@/lib/financeFormat";
import { financeErrorMessage } from "@/lib/financeErrors";
import { formatMoney } from "@/lib/money";
import { financeService } from "@/services";
import type { ApprovalList, ApprovalRow } from "@/types/finance.types";

interface ApprovalsTabProps {
  residentialId: string;
  currency: string;
  data: ApprovalList | null;
  userId: string | undefined;
  isOwner: boolean;
  /** Board or owner. */
  canApprove: boolean;
  /** Admin, treasurer or owner: may ask and pay. */
  canManage: boolean;
  onRequest: () => void;
  onPay: (approval: ApprovalRow) => void;
  /** A request was decided or the limit changed. */
  onChanged: () => void;
}

export function ApprovalsTab({
  residentialId,
  currency,
  data,
  userId,
  isOwner,
  canApprove,
  canManage,
  onRequest,
  onPay,
  onChanged,
}: ApprovalsTabProps) {
  const { t, locale } = useI18n();
  const categoryLabel = useCategoryLabel();
  const [limit, setLimit] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [requiredText, setRequiredText] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<{
    row: ApprovalRow;
    approve: boolean;
  } | null>(null);
  const [comment, setComment] = useState("");

  const threshold = data?.threshold ?? null;
  const rows = data?.rows ?? [];
  const pending = rows.filter((r) => r.status === "pending");
  const toPay = rows.filter((r) => r.status === "approved");
  const decided = rows.filter(
    (r) => r.status !== "pending" && r.status !== "approved",
  );

  const apply = async (
    action: () => Promise<
      { success: true } | { success: false; error: { message: string } }
    >,
    done: string,
  ): Promise<boolean> => {
    setBusy(true);
    const result = await action();
    setBusy(false);
    if (!result.success) {
      toast.error(financeErrorMessage(result.error.message, t));
      return false;
    }
    toast.success(done);
    onChanged();
    return true;
  };

  const limitText = limit ?? (threshold === null ? "" : String(threshold));
  const limitValue = limitText.trim() === "" ? null : Number(limitText);
  const limitValid =
    limitValue === null || (Number.isFinite(limitValue) && limitValue >= 0);

  const required = data?.required ?? 1;
  const requiredValue = Number(requiredText ?? required);
  const requiredValid =
    Number.isInteger(requiredValue) &&
    requiredValue >= 1 &&
    requiredValue <= 20;

  const openDecision = (row: ApprovalRow, approve: boolean) => {
    setComment("");
    setDeciding({ row, approve });
  };

  const votes = (row: ApprovalRow) =>
    row.votes.length > 0 && (
      <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
        {row.votes.map((vote) => (
          <li key={vote.at}>
            {t(
              vote.approve
                ? "finance.approvals.voteYes"
                : "finance.approvals.voteNo",
              { who: vote.name ?? "—" },
            )}
            {vote.comment ? ` · “${vote.comment}”` : ""}
          </li>
        ))}
      </ul>
    );

  const title = (row: ApprovalRow) =>
    row.description ||
    row.payee_name ||
    (row.category_name
      ? categoryLabel({
          name: row.category_name,
          system_key: row.category_key,
        })
      : t("finance.kind.expense"));

  const detail = (row: ApprovalRow) =>
    [
      row.account_name,
      row.category_name
        ? categoryLabel({
            name: row.category_name,
            system_key: row.category_key,
          })
        : null,
      row.payee_name,
      row.reference,
      row.bill_id ? t("finance.approvals.isBill") : null,
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <div className="space-y-5">
      <div className="space-y-2 rounded-xl border bg-gates-surface p-4">
        <p className="text-sm font-semibold">{t("finance.approvals.limit")}</p>
        <p className="text-sm text-muted-foreground">
          {threshold === null
            ? t("finance.approvals.limitNone")
            : t("finance.approvals.limitSet", {
                amount: formatMoney(threshold, currency),
              })}{" "}
          {t("finance.approvals.requiredSet", { count: required })}
        </p>
        {isOwner && (
          <form
            className="flex flex-wrap items-end gap-2 pt-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (!limitValid || !requiredValid) return;
              void apply(
                () =>
                  financeService.setApprovalRules(
                    residentialId,
                    limitValue,
                    requiredValue,
                  ),
                t("finance.approvals.limitSaved"),
              ).then((ok) => {
                if (!ok) return;
                setLimit(null);
                setRequiredText(null);
              });
            }}
          >
            <div className="w-56">
              <Input
                label={t("finance.approvals.limitInput")}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={limitText}
                onChange={(e) => setLimit(e.target.value)}
                disabled={busy}
              />
            </div>
            <div className="w-56">
              <Input
                label={t("finance.approvals.requiredInput")}
                type="number"
                inputMode="numeric"
                min="1"
                max="20"
                step="1"
                value={requiredText ?? String(required)}
                onChange={(e) => setRequiredText(e.target.value)}
                disabled={busy}
              />
            </div>
            <Button
              type="submit"
              className="rounded-full"
              disabled={
                busy ||
                (limit === null && requiredText === null) ||
                !limitValid ||
                !requiredValid
              }
            >
              {t("common.save")}
            </Button>
          </form>
        )}
      </div>

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">
            {t("finance.approvals.pending")}
          </h3>
          {canManage && (
            <Button size="sm" className="rounded-full" onClick={onRequest}>
              {t("finance.approvals.request")}
            </Button>
          )}
        </div>
        {pending.length === 0 ? (
          <EmptyState
            title={t("finance.approvals.empty.title")}
            description={t("finance.approvals.empty.description")}
          />
        ) : (
          <ul className="divide-y rounded-xl border">
            {pending.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
              >
                <div className="min-w-0 flex-1 basis-56">
                  <p className="font-medium">{title(row)}</p>
                  <p className="text-sm text-muted-foreground">{detail(row)}</p>
                  <p className="text-xs text-muted-foreground">
                    {t("finance.approvals.requestedBy", {
                      who: row.requested_by_name ?? "—",
                      when: dateTime(row.created_at, locale),
                    })}
                  </p>
                  {votes(row)}
                </div>
                {row.needed > 1 && (
                  <Badge variant="secondary">
                    {t("finance.approvals.progress", {
                      done: row.votes.filter((v) => v.approve).length,
                      needed: row.needed,
                    })}
                  </Badge>
                )}
                <span className="text-lg font-semibold tabular-nums">
                  {formatMoney(row.amount, currency)}
                </span>
                <div className="flex gap-2">
                  {canApprove && row.requested_by !== userId && !row.voted && (
                    <>
                      <Button
                        size="sm"
                        className="rounded-full"
                        disabled={busy}
                        onClick={() => openDecision(row, true)}
                      >
                        {t("finance.approvals.approve")}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="rounded-full"
                        disabled={busy}
                        onClick={() => openDecision(row, false)}
                      >
                        {t("finance.approvals.reject")}
                      </Button>
                    </>
                  )}
                  {(isOwner || row.requested_by === userId) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="rounded-full"
                      disabled={busy}
                      onClick={() =>
                        void apply(
                          () => financeService.cancelApproval(row.id),
                          t("finance.approvals.cancelledDone"),
                        )
                      }
                    >
                      {t("common.cancel")}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {toPay.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">
            {t("finance.approvals.toPay")}
          </h3>
          <ul className="divide-y rounded-xl border">
            {toPay.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
              >
                <div className="min-w-0 flex-1 basis-56">
                  <p className="font-medium">{title(row)}</p>
                  <p className="text-sm text-muted-foreground">{detail(row)}</p>
                  <p className="text-xs text-muted-foreground">
                    {t("finance.approvals.approvedBy", {
                      who: row.decided_by_name ?? "—",
                      when: row.decided_at
                        ? dateTime(row.decided_at, locale)
                        : "—",
                    })}
                  </p>
                </div>
                <span className="text-lg font-semibold tabular-nums">
                  {formatMoney(row.amount, currency)}
                </span>
                <div className="flex items-center gap-2">
                  {canManage &&
                    (row.bill_id ? (
                      <span className="text-xs text-muted-foreground">
                        {t("finance.approvals.payFromBills")}
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        className="rounded-full"
                        onClick={() => onPay(row)}
                      >
                        {t("finance.approvals.pay")}
                      </Button>
                    ))}
                  {(isOwner || row.requested_by === userId) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="rounded-full"
                      disabled={busy}
                      onClick={() =>
                        void apply(
                          () => financeService.cancelApproval(row.id),
                          t("finance.approvals.cancelledDone"),
                        )
                      }
                    >
                      {t("common.cancel")}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {decided.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">
            {t("finance.approvals.history")}
          </h3>
          <ul className="divide-y rounded-xl border text-sm">
            {decided.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5"
              >
                <div className="min-w-0 flex-1 basis-56">
                  <p className="font-medium">{title(row)}</p>
                  <p className="text-xs text-muted-foreground">
                    {[
                      row.votes.length === 0 ? row.decided_by_name : null,
                      row.decided_at ? dateTime(row.decided_at, locale) : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {votes(row)}
                </div>
                <Badge
                  variant={
                    row.status === "paid"
                      ? "success"
                      : row.status === "rejected"
                        ? "destructive"
                        : "secondary"
                  }
                >
                  {t(`finance.approvals.status.${row.status}`)}
                </Badge>
                <span className="font-semibold tabular-nums">
                  {formatMoney(row.amount, currency)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Dialog
        open={deciding !== null}
        onOpenChange={(open) => !busy && !open && setDeciding(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {t(
                deciding?.approve
                  ? "finance.approvals.approveTitle"
                  : "finance.approvals.rejectTitle",
              )}
            </DialogTitle>
            <DialogDescription>
              {deciding
                ? `${title(deciding.row)} · ${formatMoney(deciding.row.amount, currency)}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <Input
            label={t("finance.approvals.comment")}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            disabled={busy}
            maxLength={200}
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeciding(null)}
              disabled={busy}
            >
              {t("common.cancel")}
            </Button>
            <Button
              variant={deciding?.approve ? "default" : "destructive"}
              disabled={busy}
              onClick={() => {
                if (!deciding) return;
                const { row, approve } = deciding;
                void apply(
                  () =>
                    financeService.decideApproval(
                      row.id,
                      approve,
                      comment.trim() || undefined,
                    ),
                  t(
                    approve
                      ? "finance.approvals.approvedDone"
                      : "finance.approvals.rejectedDone",
                  ),
                ).then((ok) => ok && setDeciding(null));
              }}
            >
              {t(
                deciding?.approve
                  ? "finance.approvals.approve"
                  : "finance.approvals.reject",
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
