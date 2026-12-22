/** Form values of a supplier and how they map to its database columns. */

import type {
  FinPayeeKind,
  PayeeBankAccountType,
  PayeeDocumentType,
} from "@/types/finance.types";

export interface PayeeFormValues {
  name: string;
  kind: FinPayeeKind;
  taxId: string;
  phone: string;
  email: string;
  notes: string;
  isActive: boolean;
  contactName: string;
  address: string;
  serviceDescription: string;
  defaultCategoryId: string | null;
  documentType: PayeeDocumentType | null;
  paymentTermsDays: number | null;
  bankName: string;
  bankAccountType: PayeeBankAccountType | null;
  bankAccountNumber: string;
  bankAccountHolder: string;
  contractStart: string;
  contractEnd: string;
  /** null = none. */
  contractMonthlyAmount: number | null;
}

const orNull = (value: string): string | null =>
  value.trim() === "" ? null : value.trim();

/** Columns of `fin_payees` set by the form (everything but the residential and the active flag). */
export function toPayeeColumns(values: PayeeFormValues) {
  return {
    name: values.name,
    kind: values.kind,
    tax_id: orNull(values.taxId),
    phone: orNull(values.phone),
    email: orNull(values.email),
    notes: orNull(values.notes),
    contact_name: orNull(values.contactName),
    address: orNull(values.address),
    service_description: orNull(values.serviceDescription),
    default_category_id: values.defaultCategoryId,
    document_type: values.documentType,
    payment_terms_days: values.paymentTermsDays,
    bank_name: orNull(values.bankName),
    bank_account_type: values.bankAccountType,
    bank_account_number: orNull(values.bankAccountNumber),
    bank_account_holder: orNull(values.bankAccountHolder),
    contract_start: orNull(values.contractStart),
    contract_end: orNull(values.contractEnd),
    contract_monthly_amount: values.contractMonthlyAmount,
  };
}
