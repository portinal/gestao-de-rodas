-- Apply after supabase/schema.sql on new projects, or once to an existing project.
-- Safe to re-run: columns, tables, indexes and brand seeds are idempotent.

create table if not exists public.brands (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);
create unique index if not exists brands_name_ci_uidx on public.brands (lower(btrim(name)));
alter table public.brands enable row level security;
drop policy if exists "admins read brands" on public.brands;
create policy "admins read brands" on public.brands for select to authenticated using (public.is_admin());
grant select on public.brands to authenticated;

insert into public.brands(name) values
  ('Apex Wheels'),('Advanti Racing'),('AEZ'),('American Racing'),('ARTUM'),('ATS'),('BAR'),('BBS'),('Binno'),('Black Rhino'),('Braid'),('Borbet'),('BRW'),('BC Forged'),('Dcenti'),('Diesel Wheels'),('Enkei'),('Fifteen52'),('F1R Wheels'),('Forgeline'),('Fuel Off-Road'),('HRE Wheels'),('ICON Alloys'),('Italspeed'),('Japan Racing Wheels'),('Kansei'),('KMC Wheels'),('Konig'),('Kosei'),('KRMAI'),('LF Wheels'),('Mangels'),('Method Race Wheels'),('Monacco Wheels'),('Motegi Racing'),('MSW'),('Noova'),('Niche'),('PDW'),('Petrol Wheels'),('Raceline Wheels'),('RAYS'),('Ramlow Wheels'),('Raw Wheels'),('Rial'),('Rohana Wheels'),('Ronal'),('Rodera'),('Rotiform'),('Scorro'),('Sparco Wheels'),('SSR Wheels'),('TSW'),('Vittoria'),('Volcano Wheels'),('Vossen'),('Vorsteiner'),('WedsSport'),('Vision Wheels'),('WORK Wheels'),('Zeus Wheels'),('Zunky'),('IVR Wheels'),('GT-7'),('OZ Racing'),('MOMO Wheels'),('ASA Wheels'),('Rota Wheels'),('XXR Wheels'),('Moto Metal'),('Pro Comp'),('Tuff A.T.'),('Volk Racing'),('Gram Lights'),('Advan Racing'),('Aodhan'),('Adv.1'),('949 Racing'),('Asanti'),('ANRKY'),('Brixton Forged'),('CCW'),('Cosmis Racing'),('ESR Wheels'),('Ferrada'),('Forgestar'),('JNC Wheels'),('Miro'),('MRR Wheels'),('Neuspeed'),('Titan7'),('Varrstoen'),('Velgen'),('VMR Wheels'),('Voxx Wheels'),('5Zigen'),('Fast Wheels'),('MST Wheels'),('Nankang Wheels')
on conflict do nothing;

alter table public.wheels add column if not exists brand_id uuid references public.brands(id);
alter table public.wheels add column if not exists condition text;
alter table public.wheels add column if not exists pcd2 text;
alter table public.wheels add column if not exists weight_kg numeric(8,3);
alter table public.wheels add column if not exists cost_price numeric(10,2);
alter table public.wheels add column if not exists discount_price numeric(10,2);
alter table public.wheels add column if not exists low_stock_threshold integer not null default 3;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'wheels_condition_check') then
    alter table public.wheels add constraint wheels_condition_check check (condition is null or condition in ('new','used'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'wheels_discount_price_check') then
    alter table public.wheels add constraint wheels_discount_price_check check (discount_price is null or (discount_price > 0 and discount_price < sale_price));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'wheels_low_stock_threshold_check') then
    alter table public.wheels add constraint wheels_low_stock_threshold_check check (low_stock_threshold >= 1);
  end if;
end $$;

