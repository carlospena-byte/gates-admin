/**
 * Register an expense: where the money comes from, how much, what for, who
 * was paid, and the receipt. Mirrors the transfer dialog: the amount is the
 * big field, the account shows its balance, and Enter submits.
 */

import { IconPaperclip, IconPlus, IconX } from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Spinner } from "@/components/LoadingStates";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { FormSheet } from "@/components/finance/FormSheet";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PayeeDialog } from "@/components/finance/PayeeDialog";
import type { PayeeFormValues } from "@/lib/payeeForm";
import type { ApprovalRequest } from "@/components/finance/RequestApprovalDialog";
import { useI18n } from "@/i18n/useI18n";
import { toIso } from "@/lib/date-iso";
import { currencySymbol, formatMoney, parseAmount } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  RECEIPT_MAX_BYTES,
  RECEIPT_MIME_TYPES,
} from "@/services/financeService";
import type {
  ApprovalRow,
  FinAccount,
  FinCategory,
  FinPayee,
  FinPaymentMethod,
  NewExpense,
} from "@/types/finance.types";

const METHODS: FinPaymentMethod[] = [
  "cash",
  "transfer",
  "check",
  "card",
  "other",
];
const NEW_PAYEE = "__new__";
const NO_PAYEE = "__none__";

export interface ExpenseSubmission {
  expense: NewExpense;
  receipts: File[];
}

interface ExpenseDialogProps {
  open: boolean;
  /** Active accounts. */
  accounts: FinAccount[];
  /** Active expense categories, already translated names via `categoryLabel`. */
  categories: FinCategory[];
  categoryLabel: (category: FinCategory) => string;
  /** Active suppliers. */
  payees: FinPayee[];
  initialAccountId?: string | null;
  /** Amounts above this need an approval first; null = no limit for this user. */
  approvalLimit?: number | null;
  /** The owner spends without approval, petty cash cap included. */
  isOwner?: boolean;
  /** The approved request being paid: fills the form and lifts the limit up to its amount. */
  approval?: ApprovalRow | null;
  onRequestApproval?: (request: Partial<ApprovalRequest>) => void;
  /** Country of the residential, for the tax id of a supplier created here. */
  countryCode?: string | null;
  isSubmitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (submission: ExpenseSubmission) => Promise<boolean>;
  /** Creates a supplier from the form; resolves with it (or null on failure). */
  onCreatePayee: (values: PayeeFormValues) => Promise<FinPayee | null>;
}

