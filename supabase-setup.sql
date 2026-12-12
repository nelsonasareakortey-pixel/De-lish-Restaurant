-- De'lish order system for Supabase. Run the entire script in SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.delish_menu_items (
  id text primary key, name text not null, price numeric(10,2) not null check (price >= 0), active boolean not null default true
);
insert into public.delish_menu_items(id,name,price) values
('assorted-jollof-standard','Assorted Jollof — Standard',100),
('assorted-fried-rice-standard','Assorted Fried Rice — Standard',100),
('assorted-fried-rice-jumbo','Assorted Fried Rice — Jumbo',150),
('jollof-grilled-chicken','Jollof with Grilled Chicken',80),
('banku-tilapia','Banku & Tilapia',120),
('yam-chips-wings','Yam Chips & Chicken Wings',80),
('chicken-shawarma','Chicken Shawarma',70),
('mixed-shawarma','Mixed Shawarma',80),
('beef-kebab','Beef Kebab',45),
('pineapple-ginger-juice','Pineapple & Ginger',30)
on conflict(id) do update set name=excluded.name,price=excluded.price;

create table if not exists public.restaurant_staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'receptionist' check(role in ('receptionist','manager'))
);

create table if not exists public.delish_orders (
  id uuid primary key default gen_random_uuid(), tracking_token uuid not null default gen_random_uuid(),
  customer_name text not null, customer_phone text not null,
  fulfilment text not null check(fulfilment in ('Pickup','Delivery')),
  delivery_address text, latitude double precision, longitude double precision,
  notes text, items jsonb not null, total numeric(10,2) not null check(total >= 0),
  status text not null default 'pending' check(status in ('pending','accepted','rejected','payment_submitted','payment_confirmed','preparing','ready','out_for_delivery','completed')),
  payment_reference text, staff_note text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check ((fulfilment='Pickup') or (latitude is not null and longitude is not null))
);

create or replace function public.delish_is_staff() returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.restaurant_staff where user_id=auth.uid());
$$;

alter table public.delish_orders enable row level security;
alter table public.delish_menu_items enable row level security;
alter table public.restaurant_staff enable row level security;

drop policy if exists "staff read orders" on public.delish_orders;
create policy "staff read orders" on public.delish_orders for select to authenticated using (public.delish_is_staff());
drop policy if exists "staff update orders" on public.delish_orders;
create policy "staff update orders" on public.delish_orders for update to authenticated using (public.delish_is_staff()) with check (public.delish_is_staff());
drop policy if exists "staff read menu" on public.delish_menu_items;
create policy "staff read menu" on public.delish_menu_items for select to authenticated using (public.delish_is_staff());
drop policy if exists "staff manage staff list" on public.restaurant_staff;
create policy "staff read own staff row" on public.restaurant_staff for select to authenticated using (user_id=auth.uid());

grant usage on schema public to anon, authenticated;
grant select, update on public.delish_orders to authenticated;
grant select on public.delish_menu_items to authenticated;
grant select on public.restaurant_staff to authenticated;

create or replace function public.create_delish_order(p_order jsonb)
returns table(order_id uuid, tracking_token uuid)
language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_token uuid; v_items jsonb; v_total numeric(10,2); v_fulfilment text; v_name text; v_phone text; v_item jsonb; v_catalog record; v_qty int;
begin
  v_name:=nullif(trim(p_order->>'customer_name'),''); v_phone:=nullif(trim(p_order->>'customer_phone'),''); v_fulfilment:=p_order->>'fulfilment';
  if v_name is null or v_phone is null then raise exception 'Name and phone number are required'; end if;
  if v_fulfilment not in ('Pickup','Delivery') then raise exception 'Choose pickup or delivery'; end if;
  if v_fulfilment='Delivery' and (p_order->>'latitude' is null or p_order->>'longitude' is null) then raise exception 'Live location is required for delivery'; end if;
  if jsonb_typeof(p_order->'items')<>'array' or jsonb_array_length(p_order->'items')=0 then raise exception 'Your basket is empty'; end if;
  v_items:='[]'::jsonb; v_total:=0;
  for v_item in select value from jsonb_array_elements(p_order->'items') loop
    v_qty:=greatest(0,least(50,(v_item->>'qty')::int));
    select id,name,price into v_catalog from public.delish_menu_items where id=v_item->>'id' and active=true;
    if not found or v_qty<1 then raise exception 'A menu item is unavailable. Please refresh your menu.'; end if;
    v_total:=v_total+(v_catalog.price*v_qty);
    v_items:=v_items||jsonb_build_array(jsonb_build_object('id',v_catalog.id,'name',v_catalog.name,'qty',v_qty,'unit_price',v_catalog.price,'line_total',v_catalog.price*v_qty));
  end loop;
  insert into public.delish_orders(customer_name,customer_phone,fulfilment,delivery_address,latitude,longitude,notes,items,total)
  values(v_name,v_phone,v_fulfilment,nullif(p_order->>'delivery_address',''),nullif(p_order->>'latitude','')::double precision,nullif(p_order->>'longitude','')::double precision,nullif(p_order->>'notes',''),v_items,v_total)
  returning id,tracking_token into v_id,v_token;
  return query select v_id,v_token;
end; $$;

grant execute on function public.create_delish_order(jsonb) to anon, authenticated;

create or replace function public.get_delish_order_status(p_order_id uuid,p_tracking_token uuid)
returns jsonb language sql security definer set search_path=public as $$
 select jsonb_build_object('id',id,'status',status,'items',items,'total',total,'fulfilment',fulfilment,'payment_reference',payment_reference,'staff_note',staff_note,'created_at',created_at)
 from public.delish_orders where id=p_order_id and tracking_token=p_tracking_token;
$$;
grant execute on function public.get_delish_order_status(uuid,uuid) to anon, authenticated;

create or replace function public.submit_delish_payment_reference(p_order_id uuid,p_tracking_token uuid,p_reference text)
returns boolean language plpgsql security definer set search_path=public as $$
declare v_status text;
begin
 if length(trim(coalesce(p_reference,'')))<4 then raise exception 'Enter a valid payment reference'; end if;
 select status into v_status from public.delish_orders where id=p_order_id and tracking_token=p_tracking_token for update;
 if not found then raise exception 'Order not found'; end if;
 if v_status not in ('accepted','payment_submitted') then raise exception 'Payment reference cannot be submitted at this stage'; end if;
 update public.delish_orders set payment_reference=trim(p_reference),status='payment_submitted',updated_at=now() where id=p_order_id;
 return true;
end; $$;
grant execute on function public.submit_delish_payment_reference(uuid,uuid,text) to anon,authenticated;

-- Keep anonymous visitors away from direct table access; customers use the RPCs above.
revoke all on public.delish_orders from anon;
revoke all on public.delish_menu_items from anon;
revoke all on public.restaurant_staff from anon;
