/**
 * Ask for approval of an expense that hasn't been made yet: what, how much,
 * to whom. No account and no money until it is approved and paid.
 */

import { useEffect, useMemo, useState } from "react";
import { FormSheet } from "@/components/finance/FormSheet";
import { Spinner } from "@/components/LoadingStates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCategoryLabel } from "@/hooks/useCategoryLabel";
import { useI18n } from "@/i18n/useI18n";
import { parseAmount } from "@/lib/money";
import type { FinCategory, FinPayee } from "@/types/finance.types";

const NO_PAYEE = "__none__";

export interface ApprovalRequest {
  amount: number;
  categoryId: string;
  payeeId: string | null;
  description: string;
}

interface RequestApprovalDialogProps {
  open: boolean;
  /** Figures carried over from the expense form. */
  initial?: Partial<ApprovalRequest> | null;
  categories: FinCategory[];
  payees: FinPayee[];
  isSubmitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (request: ApprovalRequest) => Promise<boolean>;
}

export function RequestApprovalDialog({
  open,
  initial,
  categories,
  payees,
  isSubmitting,
  onOpenChange,
  onSubmit,
}: RequestApprovalDialogProps) {
  const { t } = useI18n();
  const categoryLabel = useCategoryLabel();
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [payeeId, setPayeeId] = useState(NO_PAYEE);
  const [description, setDescription] = useState("");

  useEffect(() => {
    if (!open) return;
    setAmount(initial?.amount ? String(initial.amount) : "");
    setCategoryId(initial?.categoryId ?? "");
    setPayeeId(initial?.payeeId ?? NO_PAYEE);
    setDescription(initial?.description ?? "");
  }, [open, initial]);

  const value = parseAmount(amount);
  const canSubmit =
    value !== null &&
    value > 0 &&
    categoryId !== "" &&
    description.trim() !== "";
  const sorted = useMemo(
    () =>
      [...categories].sort((a, b) =>
        categoryLabel(a).localeCompare(categoryLabel(b)),
      ),
    [categories, categoryLabel],
  );

  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("finance.approvals.request")}
      description={t("finance.approvals.requestDescription")}
      onSubmit={() => {
        if (!canSubmit || value === null) return;
        void onSubmit({
          amount: value,
          categoryId,
          payeeId: payeeId === NO_PAYEE ? null : payeeId,
          description: description.trim(),
        }).then((ok) => ok && onOpenChange(false));
      }}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={!canSubmit || isSubmitting}>
            {isSubmitting ? <Spinner size="sm" /> : t("finance.approvals.send")}
          </Button>
        </>
      }
    >
      <Input
        label={t("finance.expense.descriptionLabel")}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        disabled={isSubmitting}
        maxLength={200}
      />
      <Input
        label={t("finance.expense.amount")}
        inputMode="decimal"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        disabled={isSubmitting}
      />
      <Select
        value={categoryId}
        onValueChange={(id) => id && setCategoryId(id)}
        disabled={isSubmitting}
      >
        <SelectTrigger label={t("finance.expense.category")}>
          <SelectValue placeholder={t("finance.expense.categoryPlaceholder")} />
        </SelectTrigger>
        <SelectContent>
          {sorted.map((category) => (
            <SelectItem key={category.id} value={category.id}>
              {categoryLabel(category)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={payeeId}
        onValueChange={(id) => id && setPayeeId(id)}
        disabled={isSubmitting}
      >
        <SelectTrigger label={t("finance.expense.payee")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_PAYEE}>
            {t("finance.expense.noPayee")}
          </SelectItem>
          {payees.map((payee) => (
            <SelectItem key={payee.id} value={payee.id}>
              {payee.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FormSheet>
  );
}