export function ExpenseDialog({
  open,
  accounts,
  categories,
  categoryLabel,
  payees,
  countryCode = null,
  initialAccountId,
  approvalLimit = null,
  isOwner = false,
  approval = null,
  onRequestApproval,
  isSubmitting,
  onOpenChange,
  onSubmit,
  onCreatePayee,
}: ExpenseDialogProps) {
  const { t } = useI18n();
  const amountRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => toIso(new Date()));
  const [categoryId, setCategoryId] = useState("");
  const [payeeId, setPayeeId] = useState(NO_PAYEE);
  const [description, setDescription] = useState("");
  const [reference, setReference] = useState("");
  const [method, setMethod] = useState<FinPaymentMethod>("cash");
  const [receipts, setReceipts] = useState<File[]>([]);
  const [payeeOpen, setPayeeOpen] = useState(false);
  const [isCreatingPayee, setIsCreatingPayee] = useState(false);

  useEffect(() => {
    if (!open) return;
    const account =
      accounts.find((a) => a.id === initialAccountId) ??
      accounts.find((a) => a.type === "petty_cash") ??
      accounts[0];
    setAccountId(account?.id ?? "");
    setMethod(account?.type === "bank" ? "transfer" : "cash");
    setAmount(approval ? String(approval.amount) : "");
    setDate(toIso(new Date()));
    setCategoryId(approval?.category_id ?? "");
    setPayeeId(approval?.payee_id ?? NO_PAYEE);
    setDescription(approval?.description ?? "");
    setReference("");
    setReceipts([]);
  }, [open, accounts, initialAccountId, approval]);

  const account = accounts.find((a) => a.id === accountId);
  const value = parseAmount(amount);
  const overBalance =
    account !== undefined && value !== null && value > account.balance;
  const cap =
    account?.type === "petty_cash" ? (account.max_expense ?? null) : null;
  // Whichever is lower: the residential's approval limit or the petty cash cap.
  const limits = [approvalLimit, cap].filter((n): n is number => n !== null);
  const limit = isOwner || limits.length === 0 ? null : Math.min(...limits);
  const needsApproval =
    value !== null &&
    (approval ? value > approval.amount : limit !== null && value > limit);
  const canSubmit =
    !needsApproval &&
    Boolean(account) &&
    categoryId !== "" &&
    value !== null &&
    value > 0 &&
    !overBalance &&
    date !== "";
  const currency = account?.currency ?? "USD";

  const sortedCategories = useMemo(
    () =>
      [...categories].sort((a, b) =>
        categoryLabel(a).localeCompare(categoryLabel(b)),
      ),
    [categories, categoryLabel],
  );

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const accepted: File[] = [];
    for (const file of Array.from(list)) {
      if (!RECEIPT_MIME_TYPES.includes(file.type)) {
        toast.error(t("finance.expense.receiptType", { name: file.name }));
      } else if (file.size > RECEIPT_MAX_BYTES) {
        toast.error(t("finance.expense.receiptTooLarge", { name: file.name }));
      } else {
        accepted.push(file);
      }
    }
    setReceipts((prev) => [...prev, ...accepted]);
    if (fileRef.current) fileRef.current.value = "";
  };

  const submit = async () => {
    if (!canSubmit || value === null) return;
    const ok = await onSubmit({
      expense: {
        accountId,
        amount: value,
        date,
        categoryId,
        payeeId: payeeId === NO_PAYEE ? null : payeeId,
        description,
        reference,
        paymentMethod: method,
        approvalId: approval?.id ?? null,
      },
      receipts,
    });
    if (ok) onOpenChange(false);
  };

  /** Picking a supplier fills in its usual category, unless one was already chosen. */
  const choosePayee = (id: string, known?: FinPayee) => {
    setPayeeId(id);
    const usual = (known ?? payees.find((p) => p.id === id))
      ?.default_category_id;
    if (usual && categoryId === "" && categories.some((c) => c.id === usual))
      setCategoryId(usual);
  };

  const createPayee = async (values: PayeeFormValues): Promise<boolean> => {
    setIsCreatingPayee(true);
    const created = await onCreatePayee(values);
    setIsCreatingPayee(false);
    if (!created) return false;
    choosePayee(created.id, created);
    return true;
  };

  return (
    <>
      <FormSheet
        open={open}
        onOpenChange={onOpenChange}
        title={t("finance.expense.title")}
        description={t("finance.expense.description")}
        onSubmit={() => void submit()}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          amountRef.current?.focus();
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
            {needsApproval && onRequestApproval && (
              <Button
                type="button"
                className="sm:min-w-48"
                onClick={() => {
                  onOpenChange(false);
                  onRequestApproval({
                    amount: value ?? undefined,
                    categoryId: categoryId || undefined,
                    payeeId: payeeId === NO_PAYEE ? null : payeeId,
                    description,
                  });
                }}
              >
                {t("finance.approvals.request")}
              </Button>
            )}
            {!(needsApproval && onRequestApproval) && (
              <Button
                type="submit"
                disabled={!canSubmit || isSubmitting}
                className="sm:min-w-48"
              >
                {isSubmitting ? (
                  <Spinner size="sm" />
                ) : value !== null && value > 0 && !overBalance ? (
                  t("finance.expense.submitAmount", {
                    amount: formatMoney(value, currency),
                  })
                ) : (
                  t("finance.expense.submit")
                )}
              </Button>
            )}
          </>
        }
      >
        <Select
          value={accountId}
          onValueChange={(id) => id && setAccountId(id)}
          disabled={isSubmitting}
        >
          <SelectTrigger label={t("finance.expense.account")}>
            <SelectValue>
              {account && (
                <span className="flex w-full min-w-0 items-baseline justify-between gap-3">
                  <span className="truncate">{account.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatMoney(account.balance, account.currency)}
                  </span>
                </span>
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {accounts.map((option) => (
              <SelectItem key={option.id} value={option.id}>
                <span className="flex w-full min-w-0 items-baseline justify-between gap-3">
                  <span className="truncate">{option.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatMoney(option.balance, option.currency)}
                  </span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="space-y-1.5">
          <div
            className={cn(
              "rounded-lg border bg-gates-surface px-4 py-3 ring-offset-background focus-within:ring-2 focus-within:ring-offset-2",
              overBalance
                ? "border-destructive focus-within:ring-destructive"
                : "border-input focus-within:border-ring focus-within:ring-ring",
            )}
          >
            <label
              htmlFor="expense-amount"
              className="text-xs font-medium leading-4 text-muted-foreground"
            >
              {t("finance.expense.amount")}
            </label>
            <div className="flex items-center gap-2">
              <span aria-hidden className="text-2xl text-muted-foreground">
                {currencySymbol(currency)}
              </span>
              <input
                id="expense-amount"
                ref={amountRef}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={isSubmitting}
                aria-invalid={overBalance}
                className="w-full min-w-0 border-0 bg-transparent p-0 text-3xl font-semibold tracking-tight text-foreground outline-none placeholder:text-muted-foreground/50 disabled:cursor-not-allowed"
              />
            </div>
          </div>
          {overBalance ? (
            <p role="alert" className="text-sm text-destructive">
              {t("finance.transfer.exceeds")}
            </p>
          ) : cap !== null && account ? (
            <p className="text-xs text-muted-foreground">
              {t(
                isOwner
                  ? "finance.expense.limitOwner"
                  : "finance.expense.limit",
                { amount: formatMoney(cap, account.currency) },
              )}
            </p>
          ) : null}
        </div>

        {needsApproval && (
          <p
            role="alert"
            className="rounded-lg bg-gates-warning-bg px-3 py-2 text-sm text-gates-warning"
          >
            {approval
              ? t("finance.approvals.overApproved", {
                  amount: formatMoney(approval.amount, currency),
                })
              : t("finance.approvals.needed", {
                  amount: formatMoney(limit ?? 0, currency),
                })}
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            value={categoryId}
            onValueChange={(id) => id && setCategoryId(id)}
            disabled={isSubmitting}
          >
            <SelectTrigger label={t("finance.expense.category")}>
              <SelectValue
                placeholder={t("finance.expense.categoryPlaceholder")}
              />
            </SelectTrigger>
            <SelectContent>
              {sortedCategories.map((category) => (
                <SelectItem key={category.id} value={category.id}>
                  {categoryLabel(category)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DatePicker
            mode="single"
            label={t("finance.expense.date")}
            value={date}
            onChange={setDate}
            disabled={isSubmitting}
          />
        </div>

        <Select
          value={payeeId}
          onValueChange={(id) => {
            if (id === NEW_PAYEE) setPayeeOpen(true);
            else if (id) choosePayee(id);
          }}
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
            <SelectItem value={NEW_PAYEE}>
              <span className="flex items-center gap-1.5 font-medium text-gates-text-brand">
                <IconPlus className="size-4" aria-hidden />{" "}
                {t("finance.expense.newPayee")}
              </span>
            </SelectItem>
          </SelectContent>
        </Select>

        <Input
          label={t("finance.expense.descriptionLabel")}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          disabled={isSubmitting}
          maxLength={200}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label={t("finance.expense.reference")}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            disabled={isSubmitting}
            maxLength={80}
          />
          <Select
            value={method}
            onValueChange={(v) => setMethod(v as FinPaymentMethod)}
            disabled={isSubmitting}
          >
            <SelectTrigger label={t("finance.expense.method")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {METHODS.map((option) => (
                <SelectItem key={option} value={option}>
                  {t(`finance.paymentMethod.${option}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Receipts */}
        <div className="space-y-2">
          <input
            ref={fileRef}
            type="file"
            accept={RECEIPT_MIME_TYPES.join(",")}
            multiple
            capture="environment"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => addFiles(e.target.files)}
          />
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full justify-center border-dashed"
            onClick={() => fileRef.current?.click()}
            disabled={isSubmitting}
          >
            <IconPaperclip className="mr-2 size-4" aria-hidden />{" "}
            {t("finance.expense.attach")}
          </Button>
          <p className="text-xs text-muted-foreground">
            {t("finance.expense.attachHint")}
          </p>
          {receipts.length > 0 && (
            <ul className="space-y-1.5">
              {receipts.map((file, index) => (
                <li
                  key={`${file.name}-${index}`}
                  className="flex items-center justify-between gap-2 rounded-md border bg-gates-surface px-3 py-2 text-sm"
                >
                  <span className="min-w-0 truncate">{file.name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setReceipts((prev) => prev.filter((_, i) => i !== index))
                    }
                    aria-label={t("common.remove")}
                    className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    disabled={isSubmitting}
                  >
                    <IconX className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </FormSheet>

      <PayeeDialog
        open={payeeOpen}
        payee={null}
        categories={categories}
        countryCode={countryCode}
        isSubmitting={isCreatingPayee}
        onOpenChange={setPayeeOpen}
        onSubmit={createPayee}
      />
    </>
  );
}
