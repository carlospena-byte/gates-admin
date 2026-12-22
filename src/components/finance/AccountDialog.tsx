/**
 * Create or edit a finance account. The opening balance + date are the
 * starting point of the account: movements dated earlier are not counted.
 */

import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { FieldInfo, WithInfo } from "@/components/finance/FieldInfo";
import { AccountHistory } from "@/components/finance/AccountHistory";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { DatePicker } from "@/components/ui/date-picker";
import { Spinner } from "@/components/LoadingStates";
import { toIso } from "@/lib/date-iso";
import { parseAmount } from "@/lib/money";
import type {
  FinAccount,
  FinAccountType,
  ResidentialMember,
} from "@/types/finance.types";

const CREATABLE_TYPES: FinAccountType[] = [
  "bank",
  "cash",
  "petty_cash",
  "reserve",
  "other",
];

export interface AccountFormValues {
  name: string;
  type: FinAccountType;
  bankName: string;
  accountRef: string;
  openingBalance: number;
  openingDate: string;
  isActive: boolean;
  isBilling: boolean;
  /** Petty cash only (null otherwise). */
  floatAmount: number | null;
  maxExpense: number | null;
  custodianId: string | null;
}

interface AccountDialogProps {
  open: boolean;
  /** null = create. */
  account: FinAccount | null;
  /** Type preselected when creating. */
  defaultType?: FinAccountType;
  /** Members of the residential: the petty-cash custodian must be one of them. */
  members: ResidentialMember[];
  currency: string;
  /** True when this account is currently the one billing payments land in. */
  isBillingAccount: boolean;
  /** Preselect "receives billing payments" (the first account of a residential). */
  suggestBilling: boolean;
  isSubmitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: AccountFormValues) => Promise<boolean>;
}

