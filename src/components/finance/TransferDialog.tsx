/**
 * Moves money between two active accounts of the same currency.
 *
 * Built to be filled in a few seconds: pick the two accounts (balances shown,
 * swap with one click), type the amount or tap "Full balance", and see what
 * both balances will be before confirming. Enter submits.
 */

import { IconArrowRight, IconArrowsUpDown } from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { FormSheet } from "@/components/finance/FormSheet";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/LoadingStates";
import { toIso } from "@/lib/date-iso";
import {
  currencySymbol,
  formatMoney,
  parseAmount,
  roundCents,
} from "@/lib/money";
import { cn } from "@/lib/utils";
import type { FinAccount, NewTransfer } from "@/types/finance.types";

interface TransferDialogProps {
  open: boolean;
  /** Active accounts. */
  accounts: FinAccount[];
  /** Account to preselect as the source. */
  initialFromId?: string | null;
  /** Account to preselect as the destination (e.g. the petty cash being topped up). */
  initialToId?: string | null;
  /** Amount to prefill. */
  initialAmount?: number | null;
  /** True for a petty-cash top-up: marks the transfer and changes the title. */
  replenishment?: boolean;
  isSubmitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (transfer: NewTransfer) => Promise<boolean>;
}

/** Account name with its balance, for the select triggers and options. */
function AccountOption({ account }: { account: FinAccount }) {
  return (
    <span className="flex w-full min-w-0 items-baseline justify-between gap-3">
      <span className="truncate">{account.name}</span>
      <span className="shrink-0 text-xs text-muted-foreground">
        {formatMoney(account.balance, account.currency)}
      </span>
    </span>
  );
}