create table if not exists public.stock_batches (
  id uuid primary key default gen_random_uuid(),
  wheel_id uuid not null references public.wheels(id),
  quantity_received integer not null check (quantity_received > 0),
  quantity_remaining integer not null check (quantity_remaining >= 0),
  unit_cost numeric(10,2) not null check (unit_cost >= 0),
  photo_path text,
  received_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists stock_batches_wheel_received_idx on public.stock_batches (wheel_id, received_at, id);
alter table public.stock_batches enable row level security;
drop policy if exists "admins read stock batches" on public.stock_batches;
create policy "admins read stock batches" on public.stock_batches for select to authenticated using (public.is_admin());
grant select on public.stock_batches to authenticated;

alter table public.movements add column if not exists stock_batch_id uuid references public.stock_batches(id);
alter table public.movements add column if not exists unit_cost numeric(10,2);
alter table public.movements add column if not exists unit_sale_price numeric(10,2);
alter table public.movements add column if not exists product_snapshot jsonb not null default '{}'::jsonb;

-- Existing quantities become one dated lot per model. Their purchase cost may be unknown.
insert into public.stock_batches(wheel_id, quantity_received, quantity_remaining, unit_cost, received_at, created_by)
select w.id, w.quantity, w.quantity, coalesce(w.cost_price, 0), w.created_at, w.created_by
from public.wheels w
where w.quantity > 0 and not exists (select 1 from public.stock_batches b where b.wheel_id = w.id);

create or replace function public.register_brand(p_name text)
returns public.brands
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_brand public.brands;
begin
  if not public.is_admin() then raise exception 'Acesso restrito à equipe.'; end if;
  if nullif(btrim(p_name), '') is null then raise exception 'Informe o nome da marca.'; end if;
  insert into public.brands(name) values (regexp_replace(btrim(p_name), '\s+', ' ', 'g'))
    on conflict do nothing;
  select * into v_brand from public.brands where lower(btrim(name)) = lower(regexp_replace(btrim(p_name), '\s+', ' ', 'g')) limit 1;
  return v_brand;
end;
$$;
revoke all on function public.register_brand(text) from public;
grant execute on function public.register_brand(text) to authenticated;

drop function if exists public.get_public_catalog();
create function public.get_public_catalog()
returns table (
  id uuid, name text, brand text, condition text, pcd text, pcd2 text, rim text, width text,
  offset text, weight_kg numeric, sale_price numeric, discount_price numeric, photo_path text
)
language sql stable security definer set search_path = public, pg_temp
as $$
  select w.id, w.name, b.name, w.condition, w.pcd, w.pcd2, w.rim, w.width, w.offset,
    w.weight_kg, w.sale_price, w.discount_price, w.photo_path
  from public.wheels w left join public.brands b on b.id = w.brand_id
  where w.quantity > 0
  order by w.created_at desc;
$$;
revoke all on function public.get_public_catalog() from public;
grant execute on function public.get_public_catalog() to anon, authenticated;

drop function if exists public.register_wheel_entry(text,text,text,text,text,integer,numeric,text);
drop function if exists public.register_wheel_entry(uuid,text,uuid,text,text,text,text,text,text,numeric,numeric,numeric,numeric,integer,text,timestamptz);
create function public.register_wheel_entry(
  p_wheel_id uuid, p_name text, p_brand_id uuid, p_condition text, p_pcd text, p_pcd2 text,
  p_rim text, p_width text, p_offset text, p_weight_kg numeric, p_cost_price numeric,
  p_sale_price numeric, p_discount_price numeric, p_quantity integer, p_photo_path text,
  p_received_at timestamptz
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_wheel public.wheels; v_batch public.stock_batches;
begin
  if not public.is_admin() then raise exception 'Acesso restrito à equipe.'; end if;
  if p_quantity < 1 then raise exception 'A quantidade precisa ser maior que zero.'; end if;
  if p_cost_price is null or p_cost_price < 0 then raise exception 'Informe o custo desta entrada.'; end if;
  if p_wheel_id is null then
    if nullif(btrim(p_name), '') is null or nullif(btrim(p_pcd), '') is null or nullif(btrim(p_rim), '') is null or nullif(btrim(p_width), '') is null or nullif(btrim(p_offset), '') is null then
      raise exception 'Preencha nome, furação, aro, tala e offset.';
    end if;
    if p_condition not in ('new','used') then raise exception 'Selecione se a roda é nova ou usada.'; end if;
    if p_brand_id is null or not exists (select 1 from public.brands where id = p_brand_id) then raise exception 'Selecione uma marca cadastrada.'; end if;
    if p_pcd2 is not null and btrim(p_pcd2) = btrim(p_pcd) then raise exception 'A segunda furação deve ser diferente da primeira.'; end if;
    if p_sale_price is null or p_sale_price <= 0 then raise exception 'Informe um preço de venda maior que zero.'; end if;
    if p_discount_price is not null and (p_discount_price <= 0 or p_discount_price >= p_sale_price) then raise exception 'O preço promocional deve ser menor que o preço de venda.'; end if;
    if p_photo_path is null then raise exception 'Adicione uma foto para criar o cadastro do modelo.'; end if;
    insert into public.wheels(name, brand_id, condition, pcd, pcd2, rim, width, offset, weight_kg, cost_price, sale_price, discount_price, quantity, photo_path, created_by)
    values (btrim(p_name), p_brand_id, p_condition, btrim(p_pcd), nullif(btrim(p_pcd2), ''), btrim(p_rim), btrim(p_width), btrim(p_offset), p_weight_kg, p_cost_price, p_sale_price, p_discount_price, 0, p_photo_path, auth.uid())
    returning * into v_wheel;
  else
    select * into v_wheel from public.wheels where id = p_wheel_id for update;
    if not found then raise exception 'O modelo selecionado não existe.'; end if;
    if p_sale_price is not null and p_sale_price > 0 and p_discount_price is not null and p_discount_price >= p_sale_price then raise exception 'O preço promocional deve ser menor que o preço de venda.'; end if;
    update public.wheels set quantity = quantity + p_quantity, cost_price = p_cost_price,
      photo_path = coalesce(p_photo_path, photo_path)
    where id = p_wheel_id returning * into v_wheel;
  end if;

  insert into public.stock_batches(wheel_id, quantity_received, quantity_remaining, unit_cost, photo_path, received_at, created_by)
  values (v_wheel.id, p_quantity, p_quantity, p_cost_price, p_photo_path, coalesce(p_received_at, now()), auth.uid()) returning * into v_batch;
  if p_wheel_id is null then update public.wheels set quantity = p_quantity where id = v_wheel.id returning * into v_wheel; end if;
  insert into public.movements(wheel_id, stock_batch_id, kind, quantity, unit_cost, product_snapshot, created_by)
  values (v_wheel.id, v_batch.id, 'entry', p_quantity, p_cost_price,
    jsonb_build_object('name',v_wheel.name,'brand', (select name from public.brands where id=v_wheel.brand_id),'condition',v_wheel.condition,'pcd',v_wheel.pcd,'pcd2',v_wheel.pcd2,'rim',v_wheel.rim,'width',v_wheel.width,'offset',v_wheel.offset), auth.uid());
  return jsonb_build_object('wheel_id', v_wheel.id, 'batch_id', v_batch.id);
end;
$$;
revoke all on function public.register_wheel_entry(uuid,text,uuid,text,text,text,text,text,text,numeric,numeric,numeric,numeric,integer,text,timestamptz) from public;
grant execute on function public.register_wheel_entry(uuid,text,uuid,text,text,text,text,text,text,numeric,numeric,numeric,numeric,integer,text,timestamptz) to authenticated;

create or replace function public.update_wheel_details(
  p_wheel_id uuid, p_name text, p_brand_id uuid, p_condition text, p_pcd text, p_pcd2 text,
  p_rim text, p_width text, p_offset text, p_weight_kg numeric, p_cost_price numeric,
  p_sale_price numeric, p_discount_price numeric, p_low_stock_threshold integer, p_photo_path text
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then raise exception 'Acesso restrito à equipe.'; end if;
  if nullif(btrim(p_name), '') is null or p_brand_id is null or p_condition not in ('new','used') then raise exception 'Preencha nome, marca e condição.'; end if;
  if p_sale_price is null or p_sale_price <= 0 then raise exception 'Informe um preço de venda maior que zero.'; end if;
  if p_discount_price is not null and (p_discount_price <= 0 or p_discount_price >= p_sale_price) then raise exception 'O preço promocional deve ser menor que o preço de venda.'; end if;
  if p_pcd2 is not null and btrim(p_pcd2) = btrim(p_pcd) then raise exception 'As furações precisam ser diferentes.'; end if;
  update public.wheels set name=btrim(p_name), brand_id=p_brand_id, condition=p_condition,
    pcd=btrim(p_pcd), pcd2=nullif(btrim(p_pcd2),''), rim=btrim(p_rim), width=btrim(p_width),
    offset=btrim(p_offset), weight_kg=p_weight_kg, cost_price=p_cost_price, sale_price=p_sale_price,
    discount_price=p_discount_price, low_stock_threshold=greatest(coalesce(p_low_stock_threshold,3),1),
    photo_path=coalesce(p_photo_path,photo_path)
  where id=p_wheel_id;
  if not found then raise exception 'Roda não encontrada.'; end if;
  -- Old inventory is backfilled at zero because the previous app did not store costs.
  -- Editing the model's default cost fills only active zero-cost lots; dated lots with a known cost stay unchanged.
  if p_cost_price is not null then
    update public.stock_batches set unit_cost=p_cost_price
    where wheel_id=p_wheel_id and quantity_remaining>0 and unit_cost=0;
  end if;
  return jsonb_build_object('updated',true);
end;
$$;
revoke all on function public.update_wheel_details(uuid,text,uuid,text,text,text,text,text,text,numeric,numeric,numeric,numeric,integer,text) from public;
grant execute on function public.update_wheel_details(uuid,text,uuid,text,text,text,text,text,text,numeric,numeric,numeric,numeric,integer,text) to authenticated;

drop function if exists public.record_wheel_exit(uuid);
create function public.record_wheel_exit(p_wheel_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_wheel public.wheels; v_batch public.stock_batches; v_movement_id uuid; v_price numeric;
begin
  if not public.is_admin() then raise exception 'Acesso restrito à equipe.'; end if;
  select * into v_wheel from public.wheels where id=p_wheel_id for update;
  if not found or v_wheel.quantity < 1 then raise exception 'Esta roda não tem unidade disponível.'; end if;
  select * into v_batch from public.stock_batches where wheel_id=p_wheel_id and quantity_remaining>0 order by received_at, id limit 1 for update;
  if not found then raise exception 'O lote de estoque não está sincronizado; solicite uma conferência.'; end if;
  update public.stock_batches set quantity_remaining=quantity_remaining-1 where id=v_batch.id;
  update public.wheels set quantity=quantity-1 where id=p_wheel_id;
  v_price := coalesce(v_wheel.discount_price, v_wheel.sale_price);
  insert into public.movements(wheel_id, stock_batch_id, kind, quantity, unit_cost, unit_sale_price, product_snapshot, created_by)
  values (p_wheel_id, v_batch.id, 'exit', 1, v_batch.unit_cost, v_price,
    jsonb_build_object('name',v_wheel.name,'brand',(select name from public.brands where id=v_wheel.brand_id),'condition',v_wheel.condition,'pcd',v_wheel.pcd,'pcd2',v_wheel.pcd2,'rim',v_wheel.rim,'width',v_wheel.width,'offset',v_wheel.offset), auth.uid())
  returning id into v_movement_id;
  return jsonb_build_object('movement_id',v_movement_id,'batch_id',v_batch.id);
end;
$$;
revoke all on function public.record_wheel_exit(uuid) from public;
grant execute on function public.record_wheel_exit(uuid) to authenticated;

create or replace function public.restore_wheel_exit(p_movement_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_exit public.movements; v_batch_id uuid; v_wheel public.wheels;
begin
  if not public.is_admin() then raise exception 'Acesso restrito à equipe.'; end if;
  select * into v_exit from public.movements where id=p_movement_id and kind='exit' and reversed_at is null for update;
  if not found then raise exception 'Esta saída já foi restaurada ou não existe.'; end if;
  select * into v_wheel from public.wheels where id=v_exit.wheel_id for update;
  v_batch_id := v_exit.stock_batch_id;
  if v_batch_id is null then
    insert into public.stock_batches(wheel_id,quantity_received,quantity_remaining,unit_cost,received_at,created_by)
    values(v_exit.wheel_id,v_exit.quantity,v_exit.quantity,coalesce(v_exit.unit_cost,v_wheel.cost_price,0),v_exit.created_at,auth.uid()) returning id into v_batch_id;
  else
    update public.stock_batches set quantity_remaining=quantity_remaining+v_exit.quantity where id=v_batch_id;
  end if;
  update public.wheels set quantity=quantity+v_exit.quantity where id=v_exit.wheel_id;
  update public.movements set reversed_at=now() where id=v_exit.id;
  insert into public.movements(wheel_id,stock_batch_id,kind,quantity,unit_cost,unit_sale_price,product_snapshot,created_by,reversal_of)
  values(v_exit.wheel_id,v_batch_id,'restore',v_exit.quantity,v_exit.unit_cost,v_exit.unit_sale_price,v_exit.product_snapshot,auth.uid(),v_exit.id);
  return jsonb_build_object('restored',true);
end;
$$;

