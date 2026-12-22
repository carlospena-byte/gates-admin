-- Finance Phase 5a: richer supplier profile.
-- Adds what is needed to pay, contact and account for a supplier: bank account,
-- contact person, address, usual category, service, document type, payment
-- terms and contract validity. All optional: a supplier still only needs a name.

alter table public.fin_payees
  add column if not exists contact_name text,
  add column if not exists address text,
  add column if not exists service_description text,
  add column if not exists default_category_id uuid references public.fin_categories(id) on delete set null,
  add column if not exists document_type text,
  add column if not exists payment_terms_days smallint,
  add column if not exists bank_name text,
  add column if not exists bank_account_type text,
  add column if not exists bank_account_number text,
  add column if not exists bank_account_holder text,
  add column if not exists contract_start date,
  add column if not exists contract_end date,
  add column if not exists contract_monthly_amount numeric(12,2);

alter table public.fin_payees
  add constraint fin_payees_document_type_check
    check (document_type is null or document_type in ('invoice', 'tax_credit', 'simple_receipt', 'none')),
  add constraint fin_payees_payment_terms_check
    check (payment_terms_days is null or payment_terms_days between 0 and 365),
  add constraint fin_payees_bank_account_type_check
    check (bank_account_type is null or bank_account_type in ('checking', 'savings', 'other')),
  add constraint fin_payees_contract_dates_check
    check (contract_start is null or contract_end is null or contract_end >= contract_start),
  add constraint fin_payees_contract_amount_check
    check (contract_monthly_amount is null or contract_monthly_amount >= 0);

-- The usual category must be an expense category of the same residential.
create or replace function public.validate_fin_payee_default_category()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.default_category_id is not null and not exists (
    select 1 from public.fin_categories c
    where c.id = new.default_category_id
      and c.residential_id = new.residential_id
      and c.kind = 'expense'
  ) then
    raise exception 'default category must be an expense category of this residential';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_fin_payee_default_category on public.fin_payees;
create trigger validate_fin_payee_default_category
  before insert or update of default_category_id, residential_id on public.fin_payees
  for each row execute function public.validate_fin_payee_default_category();
