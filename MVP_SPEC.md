# Elshadai's Hardware — POS, Inventory, Expenses & Dashboard
## Full MVP Specification

**Stack:** React (web app) + Supabase (Postgres, Auth, Realtime, RLS)
**Build target:** Codex
**Source data:** `Elshadai_s_Hardware_Musembe_1.xlsx` (67 active inventory items, migrated into this schema — see `02_seed_data.sql`)

---

## 1. Scope Decisions (locked in)

| # | Decision | Detail |
|---|---|---|
| 1 | SKUs | Every product gets a new unique SKU. Old Excel codes (some shared across products) are preserved as `legacy_code` for traceability only. |
| 2 | Sales flow | Multi-item cart, like a real POS. |
| 3 | Discounts | Manual amount or % entered by the cashier per sale (not pre-set discount prices). |
| 4 | Users | Multiple roles with permissions: `owner`, `admin`, `cashier`. |
| 5 | Expenses | Full categorized expense tracking module. |
| 6 | Stock | Auto-deducts immediately when a sale is completed. |
| 7 | Low stock | One global threshold (default 5 units), configurable by owner/admin. |
| 8 | Payments | Cash, M-Pesa, Bank/Card, Credit. |
| 9 | Dashboard | Shows all three: daily snapshot, stock value/low-stock, monthly trends. |
| 10 | Credit sales | Tracked via a customer ledger (running balance owed per customer). |
| 11 | Platform | Web app (browser), works on PC and tablet. |

---

## 2. Roles & Permissions

| Capability | Owner | Admin | Cashier |
|---|---|---|---|
| Make sales (POS/cart) | ✅ | ✅ | ✅ |
| View own sales history | ✅ | ✅ | ✅ |
| View **all** staff's sales | ✅ | ✅ | ❌ |
| View/manage products & categories | ✅ | ✅ | ❌ (view stock levels only at POS) |
| Adjust stock manually | ✅ | ✅ | ❌ |
| Record expenses | ✅ | ✅ | ❌ |
| View expenses | ✅ | ✅ | ❌ |
| View financial dashboard | ✅ | ✅ | ❌ |
| Manage customers / credit ledger | ✅ | ✅ | ✅ (create customer + record credit sale only) |
| Manage staff accounts & roles | ✅ | ❌ | ❌ |
| Change app settings (low-stock threshold) | ✅ | ✅ | ❌ |

This is enforced in two layers:
1. **Database (RLS policies)** — see `01_schema.sql` §9. This is the real security boundary; even if the frontend has a bug, the database refuses unauthorized reads/writes.
2. **Frontend (UI gating)** — hide nav items/buttons a role can't use, so cashiers see a clean, simple POS-only interface.

---

## 3. Database Schema (Supabase / Postgres)

Full schema is in **`01_schema.sql`**. Summary of tables:

| Table | Purpose |
|---|---|
| `staff` | Extends `auth.users` with role + name. |
| `categories` | Product categories (8 seeded from your inventory). |
| `products` | Catalog: SKU, name, category, buying/selling price, stock on hand. |
| `app_settings` | Singleton row: low-stock threshold, currency. |
| `customers` | Name, phone, notes — needed for credit sales. |
| `customer_ledger` | Running balance per customer (+ = owes more, − = paid down). |
| `sales` | One row per checkout/transaction. Header-level totals + payment method. |
| `sale_items` | Line items per sale (product, qty, price snapshot, line discount). |
| `stock_movements` | Audit trail of every stock change (sale, restock, adjustment, void). |
| `expense_categories` | Rent, Utilities, Transport, Wages, Stock Purchase, Equipment, Other. |
| `expenses` | Individual expense entries. |

**Automatic behavior (database triggers — no app code needed):**
- Inserting a `sale_item` → automatically deducts `quantity_on_hand` from `products` and logs a `stock_movements` row.
- Voiding a sale (`sales.status = 'voided'`) → automatically restores stock and logs the reversal.
- Inserting a `sales` row with `payment_method = 'credit'` → automatically creates a `customer_ledger` entry for the amount owed.
- `products.updated_at` auto-updates on every edit.

