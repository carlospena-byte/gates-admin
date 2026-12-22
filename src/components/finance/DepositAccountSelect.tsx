/**
 * Picks the finance account a billing payment is deposited into. Renders
 * nothing while finance isn't activated (no accounts), so Billing looks the
 * same as before for residentials that don't use it.
 */

import { useI18n } from "@/i18n/useI18n";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { FinAccount } from "@/types/finance.types";

interface DepositAccountSelectProps {
  accounts: FinAccount[];
  value: string;
  onChange: (accountId: string) => void;
  disabled?: boolean;
}

export function DepositAccountSelect({
  accounts,
  value,
  onChange,
  disabled,
}: DepositAccountSelectProps) {
  const { t } = useI18n();
  if (accounts.length === 0) return null;

  return (
    <div className="sm:col-span-2">
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger label={t("billing.payment.account")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {accounts.map((account) => (
            <SelectItem key={account.id} value={account.id}>
              {account.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="mt-1 text-xs text-muted-foreground">
        {t("billing.payment.accountHelp")}
      </p>
    </div>
  );
}
