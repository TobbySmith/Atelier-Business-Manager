-- =====================================================================
-- Atelier Business Manager — Complete Multi-Tenant Supabase Schema
-- Copy and run this entire script in:
-- Supabase Dashboard -> SQL Editor -> New Query -> Run
--
-- Safe to run on both a brand-new project AND an existing Rafotech DB
-- (uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS so existing data stays intact).
-- =====================================================================

-- 1. Platform configuration (system name, fee, trial length, MoMo payment number)
create table if not exists public.platform_config (
  id text primary key,
  system_name text not null default 'Atelier Business Manager',
  monthly_price_rwf numeric not null default 10000,
  trial_days integer not null default 30,
  momo_payment_number text not null default '+250793415218',
  momo_account_name text not null default 'Atelier Business Manager',
  updated_at timestamptz not null default now()
);

insert into public.platform_config (id)
values ('default')
on conflict (id) do nothing;

-- 2. Companies / Tenants table (login credentials + subscription tracking)
create table if not exists public.platform_companies (
  id text primary key,
  name text not null,
  owner_email text not null default '',
  login_email text,
  password_hash text,
  phone text not null default '',
  plan_name text not null default 'Monthly Standard',
  monthly_fee_rwf numeric not null default 10000,
  status text not null default 'trial',
  trial_started_at text not null,
  trial_ends_at text not null,
  current_period_ends_at text not null,
  last_paid_at text,
  created_at text not null,
  updated_at text not null,
  notes text
);

-- Upgrade columns if platform_companies already existed
alter table public.platform_companies
  add column if not exists login_email text;
alter table public.platform_companies
  add column if not exists password_hash text;

-- Enforce unique lowercase login email across companies (ignoring nulls/empty)
create unique index if not exists idx_platform_companies_login_email_unique
  on public.platform_companies (lower(login_email))
  where login_email is not null and length(trim(login_email)) > 0;

create index if not exists idx_platform_companies_status
  on public.platform_companies (status);

-- Seed primary Rafotech company on a 30-day free trial if absent
insert into public.platform_companies (
  id, name, owner_email, phone, plan_name, monthly_fee_rwf, status,
  trial_started_at, trial_ends_at, current_period_ends_at,
  last_paid_at, created_at, updated_at, notes
)
values (
  'rafotech',
  'Rafotech',
  '',
  '',
  'Monthly Standard',
  10000,
  'trial',
  now()::text,
  (now() + interval '30 days')::text,
  (now() + interval '30 days')::text,
  null,
  now()::text,
  now()::text,
  'Primary workspace company enrolled on 30-day trial'
)
on conflict (id) do nothing;

-- 3. Subscription payments table (MoMo / Airtel / Bank / Cash proofs)
create table if not exists public.subscription_payments (
  id text primary key,
  company_id text not null references public.platform_companies(id) on delete cascade,
  company_name text not null,
  amount_rwf numeric not null,
  months_covered integer not null default 1,
  method text not null default 'MTN MoMo',
  momo_number text not null default '+250793415218',
  payer_phone text not null default '',
  reference_code text not null,
  status text not null default 'pending',
  submitted_at text not null,
  verified_at text,
  verified_by text,
  notes text
);

create index if not exists idx_subscription_payments_company
  on public.subscription_payments (company_id);
create index if not exists idx_subscription_payments_submitted
  on public.subscription_payments (submitted_at desc);

-- 4. Multi-tenant Products / Inventory table
create table if not exists public.products (
  id text primary key,
  company_id text not null default 'rafotech',
  name text not null,
  category text not null default 'General',
  purchase_price numeric not null default 0,
  selling_price numeric not null default 0,
  quantity integer not null default 0,
  min_stock_level integer not null default 5,
  supplier text not null default 'Unspecified',
  date_added text not null,
  updated_at timestamptz not null default now()
);

alter table public.products
  add column if not exists company_id text not null default 'rafotech';

-- 5. Multi-tenant Sales transactions table
create table if not exists public.sales (
  id text primary key,
  company_id text not null default 'rafotech',
  date_time text not null,
  product_id text not null,
  product_name text not null,
  quantity integer not null,
  selling_price numeric not null,
  total_sales numeric not null,
  cost_price numeric not null,
  total_cogs numeric not null,
  gross_profit numeric not null,
  payment_method text not null,
  customer_name text,
  notes text,
  updated_at timestamptz not null default now()
);

alter table public.sales
  add column if not exists company_id text not null default 'rafotech';

-- 6. Multi-tenant Inventory purchases table
create table if not exists public.purchases (
  id text primary key,
  company_id text not null default 'rafotech',
  date text not null,
  supplier text not null,
  product_id text not null,
  product_name text not null,
  quantity integer not null,
  unit_price numeric not null,
  total_amount numeric not null,
  payment_method text not null,
  notes text,
  updated_at timestamptz not null default now()
);

