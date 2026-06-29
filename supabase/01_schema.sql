-- ============================================================================
-- ELSHADAI'S HARDWARE — POS / INVENTORY / EXPENSES / DASHBOARD
-- Supabase (Postgres) schema — MVP
-- Run this in: Supabase Dashboard → SQL Editor → New query → paste → Run
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. EXTENSIONS
-- ----------------------------------------------------------------------------
create extension if not exists "uuid-ossp";

-- ----------------------------------------------------------------------------
-- 1. ROLES / STAFF
-- Supabase Auth (auth.users) handles login. This table extends each auth
-- user with a role and display info used across the app.
-- ----------------------------------------------------------------------------
create type user_role as enum ('owner', 'admin', 'cashier');

create table staff (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role user_role not null default 'cashier',
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

comment on table staff is 'Extends auth.users with role + display info. One row per login.';

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.staff (id, full_name, phone, role, active)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data->>'full_name', ''),
      split_part(new.email, '@', 1),
      'New staff'
    ),
    nullif(new.raw_user_meta_data->>'phone', ''),
    'cashier',
    true
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Permission notes (enforced in RLS below + app-level UI gating):
--   owner   -> full access: products, sales, expenses, reports, manage staff
--   admin   -> same as owner except cannot manage staff/roles
--   cashier -> can create sales, view products/stock, view own sales history
--              cannot edit products, cannot view expenses, cannot view other
--              cashiers' sales, cannot view full dashboard financials

