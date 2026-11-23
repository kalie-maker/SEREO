-- TABLEFLOW — autorización y Row Level Security

-- ---------------------------------------------------------------------------
-- Helpers de autorización (SECURITY DEFINER para evitar recursión en RLS)
-- ---------------------------------------------------------------------------
create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid());
$$;

create or replace function public.member_role_of(p_restaurant_id uuid)
returns public.member_role
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.restaurant_members m
  where m.restaurant_id = p_restaurant_id
    and m.user_id = auth.uid()
    and m.active
  limit 1;
$$;

create or replace function public.has_restaurant_role(p_restaurant_id uuid, p_roles public.member_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.member_role_of(p_restaurant_id) = any (p_roles), false);
$$;

create or replace function public.is_restaurant_member(p_restaurant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.member_role_of(p_restaurant_id) is not null;
$$;

revoke all on function public.is_platform_admin() from public, anon;
revoke all on function public.member_role_of(uuid) from public, anon;
revoke all on function public.has_restaurant_role(uuid, public.member_role[]) from public, anon;
revoke all on function public.is_restaurant_member(uuid) from public, anon;
grant execute on function public.is_platform_admin() to authenticated, service_role;
grant execute on function public.member_role_of(uuid) to authenticated, service_role;
grant execute on function public.has_restaurant_role(uuid, public.member_role[]) to authenticated, service_role;
grant execute on function public.is_restaurant_member(uuid) to authenticated, service_role;
revoke all on function public.gen_token() from public, anon;
grant execute on function public.gen_token() to authenticated, service_role; -- usada como DEFAULT de tables.qr_token

-- ---------------------------------------------------------------------------
-- Privilegios: anon no accede a ninguna tabla. El cliente final (CUSTOMER)
-- solo interactúa a través del servidor Next.js, que invoca funciones
-- validadas con la clave de servicio.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on functions from anon, public;

-- authenticated: por defecto solo lectura; la escritura se concede tabla a tabla
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from authenticated;
grant select on all tables in schema public to authenticated;

-- Escritura directa permitida (siempre filtrada por RLS)
grant insert, update, delete on public.categories to authenticated;
grant insert, update, delete on public.products to authenticated;
grant insert, delete on public.product_allergens to authenticated;
grant update (primary_color, ordering_enabled, welcome_message, max_pending_orders_per_session)
  on public.restaurant_settings to authenticated;
grant insert (restaurant_id, label, number, sort_order, active) on public.tables to authenticated;
grant update (label, number, sort_order, active) on public.tables to authenticated;
grant delete on public.tables to authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.platform_admins enable row level security;
alter table public.restaurants enable row level security;
alter table public.restaurant_settings enable row level security;
alter table public.restaurant_members enable row level security;
alter table public.tables enable row level security;
alter table public.table_sessions enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.allergens enable row level security;
alter table public.product_allergens enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_events enable row level security;
alter table public.service_requests enable row level security;
alter table public.payments enable row level security;
alter table public.audit_logs enable row level security;

-- platform_admins
create policy platform_admins_self on public.platform_admins
  for select to authenticated using (user_id = (select auth.uid()));

-- restaurants (escritura solo vía funciones)
create policy restaurants_select on public.restaurants
  for select to authenticated
  using (public.is_restaurant_member(id) or public.is_platform_admin());

-- restaurant_settings
create policy settings_select on public.restaurant_settings
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
create policy settings_update on public.restaurant_settings
  for update to authenticated
  using (public.has_restaurant_role(restaurant_id, array['OWNER']::public.member_role[]))
  with check (public.has_restaurant_role(restaurant_id, array['OWNER']::public.member_role[]));

-- restaurant_members: cada miembro ve a su equipo; el superadmin ve todo
create policy members_select on public.restaurant_members
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_restaurant_member(restaurant_id) or public.is_platform_admin());

-- tables
create policy tables_select on public.tables
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
create policy tables_insert on public.tables
  for insert to authenticated
  with check (public.has_restaurant_role(restaurant_id, array['OWNER']::public.member_role[]));
create policy tables_update on public.tables
  for update to authenticated
  using (public.has_restaurant_role(restaurant_id, array['OWNER']::public.member_role[]))
  with check (public.has_restaurant_role(restaurant_id, array['OWNER']::public.member_role[]));
create policy tables_delete on public.tables
  for delete to authenticated
  using (public.has_restaurant_role(restaurant_id, array['OWNER']::public.member_role[]));

-- table_sessions
create policy sessions_select on public.table_sessions
  for select to authenticated using (public.is_restaurant_member(restaurant_id));

-- categories / products / product_allergens
create policy categories_select on public.categories
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
create policy categories_write on public.categories
  for all to authenticated
  using (public.has_restaurant_role(restaurant_id, array['OWNER']::public.member_role[]))
  with check (public.has_restaurant_role(restaurant_id, array['OWNER']::public.member_role[]));

create policy products_select on public.products
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
create policy products_write on public.products
  for all to authenticated
  using (public.has_restaurant_role(restaurant_id, array['OWNER']::public.member_role[]))
  with check (public.has_restaurant_role(restaurant_id, array['OWNER']::public.member_role[]));

create policy allergens_select on public.allergens
  for select to authenticated using (true);

create policy product_allergens_select on public.product_allergens
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
create policy product_allergens_write on public.product_allergens
  for all to authenticated
  using (public.has_restaurant_role(restaurant_id, array['OWNER']::public.member_role[]))
  with check (public.has_restaurant_role(restaurant_id, array['OWNER']::public.member_role[]));

-- orders / items / events: lectura para el personal; escritura solo vía funciones
create policy orders_select on public.orders
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
create policy order_items_select on public.order_items
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
create policy order_events_select on public.order_events
  for select to authenticated using (public.is_restaurant_member(restaurant_id));

-- service_requests: sala (OWNER, WAITER)
create policy service_requests_select on public.service_requests
  for select to authenticated
  using (public.has_restaurant_role(restaurant_id, array['OWNER', 'WAITER']::public.member_role[]));

-- payments: sala (OWNER, WAITER)
create policy payments_select on public.payments
  for select to authenticated
  using (public.has_restaurant_role(restaurant_id, array['OWNER', 'WAITER']::public.member_role[]));

-- audit_logs: solo OWNER
create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (public.has_restaurant_role(restaurant_id, array['OWNER']::public.member_role[]));

-- ---------------------------------------------------------------------------
-- Integridad: un producto solo puede referenciar alérgenos de su restaurante
-- (garantizado por FK compuesta). Las categorías también (FK compuesta).
-- ---------------------------------------------------------------------------