alter table public.purchases
  add column if not exists company_id text not null default 'rafotech';

-- 7. Multi-tenant Operating expenses table
create table if not exists public.expenses (
  id text primary key,
  company_id text not null default 'rafotech',
  date text not null,
  category text not null,
  description text not null,
  amount numeric not null,
  payment_method text not null,
  notes text,
  updated_at timestamptz not null default now()
);

alter table public.expenses
  add column if not exists company_id text not null default 'rafotech';

-- 8. Multi-tenant Stock movements ledger table
create table if not exists public.stock_movements (
  id text primary key,
  company_id text not null default 'rafotech',
  date text not null,
  product_id text not null,
  product_name text not null,
  type text not null,
  quantity_change integer not null,
  unit_cost numeric not null,
  total_value_change numeric not null,
  balance_after integer not null,
  reference_id text not null,
  notes text,
  updated_at timestamptz not null default now()
);

alter table public.stock_movements
  add column if not exists company_id text not null default 'rafotech';

-- 9. Multi-tenant Business profile & PIN security settings table
create table if not exists public.business_settings (
  id text primary key,
  company_id text not null default 'rafotech',
  business_name text not null default 'Rafotech',
  logo_data_url text,
  currency text not null default 'RWF',
  date_format text not null default 'YYYY-MM-DD',
  show_rwanda_inflation boolean not null default true,
  theme_mode text not null default 'light',
  pin_hash text,
  updated_at timestamptz not null default now()
);

alter table public.business_settings
  add column if not exists company_id text not null default 'rafotech';
alter table public.business_settings
  add column if not exists show_rwanda_inflation boolean not null default true;
alter table public.business_settings
  add column if not exists theme_mode text not null default 'light';

-- Ensure existing default row belongs to Rafotech
insert into public.business_settings (id, company_id, business_name)
values ('default', 'rafotech', 'Rafotech')
on conflict (id) do update set company_id = coalesce(nullif(public.business_settings.company_id, ''), 'rafotech');

-- 10. Per-company performance indexes
create index if not exists idx_products_company_date on public.products (company_id, date_added desc);
create index if not exists idx_sales_company_date on public.sales (company_id, date_time desc);
create index if not exists idx_sales_date_time on public.sales (date_time desc);
create index if not exists idx_sales_product_id on public.sales (product_id);
create index if not exists idx_purchases_company_date on public.purchases (company_id, date desc);
create index if not exists idx_purchases_date on public.purchases (date desc);
create index if not exists idx_purchases_product_id on public.purchases (product_id);
create index if not exists idx_expenses_company_date on public.expenses (company_id, date desc);
create index if not exists idx_expenses_date on public.expenses (date desc);
create index if not exists idx_stock_movements_company_date on public.stock_movements (company_id, date desc);
create index if not exists idx_stock_movements_date on public.stock_movements (date desc);
create index if not exists idx_stock_movements_product_id on public.stock_movements (product_id);
create index if not exists idx_business_settings_company on public.business_settings (company_id);

-- 11. Strict Row Level Security (private multi-tenant isolation)
-- All direct anon/public browser access is blocked by RLS.
-- The Atelier Business Manager Express server connects using SUPABASE_SERVICE_ROLE_KEY,
-- authenticates each company's session token, filters every query by company_id,
-- and broadcasts real-time updates only to that company's connected devices.
alter table public.platform_config enable row level security;
alter table public.platform_companies enable row level security;
alter table public.subscription_payments enable row level security;
alter table public.products enable row level security;
alter table public.sales enable row level security;
alter table public.purchases enable row level security;
alter table public.expenses enable row level security;
alter table public.stock_movements enable row level security;
alter table public.business_settings enable row level security;

drop policy if exists "Allow realtime read on products" on public.products;
drop policy if exists "Allow realtime read on sales" on public.sales;
drop policy if exists "Allow realtime read on purchases" on public.purchases;
drop policy if exists "Allow realtime read on expenses" on public.expenses;
drop policy if exists "Allow realtime read on stock_movements" on public.stock_movements;

-- 12. Replica identity & Supabase Realtime publication
alter table public.platform_config replica identity full;
alter table public.platform_companies replica identity full;
alter table public.subscription_payments replica identity full;
alter table public.products replica identity full;
alter table public.sales replica identity full;
alter table public.purchases replica identity full;
alter table public.expenses replica identity full;
alter table public.stock_movements replica identity full;
alter table public.business_settings replica identity full;

do $$
declare
  tbl text;
  tables text[] := array[
    'platform_config',
    'platform_companies',
    'subscription_payments',
    'products',
    'sales',
    'purchases',
    'expenses',
    'stock_movements',
    'business_settings'
  ];
begin
  foreach tbl in array tables loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end $$;