export function TransferDialog({
  open,
  accounts,
  initialFromId,
  initialToId,
  initialAmount,
  replenishment = false,
  isSubmitting,
  onOpenChange,
  onSubmit,
}: TransferDialogProps) {
  const { t } = useI18n();
  const amountRef = useRef<HTMLInputElement>(null);
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => toIso(new Date()));
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) return;
    const from = accounts.find((a) => a.id === initialFromId) ?? accounts[0];
    setFromId(from?.id ?? "");
    const preferredTo = accounts.find(
      (a) =>
        a.id === initialToId &&
        a.id !== from?.id &&
        a.currency === from?.currency,
    );
    setToId(
      preferredTo?.id ??
        accounts.find((a) => a.id !== from?.id && a.currency === from?.currency)
          ?.id ??
        "",
    );
    setAmount(initialAmount && initialAmount > 0 ? String(initialAmount) : "");
    setDate(toIso(new Date()));
    setNote("");
  }, [open, accounts, initialFromId, initialToId, initialAmount]);

  const from = accounts.find((a) => a.id === fromId);
  const to = accounts.find((a) => a.id === toId);
  // Only same-currency destinations: there is no exchange rate yet.
  const destinations = useMemo(
    () =>
      accounts.filter(
        (a) => a.id !== fromId && from && a.currency === from.currency,
      ),
    [accounts, fromId, from],
  );
  const hasTwo = accounts.some((a) =>
    accounts.some((b) => b.id !== a.id && b.currency === a.currency),
  );

  const value = parseAmount(amount);
  // The database is the authority (it also checks the transfer date), but there's no point
  // letting the user submit more than the account holds today.
  const exceeds = from !== undefined && value !== null && value > from.balance;
  const canSubmit =
    Boolean(from && to) &&
    fromId !== toId &&
    value !== null &&
    value > 0 &&
    !exceeds &&
    date !== "";
  const currency = from?.currency ?? "USD";

  const handleFromChange = (id: string) => {
    setFromId(id);
    const source = accounts.find((a) => a.id === id);
    if (
      toId === id ||
      accounts.find((a) => a.id === toId)?.currency !== source?.currency
    ) {
      setToId(
        accounts.find((a) => a.id !== id && a.currency === source?.currency)
          ?.id ?? "",
      );
    }
  };

  // Radix Select reports "" when its value changes to an option it hasn't registered yet (it
  // happens on swap), so empty values from the selects are ignored above.
  const swap = () => {
    setFromId(toId);
    setToId(fromId);
  };

  const handleSubmit = async () => {
    if (!canSubmit || value === null) return;
    const ok = await onSubmit({
      fromAccountId: fromId,
      toAccountId: toId,
      amount: value,
      date,
      note,
      isReplenishment: replenishment,
    });
    if (ok) onOpenChange(false);
  };

  // What both balances will be once the transfer goes through.
  const moved = value !== null && value > 0 && !exceeds ? value : 0;
  const preview = [
    { account: from, after: from ? roundCents(from.balance - moved) : 0 },
    { account: to, after: to ? roundCents(to.balance + moved) : 0 },
  ];

  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={
        replenishment
          ? t("finance.transfer.replenishTitle")
          : t("finance.transfer.title")
      }
      description={
        hasTwo
          ? t("finance.transfer.description")
          : t("finance.transfer.needTwo")
      }
      onSubmit={hasTwo ? () => void handleSubmit() : undefined}
      onOpenAutoFocus={(event) => {
        // Land on the amount: it's the one thing every transfer needs typed.
        event.preventDefault();
        amountRef.current?.focus();
      }}
      footer={
        hasTwo ? (
          <>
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
              disabled={!canSubmit || isSubmitting}
              className="sm:min-w-44"
            >
              {isSubmitting ? (
                <Spinner size="sm" />
              ) : value !== null && value > 0 && !exceeds ? (
                t("finance.transfer.submitAmount", {
                  amount: formatMoney(value, currency),
                })
              ) : (
                t("finance.transfer.submit")
              )}
            </Button>
          </>
        ) : undefined
      }
    >
      {hasTwo && (
        <>
          {/* Route: from / to, with a swap button on the side. */}
          <div className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-2">
            <Select
              value={fromId}
              onValueChange={(id) => id && handleFromChange(id)}
              disabled={isSubmitting}
            >
              <SelectTrigger label={t("finance.transfer.from")}>
                <SelectValue>
                  {from && <AccountOption account={from} />}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {accounts.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    <AccountOption account={account} />
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              type="button"
              variant="outline"
              size="icon"
              className="row-span-2 col-start-2 row-start-1 size-10 rounded-full"
              onClick={swap}
              disabled={isSubmitting || !to}
              aria-label={t("finance.transfer.swap")}
              title={t("finance.transfer.swap")}
            >
              <IconArrowsUpDown className="size-4" />
            </Button>

            <Select
              value={toId}
              onValueChange={(id) => id && setToId(id)}
              disabled={isSubmitting}
            >
              <SelectTrigger label={t("finance.transfer.to")}>
                <SelectValue>
                  {to && <AccountOption account={to} />}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {destinations.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    <AccountOption account={account} />
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Amount: the main field, big, with a one-tap "full balance". */}
          <div className="space-y-1.5">
            <div
              className={cn(
                "rounded-lg border bg-gates-surface px-4 py-3 ring-offset-background focus-within:ring-2 focus-within:ring-offset-2",
                exceeds
                  ? "border-destructive focus-within:ring-destructive"
                  : "border-input focus-within:border-ring focus-within:ring-ring",
              )}
            >
              <label
                htmlFor="transfer-amount"
                className="text-xs font-medium leading-4 text-muted-foreground"
              >
                {t("finance.transfer.amount")}
              </label>
              <div className="flex items-center gap-2">
                <span aria-hidden className="text-2xl text-muted-foreground">
                  {currencySymbol(currency)}
                </span>
                <input
                  id="transfer-amount"
                  ref={amountRef}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  disabled={isSubmitting}
                  aria-invalid={exceeds}
                  className="w-full min-w-0 border-0 bg-transparent p-0 text-3xl font-semibold tracking-tight text-foreground outline-none placeholder:text-muted-foreground/50 disabled:cursor-not-allowed"
                />
                {from && from.balance > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0 rounded-full"
                    onClick={() => setAmount(String(from.balance))}
                    disabled={isSubmitting}
                  >
                    {t("finance.transfer.useAll")}
                  </Button>
                )}
              </div>
            </div>
            {exceeds && (
              <p role="alert" className="text-sm text-destructive">
                {t("finance.transfer.exceeds")}
              </p>
            )}
          </div>

          {/* Date + note */}
          <DatePicker
            mode="single"
            label={t("finance.transfer.date")}
            value={date}
            onChange={setDate}
            disabled={isSubmitting}
          />
          <Textarea
            label={t("finance.transfer.note")}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            disabled={isSubmitting}
          />

          {/* Result preview */}
          <div className="space-y-2 rounded-lg border border-border bg-gates-surface p-3">
            <p className="text-xs font-medium text-muted-foreground">
              {t("finance.transfer.after")}
            </p>
            {preview.map(({ account, after }) =>
              account ? (
                <div
                  key={account.id}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <span className="min-w-0 truncate font-medium">
                    {account.name}
                  </span>
                  <span className="flex shrink-0 items-center gap-2 tabular-nums">
                    <span className="text-muted-foreground">
                      {formatMoney(account.balance, account.currency)}
                    </span>
                    <IconArrowRight
                      className="size-3.5 text-muted-foreground"
                      aria-hidden
                    />
                    <span
                      className={cn(
                        "font-semibold",
                        moved > 0 && "text-foreground",
                      )}
                    >
                      {formatMoney(after, account.currency)}
                    </span>
                  </span>
                </div>
              ) : null,
            )}
          </div>
        </>
      )}
    </FormSheet>
  );
}
