# Elshadai Hardware POS

React + Supabase MVP for POS, inventory, credit customers, expenses, staff roles, and dashboard reporting.

## Local App

```bash
npm install
npm run dev -- --host 127.0.0.1
```

Open `http://127.0.0.1:5173/`.

Without Supabase credentials the app runs in demo mode with fallback data. To connect real data, create `.env` from `.env.example`:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-public-anon-key
```

## Supabase Setup

Run these in the Supabase SQL Editor in order:

1. `supabase/01_schema.sql`
2. `supabase/02_seed_data.sql`

Then create the first user in Supabase Authentication and insert the matching staff row:

```sql
insert into staff (id, full_name, role, active)
values ('AUTH_USER_UUID_HERE', 'Owner Name', 'owner', true);
```

## Important Database Entry Points

Use RPCs for business actions:

- `create_sale(...)`: atomic checkout, locks product rows, checks stock, uses database prices, creates sale items, deducts stock, and records credit ledger entries.
- `adjust_stock(...)`: owner/admin stock adjustment with movement log.
- `record_customer_payment(...)`: owner/admin customer balance payment.
- `void_sale(...)`: owner/admin sale void with stock restore and credit reversal.

Direct `sales`, `sale_items`, `stock_movements`, and ledger writes are restricted by RLS so the frontend cannot bypass the transaction rules.

## Checks

```bash
npm run lint
npm run build
```

The Vite production build currently warns about bundle size because this MVP ships Recharts and the full app in one route bundle. It is safe for development; code-splitting can be added later.