**Dashboard views (pre-built, just `select * from view_name`):**
- `v_daily_summary` — transactions, total sales, discounts, gross profit, per day.
- `v_monthly_summary` — same, rolled up by month (for trends).
- `v_stock_status` — stock value at cost/retail + `is_low_stock` boolean per product.
- `v_expense_summary_month` — current month's expenses grouped by category.
- `v_net_profit_month` — gross profit minus expenses for the current month.
- `v_customer_balances` — every customer with a non-zero balance owed.

---

## 4. Backend / Business Logic

Most logic lives in the database (triggers + RLS), which keeps the frontend simple and prevents data corruption regardless of which client calls it. The frontend's job is mainly to **orchestrate calls in the right order** and handle a few calculations client-side for instant UI feedback before confirming with the server.

### 4.1 Checkout flow (core transaction)

```
1. Cashier builds cart: search/select products, set quantity per line.
2. Cashier applies discount (flat amount or %) — applies to the whole sale total
   in MVP (simplest, matches "manual discount per sale" decision). Show the
   resulting total live as they type.
3. Cashier selects payment method: Cash / M-Pesa / Bank-Card / Credit.
   - If Credit is selected, customer selection (or quick-create) becomes required.
4. On "Complete Sale":
   a. Insert into `sales` (subtotal, discount_amount, total_amount, total_cost,
      payment_method, customer_id if credit, cashier_id = current user).
   b. Insert one row per cart line into `sale_items`
      (triggers auto-deduct stock + log movement).
   c. If payment_method = 'credit', trigger auto-creates the ledger entry.
   d. Generate `sale_number` (e.g. INV-000123, sequential) — see §4.4.
   e. Show receipt screen / printable summary.
5. If something fails mid-way, roll back via a Postgres function (see §4.2)
   rather than leaving partial rows — do NOT do this as separate unguarded
   client-side inserts.
```

**Important implementation detail:** wrap the whole checkout in a single **Postgres RPC function** (`create_sale(...)`) called via `supabase.rpc('create_sale', {...})`, not as 3 separate client-side inserts. This guarantees atomicity (either the whole sale saves, or none of it does) and is the safest pattern for inventory-affecting transactions. Example signature:

```sql
create or replace function create_sale(
  p_cashier_id uuid,
  p_customer_id uuid,
  p_payment_method payment_method,
  p_discount_amount numeric,
  p_items jsonb  -- [{product_id, quantity, unit_price, unit_cost}, ...]
) returns uuid as $$
declare
  v_sale_id uuid;
  v_subtotal numeric := 0;
  v_total_cost numeric := 0;
  v_sale_number text;
  item jsonb;
begin
  select coalesce(sum((i->>'unit_price')::numeric * (i->>'quantity')::int), 0),
         coalesce(sum((i->>'unit_cost')::numeric * (i->>'quantity')::int), 0)
    into v_subtotal, v_total_cost
    from jsonb_array_elements(p_items) i;

  v_sale_number := 'INV-' || lpad(nextval('sale_number_seq')::text, 6, '0');

  insert into sales (sale_number, cashier_id, customer_id, subtotal,
                      discount_amount, total_amount, total_cost, payment_method)
  values (v_sale_number, p_cashier_id, p_customer_id, v_subtotal,
          p_discount_amount, v_subtotal - p_discount_amount, v_total_cost, p_payment_method)
  returning id into v_sale_id;

  for item in select * from jsonb_array_elements(p_items) loop
    insert into sale_items (sale_id, product_id, quantity, unit_price, unit_cost, line_total)
    values (
      v_sale_id,
      (item->>'product_id')::uuid,
      (item->>'quantity')::int,
      (item->>'unit_price')::numeric,
      (item->>'unit_cost')::numeric,
      (item->>'unit_price')::numeric * (item->>'quantity')::int
    );
  end loop;

  return v_sale_id;
end;
$$ language plpgsql security definer;

create sequence if not exists sale_number_seq start 1;
```

