-- Country per residential + where each country pays Vecinoo.
--   * residentials.country_code (ISO 3166-1 alpha-2). Admin-only, like the other billing columns.
--   * platform_payment_accounts: several bank/cash accounts per country, managed by platform admins.
--   * platform_contacts: one support contact per country.
-- Everything is billed in USD, so accounts carry no currency.

alter table public.residentials
  add column if not exists country_code text not null default 'SV';

alter table public.residentials
  drop constraint if exists residentials_country_code_check;
alter table public.residentials
  add constraint residentials_country_code_check check (country_code ~ '^[A-Z]{2}$');

create or replace function public.guard_residential_negotiated_price()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is null or public.is_platform_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.price_per_unit_override is not null or new.price_note is not null or new.unit_limit is not null then
      raise exception 'Only platform admins can set the negotiated price or unit limit';
    end if;
  elsif new.price_per_unit_override is distinct from old.price_per_unit_override
     or new.price_note is distinct from old.price_note
     or new.unit_limit is distinct from old.unit_limit
     or new.trial_ends_at is distinct from old.trial_ends_at
     or new.billing_from is distinct from old.billing_from
     or new.country_code is distinct from old.country_code then
    raise exception 'Only platform admins can change the price, unit limit, trial or country';
  end if;
  return new;
end;
$$;

create table if not exists public.platform_payment_accounts (
  id uuid primary key default gen_random_uuid(),
  country_code text not null check (country_code ~ '^[A-Z]{2}$'),
  label text not null,
  kind text not null default 'bank_transfer'
    check (kind in ('bank_transfer', 'deposit', 'cash', 'other')),
  bank_name text,
  account_holder text,
  account_number text,
  account_type text,
  instructions text,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_platform_payment_accounts_country
  on public.platform_payment_accounts (country_code, sort_order);

drop trigger if exists update_platform_payment_accounts_updated_at on public.platform_payment_accounts;
create trigger update_platform_payment_accounts_updated_at before update on public.platform_payment_accounts
for each row execute function public.update_updated_at_column();

create table if not exists public.platform_contacts (
  country_code text primary key check (country_code ~ '^[A-Z]{2}$'),
  whatsapp text,
  email text,
  phone text,
  hours text,
  message text,
  updated_at timestamptz not null default now()
);

drop trigger if exists update_platform_contacts_updated_at on public.platform_contacts;
create trigger update_platform_contacts_updated_at before update on public.platform_contacts
for each row execute function public.update_updated_at_column();

alter table public.platform_payment_accounts enable row level security;
alter table public.platform_contacts enable row level security;

drop policy if exists "platform_payment_accounts: platform admin all" on public.platform_payment_accounts;
create policy "platform_payment_accounts: platform admin all"
  on public.platform_payment_accounts for all to authenticated
  using ((select public.is_platform_admin()))
  with check ((select public.is_platform_admin()));

drop policy if exists "platform_contacts: platform admin all" on public.platform_contacts;
create policy "platform_contacts: platform admin all"
  on public.platform_contacts for all to authenticated
  using ((select public.is_platform_admin()))
  with check ((select public.is_platform_admin()));

grant select, insert, update, delete on public.platform_payment_accounts to authenticated;
grant select, insert, update, delete on public.platform_contacts to authenticated;
