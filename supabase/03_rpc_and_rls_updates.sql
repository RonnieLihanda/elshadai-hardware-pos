-- ============================================================================
-- Follow-up patch: RPC functions + tighter write policies
-- Run after 01_schema.sql and 02_seed_data.sql if the base schema already exists.
-- ============================================================================

create sequence if not exists sale_number_seq start 1;

drop policy if exists ledger_write on customer_ledger;
drop policy if exists sales_insert on sales;
drop policy if exists sale_items_insert on sale_items;
drop policy if exists stock_movements_write on stock_movements;

create policy ledger_write on customer_ledger for insert
  with check (current_role_name() in ('owner','admin'));

create policy sales_insert on sales for insert
  with check (false);

create policy sale_items_insert on sale_items for insert
  with check (false);

create policy stock_movements_write on stock_movements for insert
  with check (current_role_name() in ('owner','admin'));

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

grant execute on function create_sale(uuid, uuid, payment_method, numeric, jsonb) to authenticated;
grant execute on function adjust_stock(uuid, integer, text) to authenticated;
grant execute on function record_customer_payment(uuid, numeric, text) to authenticated;
grant execute on function void_sale(uuid, text) to authenticated;

notify pgrst, 'reload schema';