> Include this function in `01_schema.sql` when Codex builds it, or as a follow-up migration — it's the recommended checkout entrypoint. Stock deduction still happens via the existing `sale_items` insert trigger, so it composes cleanly with what's already defined.

### 4.2 Voiding a sale

- Only `owner`/`admin` can void (enforced by RLS on `sales` UPDATE).
- Update `sales.status = 'voided'` → trigger automatically restores stock and logs `void_reversal` movements.
- If the original sale was a credit sale, **also insert a negative `customer_ledger` entry** to reverse the amount owed (handle this in the frontend void action or a second trigger — not automatic by default, since a void might happen for reasons unrelated to repayment).

### 4.3 Stock adjustments (manual)

- Owner/admin only. A simple form: pick product, enter new quantity or +/- delta, optional note.
- Insert directly into `stock_movements` with `movement_type = 'adjustment'`, then update `products.quantity_on_hand` accordingly (do this in one RPC function too, for consistency).

### 4.4 Sale numbering

- Use a Postgres sequence (`sale_number_seq`) formatted as `INV-000001`, `INV-000002`, etc. Sequential, human-readable, safe under concurrent cashiers (sequences are race-free in Postgres).

### 4.5 Customer credit payments (paying down a balance)

- Simple form: select customer, enter amount paid, optional note.
- Insert a **negative** `customer_ledger` entry (e.g. `-1500` for a 1500 KES payment).
- `v_customer_balances` automatically reflects the new balance (it's a live sum).

### 4.6 Low stock detection

- `v_stock_status.is_low_stock` compares each product's `quantity_on_hand` against the single global `app_settings.low_stock_threshold`.
- Dashboard queries this view directly — no extra logic needed.
- Optional nice-to-have (not MVP-blocking): a banner/badge count of low-stock items visible from any screen.

---

## 5. Frontend — Pages & Components

### 5.1 Tech choices
- **React** (Vite recommended for fast Codex iteration) + **Supabase JS client** (`@supabase/supabase-js`).
- **Supabase Auth** (email + password) for login — simplest for a small shop team.
- Simple client-side routing (`react-router-dom`).
- A lightweight UI kit is fine (e.g. Tailwind CSS) — keep it clean and large-tap-target friendly since it'll run on a tablet at the counter.

### 5.2 Pages

| Route | Page | Roles | Purpose |
|---|---|---|---|
| `/login` | Login | all | Email/password via Supabase Auth |
| `/pos` | **Point of Sale (cart)** | all | Default landing page after login for cashiers |
| `/pos/receipt/:saleId` | Receipt / confirmation | all | Shown after checkout, printable |
| `/products` | Product catalog | owner, admin | List, search, filter by category, edit, add new |
| `/products/:id` | Product detail / edit | owner, admin | Edit price, stock, category |
| `/stock` | Stock adjustments | owner, admin | Manual adjustment form + recent stock_movements log |
| `/sales` | Sales history | all (own); owner/admin (all) | Filterable table: date range, cashier, payment method |
| `/sales/:id` | Sale detail | all (own); owner/admin (all) | Line items, void button (owner/admin only) |
| `/customers` | Customers & credit ledger | all (create); owner/admin (full) | List customers, balances owed, record payment |
| `/expenses` | Expenses | owner, admin | List + add expense, filter by category/date |
| `/dashboard` | Financial dashboard | owner, admin | See §5.3 |
| `/staff` | Staff management | owner only | Add/deactivate users, assign roles |
| `/settings` | App settings | owner, admin | Low-stock threshold, currency |

### 5.3 Dashboard layout (per decision #9 — show all three)

A single page, three stacked sections:

1. **Today's Snapshot** (top, most prominent)
   - Total sales, transactions count, gross profit, discounts given — today (from `v_daily_summary` filtered to today, or a dedicated "today" query).
   - Small comparison vs. yesterday (optional nice-to-have).
2. **Stock Health**
   - Total stock value (at cost and at retail) — sum from `v_stock_status`.
   - Low-stock item count + list (badge/red highlight), pulled from `v_stock_status where is_low_stock`.
3. **Monthly Trends**
   - Line/bar chart: sales & profit by day for the current month, or by month for the last 6 months (`v_monthly_summary`).
   - Expense breakdown by category for the month (`v_expense_summary_month`), shown as a simple list or pie chart.
   - Net profit for the month (`v_net_profit_month`) — sales profit minus expenses, the real bottom line.

### 5.4 POS / Cart screen — key UX details

- Product search (by name or SKU) with instant filtering — this is the highest-frequency interaction, make it fast.
- Tap/click to add to cart; cart shows line items with qty +/- steppers.
- Live-updating subtotal as items are added/removed.
- Discount field: toggle between "Amount (KES)" and "Percent (%)", live-recalculates total.
- Payment method selector (Cash / M-Pesa / Bank-Card / Credit).
  - If Credit: customer search/select dropdown becomes required, with a "+ New customer" quick-add inline.
- "Complete Sale" button calls the `create_sale` RPC (§4.1), then navigates to the receipt page.
- Block checkout if any cart item's quantity exceeds current stock — show a clear inline warning rather than letting stock go negative (the DB has a `check (quantity_on_hand >= 0)` constraint as the final safety net, but the UI should never let it get there).

---

## 6. MVP Build Order (recommended for Codex)

This order minimizes rework and lets you test against real data early:

1. **Supabase project setup** — create project, run `01_schema.sql`, then `02_seed_data.sql`.
2. **Auth + staff** — wire up Supabase Auth, create the first `owner` user manually, build login page.
3. **Product catalog (read-only first)** — list/search products from seeded data, confirm RLS works per role.
4. **POS / cart + checkout RPC** — the core value of the app; get this rock solid first.
5. **Sales history** — confirm sales and stock deductions are recording correctly.
6. **Stock adjustments page** — manual correction tooling.
7. **Customers + credit ledger** — credit sale flow end-to-end, payment recording.
8. **Expenses module** — straightforward CRUD against `expenses`.
9. **Dashboard** — once data exists from steps 4–8, build the views/charts.
10. **Staff management + settings** — last, since it's low-frequency admin work.

---

## 7. Files included in this package

| File | Purpose |
|---|---|
| `MVP_SPEC.md` | This document. |
| `01_schema.sql` | Full Supabase schema: tables, types, triggers, views, RLS policies. Run first. |
| `02_seed_data.sql` | Inserts your 67 inventory items (with new unique SKUs) + 8 categories. Run second. |

**Setup steps in Supabase:**
1. Create a project at supabase.com (free tier is fine to start).
2. Go to SQL Editor → paste `01_schema.sql` → Run.
3. Paste `02_seed_data.sql` → Run.
4. Go to Authentication → add your first user (this becomes the `owner` — after creating the auth user, manually insert a matching row into `staff` with `role = 'owner'`).
5. Go to Project Settings → API → copy your Project URL and `anon` public key — these go into the frontend's environment variables (`SUPABASE_URL`, `SUPABASE_ANON_KEY`).
6. Hand `MVP_SPEC.md` + these credentials to Codex to scaffold the React app.

---

## 8. Notes, gaps & things to confirm before/during build

- **Discount scope**: spec applies discount at the *whole-sale* level (simplest, matches what you asked for). If you later want per-line-item discounts, `sale_items.line_discount` already exists in the schema for that — just unused by the MVP checkout flow for now.
- **Receipts**: spec includes an on-screen receipt page; physical printer integration (thermal receipt printers) is out of scope for MVP and would be a fast-follow.
- **Multi-location**: schema assumes one shop/location. Not a blocker now, but worth knowing if you expand to a second branch later — would need a `locations` table and a location_id on products/sales.
- **Reporting exports** (CSV/PDF download of sales or expenses) — not in MVP scope as you described it, but easy to add later directly against the existing views.
- **Sale-level vs line-level void**: MVP only supports voiding an entire sale, not individual line items within a completed sale. Flag if you need partial returns later.