export function AccountDialog({
  open,
  account,
  defaultType,
  members,
  currency,
  isBillingAccount,
  suggestBilling,
  isSubmitting,
  onOpenChange,
  onSubmit,
}: AccountDialogProps) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [type, setType] = useState<FinAccountType>("bank");
  const [bankName, setBankName] = useState("");
  const [accountRef, setAccountRef] = useState("");
  const [openingBalance, setOpeningBalance] = useState("0");
  const [openingDate, setOpeningDate] = useState(() => toIso(new Date()));
  const [isActive, setIsActive] = useState(true);
  const [isBilling, setIsBilling] = useState(false);
  const [floatAmount, setFloatAmount] = useState("");
  const [maxExpense, setMaxExpense] = useState("");
  const [custodianId, setCustodianId] = useState("");

  useEffect(() => {
    if (!open) return;
    setName(account?.name ?? "");
    setType(account?.type ?? defaultType ?? "bank");
    setFloatAmount(
      account?.float_amount != null ? String(account.float_amount) : "",
    );
    setMaxExpense(
      account?.max_expense != null ? String(account.max_expense) : "",
    );
    setCustodianId(account?.custodian_user_id ?? "");
    setBankName(account?.bank_name ?? "");
    setAccountRef(account?.account_ref ?? "");
    setOpeningBalance(String(account?.opening_balance ?? 0));
    setOpeningDate(account?.opening_date ?? toIso(new Date()));
    setIsActive(account?.is_active ?? true);
    setIsBilling(account ? isBillingAccount : suggestBilling);
  }, [open, account, defaultType, isBillingAccount, suggestBilling]);

  const balance = parseAmount(openingBalance);
  // Negative opening balances (overdrafts) aren't supported yet.
  const isPetty = type === "petty_cash";
  const floatValue = parseAmount(floatAmount);
  const maxValue = maxExpense.trim() === "" ? null : parseAmount(maxExpense);
  const pettyValid =
    !isPetty ||
    (custodianId !== "" &&
      floatValue !== null &&
      floatValue > 0 &&
      (maxExpense.trim() === "" || (maxValue !== null && maxValue > 0)));
  const canSubmit =
    name.trim() !== "" && balance !== null && openingDate !== "" && pettyValid;
  const typeOptions =
    account && !CREATABLE_TYPES.includes(account.type)
      ? [account.type, ...CREATABLE_TYPES]
      : CREATABLE_TYPES;

  const handleSubmit = async () => {
    if (!canSubmit || balance === null) return;
    const ok = await onSubmit({
      name: name.trim(),
      type,
      bankName: bankName.trim(),
      accountRef: accountRef.trim(),
      openingBalance: balance,
      openingDate,
      isActive,
      isBilling: isBilling && isActive,
      floatAmount: isPetty ? floatValue : null,
      maxExpense: isPetty ? maxValue : null,
      custodianId: isPetty ? custodianId : null,
    });
    if (ok) onOpenChange(false);
  };

  const section = (title: string, children: React.ReactNode) => (
    <section className="space-y-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
  const showBank = type === "bank" || type === "reserve" || type === "other";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 p-0 sm:max-w-lg"
        // Escape closes an open (i) explanation first, not the whole sheet.
        onEscapeKeyDown={(event) => {
          if (document.querySelector("[data-field-info]"))
            event.preventDefault();
        }}
      >
        <SheetHeader className="space-y-1 border-b px-5 pb-4 pt-5 pr-14 text-left sm:px-6">
          <SheetTitle>
            {account
              ? t("finance.account.editTitle")
              : t("finance.account.createTitle")}
          </SheetTitle>
          <SheetDescription>
            {t("finance.account.currency", { currency })}
          </SheetDescription>
        </SheetHeader>

        <form
          id="account-form"
          className="flex-1 space-y-7 overflow-y-auto px-5 py-5 sm:px-6"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSubmit();
          }}
        >
          {section(
            t("finance.account.section.details"),
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <WithInfo text={t("finance.account.hint.name")}>
                  <Input
                    label={t("finance.account.name")}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={isSubmitting}
                    className="pr-10"
                  />
                </WithInfo>
              </div>
              <div className={showBank ? undefined : "sm:col-span-2"}>
                <WithInfo text={t("finance.account.hint.type")} right="right-9">
                  <Select
                    value={type}
                    onValueChange={(v) => v && setType(v as FinAccountType)}
                    disabled={isSubmitting}
                  >
                    <SelectTrigger label={t("finance.account.type")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {typeOptions.map((option) => (
                        <SelectItem key={option} value={option}>
                          {t(`finance.accountType.${option}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </WithInfo>
              </div>
              {showBank && (
                <>
                  <WithInfo text={t("finance.account.hint.bankName")}>
                    <Input
                      label={t("finance.account.bankName")}
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      disabled={isSubmitting}
                      className="pr-10"
                    />
                  </WithInfo>
                  <div className="sm:col-span-2">
                    <Input
                      label={t("finance.account.ref")}
                      value={accountRef}
                      onChange={(e) => setAccountRef(e.target.value)}
                      disabled={isSubmitting}
                    />
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t("finance.account.refHelp")}
                    </p>
                  </div>
                </>
              )}
            </div>,
          )}

          {isPetty &&
            section(
              t("finance.account.section.pettyCash"),
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <WithInfo
                    text={t("finance.account.hint.custodian")}
                    right="right-9"
                  >
                    <Select
                      value={custodianId}
                      onValueChange={(v) => v && setCustodianId(v)}
                      disabled={isSubmitting}
                    >
                      <SelectTrigger label={t("finance.account.custodian")}>
                        <SelectValue
                          placeholder={t(
                            "finance.account.custodianPlaceholder",
                          )}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {members.map((member) => (
                          <SelectItem
                            key={member.user_id}
                            value={member.user_id}
                          >
                            {member.name ?? member.email}
                            <span className="ml-2 text-xs text-muted-foreground">
                              {member.email}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </WithInfo>
                </div>
                <WithInfo text={t("finance.account.hint.float")}>
                  <Input
                    label={t("finance.account.float")}
                    inputMode="decimal"
                    value={floatAmount}
                    onChange={(e) => setFloatAmount(e.target.value)}
                    disabled={isSubmitting}
                    className="pr-10"
                  />
                </WithInfo>
                <WithInfo text={t("finance.account.hint.maxExpense")}>
                  <Input
                    label={t("finance.account.maxExpense")}
                    inputMode="decimal"
                    value={maxExpense}
                    onChange={(e) => setMaxExpense(e.target.value)}
                    disabled={isSubmitting}
                    placeholder={t("common.optional")}
                    className="pr-10"
                  />
                </WithInfo>
              </div>,
            )}

          {section(
            t("finance.account.section.opening"),
            <div className="grid gap-3 sm:grid-cols-2">
              <WithInfo text={t("finance.account.hint.openingBalance")}>
                <Input
                  label={t("finance.account.openingBalance")}
                  inputMode="decimal"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                  disabled={isSubmitting}
                  className="pr-10"
                />
              </WithInfo>
              <DatePicker
                mode="single"
                label={t("finance.account.openingDate")}
                value={openingDate}
                onChange={setOpeningDate}
                disabled={isSubmitting}
              />
              <p className="flex items-start gap-1 text-xs text-muted-foreground sm:col-span-2">
                <span>{t("finance.account.openingHelp")}</span>
                <FieldInfo
                  text={t("finance.account.hint.openingDate")}
                  className="-mt-1"
                />
              </p>
            </div>,
          )}

          {section(
            t("finance.account.section.options"),
            <div className="divide-y rounded-lg border">
              <label className="flex items-center justify-between gap-3 p-3 text-sm">
                <span className="flex items-center gap-1 font-medium">
                  {t("finance.account.active")}
                  <FieldInfo text={t("finance.account.hint.active")} />
                </span>
                <Switch
                  checked={isActive}
                  onCheckedChange={setIsActive}
                  disabled={isSubmitting}
                  aria-label={t("finance.account.active")}
                />
              </label>
              <label className="flex items-center justify-between gap-3 p-3 text-sm">
                <span>
                  <span className="flex items-center gap-1 font-medium">
                    {t("finance.account.billing")}
                    <FieldInfo text={t("finance.account.hint.billing")} />
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {t("finance.account.billingHelp")}
                  </span>
                </span>
                <Switch
                  checked={isBilling && isActive}
                  onCheckedChange={setIsBilling}
                  disabled={isSubmitting || !isActive}
                  aria-label={t("finance.account.billing")}
                />
              </label>
            </div>,
          )}

          {account && (
            <AccountHistory
              accountId={account.id}
              currency={account.currency}
            />
          )}
        </form>

        <div className="flex flex-col-reverse gap-2 border-t bg-background px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            form="account-form"
            disabled={!canSubmit || isSubmitting}
          >
            {isSubmitting ? <Spinner size="sm" /> : t("common.save")}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