-- ----------------------------------------------------------------------------
-- 2. PRODUCT CATALOG
-- ----------------------------------------------------------------------------
create table categories (
  id uuid primary key default uuid_generate_v4(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table products (
  id uuid primary key default uuid_generate_v4(),
  sku text not null unique,                 -- new unique SKU (e.g. PPS-0001)
  legacy_code text,                         -- original Excel item code, kept for traceability
  name text not null,
  category_id uuid references categories(id) on delete set null,
  buying_price numeric(12,2) not null check (buying_price >= 0),
  selling_price numeric(12,2) not null check (selling_price >= 0),
  quantity_on_hand integer not null default 0 check (quantity_on_hand >= 0),
  unit text not null default 'pc',          -- pc, kg, ltr, roll, etc.
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_products_sku on products(sku);
create index idx_products_category on products(category_id);
create index idx_products_active on products(active);

comment on column products.buying_price is 'Cost price per unit (KES)';
comment on column products.selling_price is 'Standard list price per unit (KES) before any discount';

-- Global low-stock threshold (single app-wide setting, per MVP decision)
create table app_settings (
  id boolean primary key default true check (id),  -- singleton row trick
  low_stock_threshold integer not null default 5,
  currency text not null default 'KES',
  updated_at timestamptz not null default now()
);
insert into app_settings (id) values (true);

-- ----------------------------------------------------------------------------
-- 3. CUSTOMERS + CREDIT LEDGER
-- ----------------------------------------------------------------------------
create table customers (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  phone text,
  notes text,
  created_at timestamptz not null default now()
);

create index idx_customers_phone on customers(phone);

-- A running ledger of every credit-related event for a customer.
-- Positive amount = customer now owes more (a credit sale)
-- Negative amount = customer paid down their balance
create table customer_ledger (
  id uuid primary key default uuid_generate_v4(),
  customer_id uuid not null references customers(id) on delete cascade,
  sale_id uuid,                              -- nullable: set when entry comes from a credit sale
  amount numeric(12,2) not null,             -- +owe / -payment
  description text,
  created_by uuid references staff(id),
  created_at timestamptz not null default now()
);

create index idx_ledger_customer on customer_ledger(customer_id);

-- ----------------------------------------------------------------------------
-- 4. SALES (CART-BASED)
-- ----------------------------------------------------------------------------
create type payment_method as enum ('cash', 'mpesa', 'bank_card', 'credit');
create type sale_status as enum ('completed', 'voided');

create table sales (
  id uuid primary key default uuid_generate_v4(),
  sale_number text not null unique,          -- human-friendly e.g. INV-000123
  cashier_id uuid not null references staff(id),
  customer_id uuid references customers(id),  -- required only when payment_method = 'credit'
  subtotal numeric(12,2) not null default 0,      -- sum of line items before discount
  discount_amount numeric(12,2) not null default 0,
  total_amount numeric(12,2) not null default 0,  -- subtotal - discount_amount
  total_cost numeric(12,2) not null default 0,    -- sum of buying_price * qty, for profit calc
  payment_method payment_method not null,
  status sale_status not null default 'completed',
  notes text,
  created_at timestamptz not null default now()
);

create index idx_sales_created_at on sales(created_at);
create index idx_sales_cashier on sales(cashier_id);
create index idx_sales_customer on sales(customer_id);
create index idx_sales_payment_method on sales(payment_method);

create table sale_items (
  id uuid primary key default uuid_generate_v4(),
  sale_id uuid not null references sales(id) on delete cascade,
  product_id uuid not null references products(id),
  quantity integer not null check (quantity > 0),
  unit_price numeric(12,2) not null,         -- selling price at time of sale (snapshot)
  unit_cost numeric(12,2) not null,          -- buying price at time of sale (snapshot)
  line_discount numeric(12,2) not null default 0,
  line_total numeric(12,2) not null,         -- (unit_price * quantity) - line_discount
  created_at timestamptz not null default now()
);

create index idx_sale_items_sale on sale_items(sale_id);
create index idx_sale_items_product on sale_items(product_id);

-- ----------------------------------------------------------------------------
-- 5. STOCK MOVEMENTS (audit trail for every quantity change)
-- ----------------------------------------------------------------------------
create type stock_movement_type as enum ('sale', 'restock', 'adjustment', 'void_reversal');

create table stock_movements (
  id uuid primary key default uuid_generate_v4(),
  product_id uuid not null references products(id),
  change_qty integer not null,               -- negative for sale, positive for restock
  movement_type stock_movement_type not null,
  reference_id uuid,                         -- sale_id or null for manual adjustments
  note text,
  created_by uuid references staff(id),
  created_at timestamptz not null default now()
);

create index idx_stock_movements_product on stock_movements(product_id);
create index idx_stock_movements_created_at on stock_movements(created_at);

-- ----------------------------------------------------------------------------
-- 6. EXPENSES
-- ----------------------------------------------------------------------------
create table expense_categories (
  id uuid primary key default uuid_generate_v4(),
  name text not null unique
);

insert into expense_categories (name) values
  ('Rent'), ('Utilities'), ('Transport'), ('Wages'),
  ('Stock Purchase'), ('Equipment'), ('Other');

create table expenses (
  id uuid primary key default uuid_generate_v4(),
  category_id uuid references expense_categories(id),
  amount numeric(12,2) not null check (amount >= 0),
  description text,
  expense_date date not null default current_date,
  recorded_by uuid references staff(id),
  created_at timestamptz not null default now()
);

create index idx_expenses_date on expenses(expense_date);
create index idx_expenses_category on expenses(category_id);

-- ============================================================================
-- 7. TRIGGERS — keep things consistent automatically
-- ============================================================================

-- 7a. updated_at maintenance on products
create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger trg_products_updated_at
before update on products
for each row execute function set_updated_at();

-- 7b. Auto-deduct stock + log movement when a sale_item is inserted
create or replace function handle_sale_item_insert()
returns trigger as $$
begin
  update products
    set quantity_on_hand = quantity_on_hand - new.quantity
    where id = new.product_id;

  insert into stock_movements (product_id, change_qty, movement_type, reference_id, note)
    values (new.product_id, -new.quantity, 'sale', new.sale_id, 'Auto-deduct on sale');

  return new;
end;
$$ language plpgsql;

create trigger trg_sale_item_stock
after insert on sale_items
for each row execute function handle_sale_item_insert();

-- 7c. Reverse stock + log movement when a sale is voided
create or replace function handle_sale_void()
returns trigger as $$
begin
  if new.status = 'voided' and old.status <> 'voided' then
    update products p
      set quantity_on_hand = quantity_on_hand + si.quantity
      from sale_items si
      where si.sale_id = new.id and p.id = si.product_id;

    insert into stock_movements (product_id, change_qty, movement_type, reference_id, note)
      select product_id, quantity, 'void_reversal', new.id, 'Stock restored: sale voided'
      from sale_items where sale_id = new.id;
  end if;
  return new;
end;
$$ language plpgsql;

create trigger trg_sale_void
after update on sales
for each row execute function handle_sale_void();

-- 7d. Auto-create a customer_ledger entry when a credit sale is made
create or replace function handle_credit_sale()
returns trigger as $$
begin
  if new.payment_method = 'credit' and new.customer_id is not null then
    insert into customer_ledger (customer_id, sale_id, amount, description)
    values (new.customer_id, new.id, new.total_amount, 'Credit sale ' || new.sale_number);
  end if;
  return new;
end;
$$ language plpgsql;

create trigger trg_credit_sale
after insert on sales
for each row execute function handle_credit_sale();

-- ============================================================================
-- 8. VIEWS — power the dashboard directly with simple selects
-- ============================================================================

-- 8a. Daily sales & profit snapshot
create or replace view v_daily_summary as
select
  date(s.created_at) as sale_date,
  count(distinct s.id) as transactions,
  sum(s.total_amount) as total_sales,
  sum(s.discount_amount) as total_discounts,
  sum(s.total_amount - s.total_cost) as gross_profit
from sales s
where s.status = 'completed'
group by date(s.created_at)
order by sale_date desc;

-- 8b. Monthly trends
create or replace view v_monthly_summary as
select
  date_trunc('month', s.created_at)::date as sale_month,
  sum(s.total_amount) as total_sales,
  sum(s.discount_amount) as total_discounts,
  sum(s.total_amount - s.total_cost) as gross_profit,
  count(distinct s.id) as transactions
from sales s
where s.status = 'completed'
group by date_trunc('month', s.created_at)
order by sale_month desc;

-- 8c. Current stock value + low stock flag
create or replace view v_stock_status as
select
  p.id, p.sku, p.name, p.quantity_on_hand, p.buying_price, p.selling_price,
  p.quantity_on_hand * p.buying_price as stock_value_at_cost,
  p.quantity_on_hand * p.selling_price as stock_value_at_retail,
  (p.quantity_on_hand <= (select low_stock_threshold from app_settings limit 1)) as is_low_stock
from products p
where p.active = true;

-- 8d. Expense summary by category, current month
create or replace view v_expense_summary_month as
select
  ec.name as category,
  sum(e.amount) as total_amount,
  count(*) as entry_count
from expenses e
join expense_categories ec on ec.id = e.category_id
where date_trunc('month', e.expense_date) = date_trunc('month', current_date)
group by ec.name
order by total_amount desc;

-- 8e. Net profit (sales profit minus expenses), current month
create or replace view v_net_profit_month as
select
  (select coalesce(sum(total_amount - total_cost), 0) from sales
     where status = 'completed'
     and date_trunc('month', created_at) = date_trunc('month', current_date)) as gross_profit,
  (select coalesce(sum(amount), 0) from expenses
     where date_trunc('month', expense_date) = date_trunc('month', current_date)) as total_expenses,
  (select coalesce(sum(total_amount - total_cost), 0) from sales
     where status = 'completed'
     and date_trunc('month', created_at) = date_trunc('month', current_date))
  -
  (select coalesce(sum(amount), 0) from expenses
     where date_trunc('month', expense_date) = date_trunc('month', current_date)) as net_profit;

-- 8f. Customer balances owed (credit ledger rollup)
create or replace view v_customer_balances as
select
  c.id as customer_id,
  c.name,
  c.phone,
  coalesce(sum(cl.amount), 0) as balance_owed
from customers c
left join customer_ledger cl on cl.customer_id = c.id
group by c.id, c.name, c.phone
having coalesce(sum(cl.amount), 0) <> 0
order by balance_owed desc;

-- ============================================================================
-- 9. ROW LEVEL SECURITY (RLS)
-- ============================================================================

alter table staff enable row level security;
alter table categories enable row level security;
alter table products enable row level security;
alter table app_settings enable row level security;
alter table customers enable row level security;
alter table customer_ledger enable row level security;
alter table sales enable row level security;
alter table sale_items enable row level security;
alter table stock_movements enable row level security;
alter table expenses enable row level security;
alter table expense_categories enable row level security;

-- Helper: get current user's role
create or replace function current_role_name()
returns user_role as $$
  select role from staff where id = auth.uid();
$$ language sql stable security definer;

-- staff: everyone can read their own row + owners/admins can read all
create policy staff_select on staff for select
  using (id = auth.uid() or current_role_name() in ('owner','admin'));
create policy staff_owner_manage on staff for all
  using (current_role_name() = 'owner');

-- categories & products: all logged-in staff can read; only owner/admin can write
create policy categories_read on categories for select using (auth.uid() is not null);
create policy categories_write on categories for insert with check (current_role_name() in ('owner','admin'));
create policy categories_update on categories for update using (current_role_name() in ('owner','admin'));

create policy products_read on products for select using (auth.uid() is not null);
create policy products_write on products for insert with check (current_role_name() in ('owner','admin'));
create policy products_update on products for update using (current_role_name() in ('owner','admin'));
create policy products_delete on products for delete using (current_role_name() in ('owner','admin'));

create policy app_settings_read on app_settings for select using (auth.uid() is not null);
create policy app_settings_write on app_settings for update using (current_role_name() in ('owner','admin'));

-- customers + ledger: all staff can read/create customers at POS; owner/admin manage ledger payments
create policy customers_read on customers for select using (auth.uid() is not null);
create policy customers_write on customers for insert with check (auth.uid() is not null);
create policy ledger_read on customer_ledger for select using (auth.uid() is not null);
create policy ledger_write on customer_ledger for insert with check (current_role_name() in ('owner','admin'));

-- sales: cashiers see their own; owner/admin see all; creation goes through create_sale RPC
create policy sales_select on sales for select
  using (cashier_id = auth.uid() or current_role_name() in ('owner','admin'));
create policy sales_insert on sales for insert with check (false);
create policy sales_update on sales for update using (current_role_name() in ('owner','admin'));

create policy sale_items_select on sale_items for select
  using (exists (select 1 from sales s where s.id = sale_id
                 and (s.cashier_id = auth.uid() or current_role_name() in ('owner','admin'))));
create policy sale_items_insert on sale_items for insert with check (false);

create policy stock_movements_read on stock_movements for select using (current_role_name() in ('owner','admin'));
create policy stock_movements_write on stock_movements for insert with check (current_role_name() in ('owner','admin'));

-- expenses: owner/admin only (cashiers should not see financial expense data)
create policy expenses_all on expenses for all using (current_role_name() in ('owner','admin'));
create policy expense_categories_read on expense_categories for select using (auth.uid() is not null);

-- ============================================================================
-- 10. RPC FUNCTIONS — atomic business actions used by the frontend
-- ============================================================================

create sequence if not exists sale_number_seq start 1;

create or replace function create_sale(
  p_cashier_id uuid,
  p_customer_id uuid,
  p_payment_method payment_method,
  p_discount_amount numeric,
  p_items jsonb
) returns uuid as $$
declare
  v_sale_id uuid;
  v_subtotal numeric := 0;
  v_total_cost numeric := 0;
  v_sale_number text;
  item jsonb;
  v_product products%rowtype;
  v_quantity integer;
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Sale must include at least one item';
  end if;

  if p_cashier_id <> auth.uid() and current_role_name() not in ('owner', 'admin') then
    raise exception 'Cannot create a sale for another cashier';
  end if;

  if p_payment_method = 'credit' and p_customer_id is null then
    raise exception 'Credit sales require a customer';
  end if;

  for item in select * from jsonb_array_elements(p_items) loop
    v_quantity := (item->>'quantity')::int;

    if v_quantity is null or v_quantity <= 0 then
      raise exception 'Sale quantities must be positive';
    end if;

    select * into v_product
    from products
    where id = (item->>'product_id')::uuid
      and active = true
    for update;

    if v_product.id is null then
      raise exception 'Product not found or inactive';
    end if;

    if v_product.quantity_on_hand < v_quantity then
      raise exception 'Insufficient stock for %: requested %, available %',
        v_product.name, v_quantity, v_product.quantity_on_hand;
    end if;

    v_subtotal := v_subtotal + (v_product.selling_price * v_quantity);
    v_total_cost := v_total_cost + (v_product.buying_price * v_quantity);
  end loop;

  if p_discount_amount < 0 or p_discount_amount > v_subtotal then
    raise exception 'Discount amount is invalid';
  end if;

  v_sale_number := 'INV-' || lpad(nextval('sale_number_seq')::text, 6, '0');

  insert into sales (
    sale_number,
    cashier_id,
    customer_id,
    subtotal,
    discount_amount,
    total_amount,
    total_cost,
    payment_method
  )
  values (
    v_sale_number,
    p_cashier_id,
    p_customer_id,
    v_subtotal,
    p_discount_amount,
    v_subtotal - p_discount_amount,
    v_total_cost,
    p_payment_method
  )
  returning id into v_sale_id;

  for item in select * from jsonb_array_elements(p_items) loop
    v_quantity := (item->>'quantity')::int;

    select * into v_product
    from products
    where id = (item->>'product_id')::uuid;

    insert into sale_items (
      sale_id,
      product_id,
      quantity,
      unit_price,
      unit_cost,
      line_total
    )
    values (
      v_sale_id,
      v_product.id,
      v_quantity,
      v_product.selling_price,
      v_product.buying_price,
      v_product.selling_price * v_quantity
    );
  end loop;

  return v_sale_id;
end;
$$ language plpgsql security definer;

create or replace function adjust_stock(
  p_product_id uuid,
  p_new_quantity integer,
  p_note text default null
) returns void as $$
declare
  v_old_quantity integer;
  v_change integer;
begin
  if current_role_name() not in ('owner', 'admin') then
    raise exception 'Only owner/admin users can adjust stock';
  end if;

  if p_new_quantity < 0 then
    raise exception 'Stock quantity cannot be negative';
  end if;

  select quantity_on_hand into v_old_quantity
  from products
  where id = p_product_id
  for update;

  if v_old_quantity is null then
    raise exception 'Product not found';
  end if;

  v_change := p_new_quantity - v_old_quantity;

  update products
  set quantity_on_hand = p_new_quantity
  where id = p_product_id;

  insert into stock_movements (
    product_id,
    change_qty,
    movement_type,
    note,
    created_by
  )
  values (
    p_product_id,
    v_change,
    'adjustment',
    coalesce(p_note, 'Manual stock adjustment'),
    auth.uid()
  );
end;
$$ language plpgsql security definer;

create or replace function record_customer_payment(
  p_customer_id uuid,
  p_amount numeric,
  p_note text default null
) returns uuid as $$
declare
  v_ledger_id uuid;
begin
  if current_role_name() not in ('owner', 'admin') then
    raise exception 'Only owner/admin users can record customer payments';
  end if;

  if p_amount <= 0 then
    raise exception 'Payment amount must be positive';
  end if;

  insert into customer_ledger (
    customer_id,
    amount,
    description,
    created_by
  )
  values (
    p_customer_id,
    -p_amount,
    coalesce(p_note, 'Customer payment'),
    auth.uid()
  )
  returning id into v_ledger_id;

  return v_ledger_id;
end;
$$ language plpgsql security definer;

create or replace function void_sale(
  p_sale_id uuid,
  p_note text default null
) returns void as $$
declare
  v_sale sales%rowtype;
begin
  if current_role_name() not in ('owner', 'admin') then
    raise exception 'Only owner/admin users can void sales';
  end if;

  select * into v_sale
  from sales
  where id = p_sale_id
  for update;

  if v_sale.id is null then
    raise exception 'Sale not found';
  end if;

  if v_sale.status = 'voided' then
    return;
  end if;

  update sales
  set status = 'voided',
      notes = coalesce(p_note, notes)
  where id = p_sale_id;

  if v_sale.payment_method = 'credit' and v_sale.customer_id is not null then
    insert into customer_ledger (
      customer_id,
      sale_id,
      amount,
      description,
      created_by
    )
    values (
      v_sale.customer_id,
      v_sale.id,
      -v_sale.total_amount,
      'Void reversal ' || v_sale.sale_number,
      auth.uid()
    );
  end if;
end;
$$ language plpgsql security definer;

-- ============================================================================
-- END OF SCHEMA
-- ============================================================================
