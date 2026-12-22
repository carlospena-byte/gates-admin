/** Create or edit a monthly recurring expense (payroll, rent, a fixed service...). */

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
import { useCategoryLabel } from "@/hooks/useCategoryLabel";
import { useI18n } from "@/i18n/useI18n";
import { toIso } from "@/lib/date-iso";
import { currencySymbol, parseAmount } from "@/lib/money";
import type {
  FinCategory,
  FinPayee,
  FinRecurring,
  RecurringInput,
} from "@/types/finance.types";

interface RecurringDialogProps {
  open: boolean;
  /** null = create. */
  recurring: FinRecurring | null;
  /** Active suppliers (the edited template's own is added if it is now inactive). */
  payees: FinPayee[];
  /** Active expense categories. */
  categories: FinCategory[];
  currency: string;
  isSubmitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: RecurringInput) => Promise<boolean>;
}

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

export function RecurringDialog({
  open,
  recurring,
  payees,
  categories,
  currency,
  isSubmitting,
  onOpenChange,
  onSubmit,
}: RecurringDialogProps) {
  const { t } = useI18n();
  const categoryLabel = useCategoryLabel();
  const [payeeId, setPayeeId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [day, setDay] = useState("1");
  const [startOn, setStartOn] = useState("");
  const [endOn, setEndOn] = useState("");

  useEffect(() => {
    if (!open) return;
    setPayeeId(recurring?.payee_id ?? "");
    setCategoryId(recurring?.category_id ?? "");
    setAmount(recurring ? String(recurring.amount) : "");
    setDescription(recurring?.description ?? "");
    setDay(String(recurring?.day_of_month ?? 1));
    setStartOn(recurring?.start_on ?? toIso(new Date()));
    setEndOn(recurring?.end_on ?? "");
  }, [open, recurring]);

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
  const datesInvalid = startOn !== "" && endOn !== "" && endOn < startOn;
  const canSubmit =
    payeeId !== "" &&
    categoryId !== "" &&
    value !== null &&
    value > 0 &&
    startOn !== "" &&
    !datesInvalid;

  /** Picking a supplier brings its usual category and its contract amount, unless already filled in. */
  const choosePayee = (id: string) => {
    setPayeeId(id);
    const payee = payees.find((p) => p.id === id);
    if (!payee) return;
    if (
      categoryId === "" &&
      payee.default_category_id &&
      categories.some((c) => c.id === payee.default_category_id)
    )
      setCategoryId(payee.default_category_id);
    if (amount.trim() === "" && payee.contract_monthly_amount !== null)
      setAmount(String(payee.contract_monthly_amount));
    if (description.trim() === "" && payee.service_description)
      setDescription(payee.service_description);
  };

  const submit = async () => {
    if (!canSubmit || value === null) return;
    const ok = await onSubmit({
      payeeId,
      categoryId,
      amount: value,
      description,
      dayOfMonth: Number(day),
      startOn,
      endOn: endOn === "" ? null : endOn,
    });
    if (ok) onOpenChange(false);
  };

  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={
        recurring
          ? t("finance.recurring.editTitle")
          : t("finance.recurring.createTitle")
      }
      description={t("finance.recurring.dialogDescription")}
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
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label={`${t("finance.bills.amount")} (${currencySymbol(currency)})`}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          inputMode="decimal"
          disabled={isSubmitting}
        />
        <Select value={day} onValueChange={setDay} disabled={isSubmitting}>
          <SelectTrigger label={t("finance.recurring.day")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DAYS.map((d) => (
              <SelectItem key={d} value={String(d)}>
                {d}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {Number(day) > 28 && (
        <p className="-mt-3 text-xs text-muted-foreground">
          {t("finance.recurring.dayHint")}
        </p>
      )}
      <Input
        label={t("finance.bills.description")}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        disabled={isSubmitting}
        maxLength={160}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <DatePicker
          mode="single"
          label={t("finance.recurring.startOn")}
          value={startOn}
          onChange={setStartOn}
          disabled={isSubmitting}
        />
        <DatePicker
          mode="single"
          clearable
          label={t("finance.recurring.endOn")}
          value={endOn}
          onChange={setEndOn}
          disabled={isSubmitting}
        />
      </div>
      {datesInvalid && (
        <p className="-mt-3 text-xs text-destructive" role="alert">
          {t("finance.payee.contractDatesInvalid")}
        </p>
      )}
    </FormSheet>
  );
}
