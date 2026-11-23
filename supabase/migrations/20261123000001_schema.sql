-- TABLEFLOW — esquema base multitenant
-- Todas las cantidades monetarias se guardan en céntimos (integer).

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
create type public.member_role as enum ('OWNER', 'WAITER', 'KITCHEN');
create type public.restaurant_status as enum ('ACTIVE', 'SUSPENDED');
create type public.order_status as enum ('PENDING', 'ACCEPTED', 'PREPARING', 'READY', 'DELIVERED', 'CANCELLED');
create type public.order_source as enum ('CUSTOMER', 'STAFF');
create type public.session_status as enum ('OPEN', 'CLOSED');
create type public.service_request_type as enum ('CALL_WAITER', 'BILL');
create type public.service_request_status as enum ('OPEN', 'RESOLVED');
create type public.payment_method as enum ('CASH', 'CARD_EXTERNAL', 'OTHER');

-- ---------------------------------------------------------------------------
-- Utilidades
-- ---------------------------------------------------------------------------
create or replace function public.gen_token()
returns text
language sql
volatile
set search_path = ''
as $$
  -- 24 bytes aleatorios => 32 caracteres base64url, sin relleno
  select translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_');
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Plataforma
-- ---------------------------------------------------------------------------
create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$'),
  logo_path text check (logo_path is null or char_length(logo_path) <= 300),
  status public.restaurant_status not null default 'ACTIVE',
  order_seq integer not null default 0,
  is_demo boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger restaurants_touch before update on public.restaurants
  for each row execute function public.touch_updated_at();

create table public.restaurant_settings (
  restaurant_id uuid primary key references public.restaurants (id) on delete cascade,
  primary_color text not null default '#18181b' check (primary_color ~ '^#[0-9a-fA-F]{6}$'),
  currency text not null default 'EUR' check (currency in ('EUR')),
  ordering_enabled boolean not null default true,
  welcome_message text check (welcome_message is null or char_length(welcome_message) <= 200),
  max_pending_orders_per_session integer not null default 5 check (max_pending_orders_per_session between 1 and 50),
  updated_at timestamptz not null default now()
);
create trigger restaurant_settings_touch before update on public.restaurant_settings
  for each row execute function public.touch_updated_at();

create table public.restaurant_members (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null,
  email text,
  display_name text check (display_name is null or char_length(display_name) <= 80),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (restaurant_id, user_id)
);
create index restaurant_members_user_idx on public.restaurant_members (user_id) where active;
create trigger restaurant_members_touch before update on public.restaurant_members
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Mesas y sesiones
-- ---------------------------------------------------------------------------
create table public.tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 40),
  number integer check (number is null or number between 0 and 9999),
  qr_token text not null unique default public.gen_token() check (char_length(qr_token) >= 24),
  active boolean not null default true,
  sort_order integer not null default 0,
  token_rotated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (restaurant_id, label),
  unique (id, restaurant_id)
);
create unique index tables_restaurant_number_uniq on public.tables (restaurant_id, number) where number is not null;
create trigger tables_touch before update on public.tables
  for each row execute function public.touch_updated_at();

create table public.table_sessions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  table_id uuid not null,
  status public.session_status not null default 'OPEN',
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid references auth.users (id) on delete set null,
  bill_requested_at timestamptz,
  foreign key (table_id, restaurant_id) references public.tables (id, restaurant_id),
  unique (id, restaurant_id),
  check ((status = 'CLOSED') = (closed_at is not null))
);
-- Solo puede existir una sesión abierta por mesa
create unique index table_sessions_one_open_per_table on public.table_sessions (table_id) where status = 'OPEN';
create index table_sessions_restaurant_status_idx on public.table_sessions (restaurant_id, status);

-- ---------------------------------------------------------------------------
-- Carta
-- ---------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  description text check (description is null or char_length(description) <= 200),
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, restaurant_id)
);
create index categories_restaurant_idx on public.categories (restaurant_id, sort_order);
create trigger categories_touch before update on public.categories
  for each row execute function public.touch_updated_at();

create table public.products (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  category_id uuid not null,
  name text not null check (char_length(name) between 1 and 80),
  description text check (description is null or char_length(description) <= 400),
  price_cents integer not null check (price_cents between 0 and 1000000),
  image_path text check (image_path is null or char_length(image_path) <= 300),
  available boolean not null default true, -- false = agotado
  active boolean not null default true,    -- false = oculto en la carta
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (category_id, restaurant_id) references public.categories (id, restaurant_id),
  unique (id, restaurant_id)
);
create index products_restaurant_category_idx on public.products (restaurant_id, category_id, sort_order);
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

