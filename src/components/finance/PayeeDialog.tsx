/**
 * Create or edit a supplier / beneficiary of the residential. Only the name is
 * required; the rest (contact, payment, contract) is grouped in sections so the
 * quick case, "add a supplier while registering an expense", stays short.
 */

import { useEffect, useMemo, useState, type ReactNode } from "react";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useCategoryLabel } from "@/hooks/useCategoryLabel";
import { useI18n } from "@/i18n/useI18n";
import { parseAmount } from "@/lib/money";
import type { PayeeFormValues } from "@/lib/payeeForm";
import { isPlausibleTaxId, taxIdExample, taxIdLabel } from "@/lib/taxId";
import {
  PAYEE_BANK_ACCOUNT_TYPES,
  PAYEE_DOCUMENT_TYPES,
  PAYEE_KINDS,
  PAYEE_PAYMENT_TERMS,
  type FinCategory,
  type FinPayee,
  type FinPayeeKind,
  type PayeeBankAccountType,
  type PayeeDocumentType,
} from "@/types/finance.types";

const NONE = "__none__";

interface PayeeDialogProps {
  open: boolean;
  /** null = create. */
  payee: FinPayee | null;
  /** Categories to pick the usual one from (expense ones are used). */
  categories: FinCategory[];
  /** ISO code of the residential's country: names and checks the tax id. */
  countryCode: string | null;
  isSubmitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: PayeeFormValues) => Promise<boolean>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h4 className="mt-3 border-t pt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground first:mt-0 first:border-t-0 first:pt-0 sm:col-span-2">
        {title}
      </h4>
      {children}
    </>
  );
}

