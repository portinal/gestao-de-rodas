-- Execute no SQL Editor do Supabase depois de criar o projeto.
create extension if not exists pgcrypto;

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.wheels (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  pcd text not null,
  rim text not null,
  width text not null,
  offset text not null,
  sale_price numeric(10,2) not null check (sale_price > 0),
  quantity integer not null default 0 check (quantity >= 0),
  photo_path text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create table if not exists public.movements (
  id uuid primary key default gen_random_uuid(),
  wheel_id uuid not null references public.wheels(id),
  kind text not null check (kind in ('entry', 'exit', 'restore')),
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  reversal_of uuid references public.movements(id),
  reversed_at timestamptz
);

create table if not exists public.ai_match_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists ai_match_requests_user_day_idx
  on public.ai_match_requests (user_id, created_at desc);

grant usage on schema public to anon, authenticated;
grant select on public.wheels, public.movements to authenticated;

alter table public.admin_users enable row level security;
alter table public.wheels enable row level security;
alter table public.movements enable row level security;
alter table public.ai_match_requests enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

create policy "admins read wheels" on public.wheels
  for select to authenticated using (public.is_admin());
create policy "admins read movements" on public.movements
  for select to authenticated using (public.is_admin());

create or replace function public.get_public_catalog()
returns table (
  id uuid,
  name text,
  pcd text,
  rim text,
  width text,
  offset text,
  sale_price numeric(10,2),
  photo_path text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select w.id, w.name, w.pcd, w.rim, w.width, w.offset, w.sale_price, w.photo_path
  from public.wheels w
  where w.quantity > 0
  order by w.created_at desc;
$$;
revoke all on function public.get_public_catalog() from public;
grant execute on function public.get_public_catalog() to anon, authenticated;

create or replace function public.register_wheel_entry(
  p_name text, p_pcd text, p_rim text, p_width text, p_offset text,
  p_quantity integer, p_sale_price numeric, p_photo_path text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_wheel public.wheels;
begin
  if not public.is_admin() then raise exception 'Acesso restrito à equipe.'; end if;
  if p_quantity < 1 then raise exception 'A quantidade precisa ser maior que zero.'; end if;
  if p_sale_price <= 0 then raise exception 'Informe um preço maior que zero.'; end if;
  insert into public.wheels(name, pcd, rim, width, offset, quantity, sale_price, photo_path, created_by)
  values (trim(p_name), trim(p_pcd), trim(p_rim), trim(p_width), trim(p_offset), p_quantity, p_sale_price, p_photo_path, auth.uid())
  returning * into v_wheel;
  insert into public.movements(wheel_id, kind, quantity, created_by)
  values (v_wheel.id, 'entry', p_quantity, auth.uid());
  return jsonb_build_object('wheel_id', v_wheel.id);
end;
$$;

create or replace function public.record_wheel_exit(p_wheel_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_movement_id uuid;
begin
  if not public.is_admin() then raise exception 'Acesso restrito à equipe.'; end if;
  update public.wheels set quantity = quantity - 1 where id = p_wheel_id and quantity > 0;
  if not found then raise exception 'A roda não tem unidade disponível.'; end if;
  insert into public.movements(wheel_id, kind, quantity, created_by)
  values (p_wheel_id, 'exit', 1, auth.uid()) returning id into v_movement_id;
  return jsonb_build_object('movement_id', v_movement_id);
end;
$$;

create or replace function public.restore_wheel_exit(p_movement_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_exit public.movements;
begin
  if not public.is_admin() then raise exception 'Acesso restrito à equipe.'; end if;
  select * into v_exit from public.movements
  where id = p_movement_id and kind = 'exit' and reversed_at is null for update;
  if not found then raise exception 'Esta saída já foi restaurada ou não existe.'; end if;
  update public.wheels set quantity = quantity + v_exit.quantity where id = v_exit.wheel_id;
  update public.movements set reversed_at = now() where id = v_exit.id;
  insert into public.movements(wheel_id, kind, quantity, created_by, reversal_of)
  values (v_exit.wheel_id, 'restore', v_exit.quantity, auth.uid(), v_exit.id);
  return jsonb_build_object('restored', true);
end;
$$;

revoke all on function public.register_wheel_entry(text,text,text,text,text,integer,numeric,text) from public;
revoke all on function public.record_wheel_exit(uuid) from public;
revoke all on function public.restore_wheel_exit(uuid) from public;
grant execute on function public.register_wheel_entry(text,text,text,text,text,integer,numeric,text) to authenticated;
grant execute on function public.record_wheel_exit(uuid) to authenticated;
grant execute on function public.restore_wheel_exit(uuid) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wheel-photos', 'wheel-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

create policy "admins upload wheel photos" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'wheel-photos' and public.is_admin()
  );
create policy "admins update wheel photos" on storage.objects
  for update to authenticated using (
    bucket_id = 'wheel-photos' and public.is_admin()
  ) with check (bucket_id = 'wheel-photos' and public.is_admin());
create policy "admins delete wheel photos" on storage.objects
  for delete to authenticated using (
    bucket_id = 'wheel-photos' and public.is_admin()
  );
