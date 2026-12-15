/** Where residentials pay Vecinoo, per country (platform_payment_accounts / platform_contacts). Billed in USD. */

export const PAYMENT_ACCOUNT_KINDS = ["bank_transfer", "deposit", "cash", "other"] as const;
export type PaymentAccountKind = (typeof PAYMENT_ACCOUNT_KINDS)[number];

export interface PaymentAccount {
  id: string;
  country_code: string;
  label: string;
  kind: PaymentAccountKind;
  bank_name: string | null;
  account_holder: string | null;
  account_number: string | null;
  account_type: string | null;
  instructions: string | null;
  is_active: boolean;
  sort_order: number;
}

export type PaymentAccountInput = Omit<PaymentAccount, "id" | "sort_order"> & { id?: string };

export interface PlatformContact {
  country_code: string;
  whatsapp: string | null;
  email: string | null;
  phone: string | null;
  hours: string | null;
  message: string | null;
}