export function PayeeDialog({
  open,
  payee,
  categories,
  countryCode,
  isSubmitting,
  onOpenChange,
  onSubmit,
}: PayeeDialogProps) {
  const { t } = useI18n();
  const categoryLabel = useCategoryLabel();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<FinPayeeKind>("supplier");
  const [taxId, setTaxId] = useState("");
  const [serviceDescription, setServiceDescription] = useState("");
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [defaultCategoryId, setDefaultCategoryId] = useState<string>(NONE);
  const [documentType, setDocumentType] = useState<string>(NONE);
  const [paymentTerms, setPaymentTerms] = useState<string>(NONE);
  const [bankName, setBankName] = useState("");
  const [bankAccountType, setBankAccountType] = useState<string>(NONE);
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [bankAccountHolder, setBankAccountHolder] = useState("");
  const [contractStart, setContractStart] = useState("");
  const [contractEnd, setContractEnd] = useState("");
  const [contractAmount, setContractAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [isActive, setIsActive] = useState(true);

  useEffect(() => {
    if (!open) return;
    setName(payee?.name ?? "");
    setKind(payee?.kind ?? "supplier");
    setTaxId(payee?.tax_id ?? "");
    setServiceDescription(payee?.service_description ?? "");
    setContactName(payee?.contact_name ?? "");
    setPhone(payee?.phone ?? "");
    setEmail(payee?.email ?? "");
    setAddress(payee?.address ?? "");
    setDefaultCategoryId(payee?.default_category_id ?? NONE);
    setDocumentType(payee?.document_type ?? NONE);
    setPaymentTerms(
      payee?.payment_terms_days === null ||
        payee?.payment_terms_days === undefined
        ? NONE
        : String(payee.payment_terms_days),
    );
    setBankName(payee?.bank_name ?? "");
    setBankAccountType(payee?.bank_account_type ?? NONE);
    setBankAccountNumber(payee?.bank_account_number ?? "");
    setBankAccountHolder(payee?.bank_account_holder ?? "");
    setContractStart(payee?.contract_start ?? "");
    setContractEnd(payee?.contract_end ?? "");
    setContractAmount(
      payee?.contract_monthly_amount != null
        ? String(payee.contract_monthly_amount)
        : "",
    );
    setNotes(payee?.notes ?? "");
    setIsActive(payee?.is_active ?? true);
  }, [open, payee]);

  const expenseCategories = useMemo(
    () =>
      categories
        .filter(
          (c) =>
            c.kind === "expense" &&
            (c.is_active || c.id === payee?.default_category_id),
        )
        .sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b))),
    [categories, categoryLabel, payee?.default_category_id],
  );

  const idLabel = taxIdLabel(countryCode);
  const idExample = taxIdExample(countryCode);
  const taxIdLooksWrong = !isPlausibleTaxId(countryCode, taxId);
  const amount =
    contractAmount.trim() === "" ? null : parseAmount(contractAmount);
  const amountInvalid = contractAmount.trim() !== "" && amount === null;
  const datesInvalid =
    contractStart !== "" && contractEnd !== "" && contractEnd < contractStart;
  const canSubmit = name.trim() !== "" && !amountInvalid && !datesInvalid;

  const submit = async () => {
    if (!canSubmit) return;
    const ok = await onSubmit({
      name: name.trim(),
      kind,
      taxId,
      phone,
      email,
      notes,
      isActive,
      contactName,
      address,
      serviceDescription,
      defaultCategoryId: defaultCategoryId === NONE ? null : defaultCategoryId,
      documentType:
        documentType === NONE ? null : (documentType as PayeeDocumentType),
      paymentTermsDays: paymentTerms === NONE ? null : Number(paymentTerms),
      bankName,
      bankAccountType:
        bankAccountType === NONE
          ? null
          : (bankAccountType as PayeeBankAccountType),
      bankAccountNumber,
      bankAccountHolder,
      contractStart,
      contractEnd,
      contractMonthlyAmount: amount,
    });
    if (ok) onOpenChange(false);
  };

  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={
        payee ? t("finance.payee.editTitle") : t("finance.payee.createTitle")
      }
      description={t("finance.payee.description")}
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
      bodyClassName="grid content-start gap-3 space-y-0 sm:grid-cols-2"
    >
      <Section title={t("finance.payee.section.general")}>
        <div className="sm:col-span-2">
          <Input
            label={t("common.name")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={isSubmitting}
            autoFocus
          />
        </div>
        <Select
          value={kind}
          onValueChange={(v) => setKind(v as FinPayeeKind)}
          disabled={isSubmitting}
        >
          <SelectTrigger label={t("common.type")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAYEE_KINDS.map((option) => (
              <SelectItem key={option} value={option}>
                {t(`finance.payeeKind.${option}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div>
          <Input
            label={
              idLabel
                ? `${t("finance.payee.taxId")} (${idLabel})`
                : t("finance.payee.taxId")
            }
            value={taxId}
            onChange={(e) => setTaxId(e.target.value)}
            disabled={isSubmitting}
          />
          {taxIdLooksWrong && idLabel && (
            <p className="mt-1 text-xs text-gates-warning" role="status">
              {t("finance.payee.taxIdLooksWrong", {
                label: idLabel,
                example: idExample ?? "",
              })}
            </p>
          )}
        </div>
        <div className="sm:col-span-2">
          <Input
            label={t("finance.payee.service")}
            value={serviceDescription}
            onChange={(e) => setServiceDescription(e.target.value)}
            disabled={isSubmitting}
            maxLength={120}
          />
        </div>
      </Section>

      <Section title={t("finance.payee.section.contact")}>
        <Input
          label={t("finance.payee.contactName")}
          value={contactName}
          onChange={(e) => setContactName(e.target.value)}
          disabled={isSubmitting}
        />
        <Input
          label={t("common.phone")}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          disabled={isSubmitting}
          inputMode="tel"
        />
        <Input
          label={t("common.email")}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={isSubmitting}
          inputMode="email"
        />
        <Input
          label={t("finance.payee.address")}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          disabled={isSubmitting}
        />
      </Section>

      <Section title={t("finance.payee.section.payment")}>
        <Select
          value={paymentTerms}
          onValueChange={setPaymentTerms}
          disabled={isSubmitting}
        >
          <SelectTrigger label={t("finance.payee.paymentTerms")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>{t("finance.payee.notSet")}</SelectItem>
            {PAYEE_PAYMENT_TERMS.map((days) => (
              <SelectItem key={days} value={String(days)}>
                {days === 0
                  ? t("finance.payee.terms.cash")
                  : t("finance.payee.terms.days", { days })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={documentType}
          onValueChange={setDocumentType}
          disabled={isSubmitting}
        >
          <SelectTrigger label={t("finance.payee.documentType")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>{t("finance.payee.notSet")}</SelectItem>
            {PAYEE_DOCUMENT_TYPES.map((option) => (
              <SelectItem key={option} value={option}>
                {t(`finance.payee.document.${option}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="sm:col-span-2">
          <Select
            value={defaultCategoryId}
            onValueChange={setDefaultCategoryId}
            disabled={isSubmitting}
          >
            <SelectTrigger label={t("finance.payee.defaultCategory")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{t("finance.payee.notSet")}</SelectItem>
              {expenseCategories.map((category) => (
                <SelectItem key={category.id} value={category.id}>
                  {categoryLabel(category)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="mt-1 text-xs text-muted-foreground">
            {t("finance.payee.defaultCategoryHelp")}
          </p>
        </div>
        <Input
          label={t("finance.payee.bankName")}
          value={bankName}
          onChange={(e) => setBankName(e.target.value)}
          disabled={isSubmitting}
        />
        <Select
          value={bankAccountType}
          onValueChange={setBankAccountType}
          disabled={isSubmitting}
        >
          <SelectTrigger label={t("finance.payee.bankAccountType")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>{t("finance.payee.notSet")}</SelectItem>
            {PAYEE_BANK_ACCOUNT_TYPES.map((option) => (
              <SelectItem key={option} value={option}>
                {t(`finance.payee.bankType.${option}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          label={t("finance.payee.bankAccountNumber")}
          value={bankAccountNumber}
          onChange={(e) => setBankAccountNumber(e.target.value)}
          disabled={isSubmitting}
          inputMode="numeric"
        />
        <Input
          label={t("finance.payee.bankAccountHolder")}
          value={bankAccountHolder}
          onChange={(e) => setBankAccountHolder(e.target.value)}
          disabled={isSubmitting}
        />
      </Section>

      <Section title={t("finance.payee.section.contract")}>
        <DatePicker
          mode="single"
          clearable
          label={t("finance.payee.contractStart")}
          value={contractStart}
          onChange={setContractStart}
          disabled={isSubmitting}
        />
        <DatePicker
          mode="single"
          clearable
          label={t("finance.payee.contractEnd")}
          value={contractEnd}
          onChange={setContractEnd}
          disabled={isSubmitting}
          error={
            datesInvalid ? t("finance.payee.contractDatesInvalid") : undefined
          }
        />
        <div className="sm:col-span-2">
          <Input
            label={t("finance.payee.contractAmount")}
            value={contractAmount}
            onChange={(e) => setContractAmount(e.target.value)}
            disabled={isSubmitting}
            inputMode="decimal"
          />
          {amountInvalid && (
            <p className="mt-1 text-xs text-destructive" role="alert">
              {t("finance.budget.invalidAmount")}
            </p>
          )}
        </div>
      </Section>

      <Section title={t("common.notes")}>
        <div className="sm:col-span-2">
          <Textarea
            label={t("common.notes")}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={isSubmitting}
            className="min-h-[88px]"
          />
        </div>
        {payee && (
          <label className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm sm:col-span-2">
            <span className="font-medium">{t("finance.payee.active")}</span>
            <Switch
              checked={isActive}
              onCheckedChange={setIsActive}
              disabled={isSubmitting}
              aria-label={t("finance.payee.active")}
            />
          </label>
        )}
      </Section>
    </FormSheet>
  );
}
