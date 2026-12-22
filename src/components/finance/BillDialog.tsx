/** Register or edit a supplier's bill (an amount owed, with its due date). */

import { useEffect, useMemo, useState } from "react";
import { FormSheet } from "@/components/finance/FormSheet";
import { Spinner } from "@/components/LoadingStates";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useCategoryLabel } from "@/hooks/useCategoryLabel";
import { useI18n } from "@/i18n/useI18n";
import { dueDateFromTerms } from "@/lib/billDue";
import { toIso } from "@/lib/date-iso";
import { currencySymbol, parseAmount } from "@/lib/money";
import type { FinBill, FinCategory, FinPayee } from "@/types/finance.types";

export interface BillFormValues {
  payeeId: string;
  categoryId: string;
  amount: number;
  issuedOn: string;
  dueOn: string;
  reference: string;
  description: string;
  notes: string;
}

interface BillDialogProps {
  open: boolean;
  /** null = create. */
  bill: FinBill | null;
  /** Active suppliers (an edited bill's own supplier is added if it is now inactive). */
  payees: FinPayee[];
  /** Active expense categories. */
  categories: FinCategory[];
  currency: string;
  isSubmitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: BillFormValues) => Promise<boolean>;
}

export function BillDialog({
  open,
  bill,
  payees,
  categories,
  currency,
  isSubmitting,
  onOpenChange,
  onSubmit,
}: BillDialogProps) {
  const { t } = useI18n();
  const categoryLabel = useCategoryLabel();
  const [payeeId, setPayeeId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  const [issuedOn, setIssuedOn] = useState("");
  const [dueOn, setDueOn] = useState("");
  /** Once the due date is touched by hand, supplier terms stop overwriting it. */
  const [dueTouched, setDueTouched] = useState(false);
  const [reference, setReference] = useState("");
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    const today = toIso(new Date());
    setPayeeId(bill?.payee_id ?? "");
    setCategoryId(bill?.category_id ?? "");
    setAmount(bill ? String(bill.amount) : "");
    setIssuedOn(bill?.issued_on ?? today);
    setDueOn(bill?.due_on ?? today);
    setDueTouched(bill !== null);
    setReference(bill?.reference ?? "");
    setDescription(bill?.description ?? "");
    setNotes(bill?.notes ?? "");
  }, [open, bill]);

  const sortedPayees = useMemo(
    () => [...payees].sort((a, b) => a.name.localeCompare(b.name)),
    [payees],
  );
  const sortedCategories = useMemo(
    () =>
      [...categories].sort((a, b) =>
        categoryLabel(a).localeCompare(categoryLabel(b)),
      ),
    [categories, categoryLabel],
  );
  const value = parseAmount(amount);
  const datesInvalid = issuedOn !== "" && dueOn !== "" && dueOn < issuedOn;
  const canSubmit =
    payeeId !== "" &&
    categoryId !== "" &&
    value !== null &&
    value > 0 &&
    issuedOn !== "" &&
    dueOn !== "" &&
    !datesInvalid;

  /** Picking a supplier brings its usual category and payment terms (unless already set by hand). */
  const choosePayee = (id: string) => {
    setPayeeId(id);
    const payee = payees.find((p) => p.id === id);
    if (!payee) return;
    if (
      categoryId === "" &&
      payee.default_category_id &&
      categories.some((c) => c.id === payee.default_category_id)
    ) {
      setCategoryId(payee.default_category_id);
    }
    if (!dueTouched && payee.payment_terms_days !== null)
      setDueOn(dueDateFromTerms(issuedOn, payee.payment_terms_days));
  };

  const changeIssued = (next: string) => {
    setIssuedOn(next);
    const terms = payees.find((p) => p.id === payeeId)?.payment_terms_days;
    if (!dueTouched && next && terms !== null && terms !== undefined)
      setDueOn(dueDateFromTerms(next, terms));
    else if (!dueTouched && next && next > dueOn) setDueOn(next);
  };

  const submit = async () => {
    if (!canSubmit || value === null) return;
    const ok = await onSubmit({
      payeeId,
      categoryId,
      amount: value,
      issuedOn,
      dueOn,
      reference,
      description,
      notes,
    });
    if (ok) onOpenChange(false);
  };

  const terms = payees.find((p) => p.id === payeeId)?.payment_terms_days;

  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={
        bill ? t("finance.bills.editTitle") : t("finance.bills.createTitle")
      }
      description={t("finance.bills.dialogDescription")}
      onSubmit={() => void submit()}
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
            {isSubmitting ? <Spinner size="sm" /> : t("common.save")}
          </Button>
        </>
      }
    >
      <Select
        value={payeeId}
        onValueChange={choosePayee}
        disabled={isSubmitting}
      >
        <SelectTrigger label={t("finance.bills.payee")}>
          <SelectValue placeholder={t("finance.bills.payeePlaceholder")} />
        </SelectTrigger>
        <SelectContent>
          {sortedPayees.map((payee) => (
            <SelectItem key={payee.id} value={payee.id}>
              {payee.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label={`${t("finance.bills.amount")} (${currencySymbol(currency)})`}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          inputMode="decimal"
          disabled={isSubmitting}
        />
        <Input
          label={t("finance.bills.reference")}
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          disabled={isSubmitting}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <DatePicker
          mode="single"
          label={t("finance.bills.issuedOn")}
          value={issuedOn}
          onChange={changeIssued}
          disabled={isSubmitting}
        />
        <DatePicker
          mode="single"
          label={t("finance.bills.dueOn")}
          value={dueOn}
          onChange={(next) => {
            setDueOn(next);
            setDueTouched(true);
          }}
          disabled={isSubmitting}
        />
      </div>
      {datesInvalid ? (
        <p className="-mt-3 text-xs text-destructive" role="alert">
          {t("finance.bills.datesInvalid")}
        </p>
      ) : terms !== null && terms !== undefined ? (
        <p className="-mt-3 text-xs text-muted-foreground">
          {terms === 0
            ? t("finance.bills.termsHintCash")
            : t("finance.bills.termsHint", { days: terms })}
        </p>
      ) : null}

      <Select
        value={categoryId}
        onValueChange={setCategoryId}
        disabled={isSubmitting}
      >
        <SelectTrigger label={t("finance.bills.category")}>
          <SelectValue placeholder={t("finance.bills.categoryPlaceholder")} />
        </SelectTrigger>
        <SelectContent>
          {sortedCategories.map((category) => (
            <SelectItem key={category.id} value={category.id}>
              {categoryLabel(category)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Input
        label={t("finance.bills.description")}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        disabled={isSubmitting}
        maxLength={160}
      />
      <Textarea
        label={t("common.notes")}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        disabled={isSubmitting}
        className="min-h-[72px]"
      />
    </FormSheet>
  );
}