-- Los 14 alérgenos de declaración obligatoria (Reglamento UE 1169/2011, anexo II)
create table public.allergens (
  code text primary key check (code ~ '^[a-z_]{2,30}$'),
  name_es text not null,
  sort_order integer not null default 0
);
insert into public.allergens (code, name_es, sort_order) values
  ('gluten', 'Gluten', 1),
  ('crustaceans', 'Crustáceos', 2),
  ('eggs', 'Huevos', 3),
  ('fish', 'Pescado', 4),
  ('peanuts', 'Cacahuetes', 5),
  ('soy', 'Soja', 6),
  ('milk', 'Lácteos', 7),
  ('nuts', 'Frutos de cáscara', 8),
  ('celery', 'Apio', 9),
  ('mustard', 'Mostaza', 10),
  ('sesame', 'Sésamo', 11),
  ('sulphites', 'Sulfitos', 12),
  ('lupin', 'Altramuces', 13),
  ('molluscs', 'Moluscos', 14);

create table public.product_allergens (
  product_id uuid not null,
  restaurant_id uuid not null,
  allergen_code text not null references public.allergens (code),
  primary key (product_id, allergen_code),
  foreign key (product_id, restaurant_id) references public.products (id, restaurant_id) on delete cascade
);
create index product_allergens_restaurant_idx on public.product_allergens (restaurant_id);

-- ---------------------------------------------------------------------------
-- Pedidos
-- ---------------------------------------------------------------------------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  table_id uuid not null,
  table_session_id uuid not null,
  order_number integer not null,
  status public.order_status not null default 'PENDING',
  source public.order_source not null,
  guest_id text check (guest_id is null or char_length(guest_id) <= 64),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 64),
  customer_note text check (customer_note is null or char_length(customer_note) <= 280),
  subtotal_cents integer not null check (subtotal_cents >= 0),
  total_cents integer not null check (total_cents >= 0),
  item_count integer not null check (item_count > 0),
  cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 200),
  is_demo boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  preparing_at timestamptz,
  ready_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  updated_at timestamptz not null default now(),
  foreign key (table_id, restaurant_id) references public.tables (id, restaurant_id),
  foreign key (table_session_id, restaurant_id) references public.table_sessions (id, restaurant_id),
  unique (restaurant_id, order_number),
  unique (restaurant_id, idempotency_key),
  unique (id, restaurant_id)
);
create index orders_restaurant_status_idx on public.orders (restaurant_id, status, created_at desc);
create index orders_session_idx on public.orders (table_session_id);
create index orders_guest_recent_idx on public.orders (restaurant_id, guest_id, created_at desc);
create trigger orders_touch before update on public.orders
  for each row execute function public.touch_updated_at();

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  restaurant_id uuid not null,
  product_id uuid references public.products (id) on delete set null,
  product_name text not null,           -- snapshot
  unit_price_cents integer not null check (unit_price_cents >= 0), -- snapshot
  quantity integer not null check (quantity between 1 and 50),
  notes text check (notes is null or char_length(notes) <= 140),
  line_total_cents integer not null check (line_total_cents = unit_price_cents * quantity),
  created_at timestamptz not null default now(),
  foreign key (order_id, restaurant_id) references public.orders (id, restaurant_id) on delete cascade
);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_restaurant_idx on public.order_items (restaurant_id, product_id);

create table public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null,
  restaurant_id uuid not null,
  from_status public.order_status,
  to_status public.order_status not null,
  actor_user_id uuid references auth.users (id) on delete set null,
  actor_role text,
  reason text check (reason is null or char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  foreign key (order_id, restaurant_id) references public.orders (id, restaurant_id) on delete cascade
);
create index order_events_order_idx on public.order_events (order_id, created_at);

-- ---------------------------------------------------------------------------
-- Solicitudes de servicio y pagos
-- ---------------------------------------------------------------------------
create table public.service_requests (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  table_id uuid not null,
  table_session_id uuid not null,
  type public.service_request_type not null,
  status public.service_request_status not null default 'OPEN',
  guest_id text check (guest_id is null or char_length(guest_id) <= 64),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null,
  foreign key (table_id, restaurant_id) references public.tables (id, restaurant_id),
  foreign key (table_session_id, restaurant_id) references public.table_sessions (id, restaurant_id) on delete cascade
);
-- Una única solicitud abierta por tipo y sesión (deduplicación)
create unique index service_requests_one_open on public.service_requests (table_session_id, type) where status = 'OPEN';
create index service_requests_restaurant_status_idx on public.service_requests (restaurant_id, status, created_at desc);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  table_session_id uuid not null,
  amount_cents integer not null check (amount_cents > 0 and amount_cents <= 10000000),
  method public.payment_method not null,
  note text check (note is null or char_length(note) <= 140),
  recorded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (table_session_id, restaurant_id) references public.table_sessions (id, restaurant_id)
);
create index payments_session_idx on public.payments (table_session_id);
create index payments_restaurant_created_idx on public.payments (restaurant_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Auditoría
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  restaurant_id uuid references public.restaurants (id) on delete cascade,
  actor_user_id uuid references auth.users (id) on delete set null,
  action text not null,
  entity text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_restaurant_idx on public.audit_logs (restaurant_id, created_at desc);
