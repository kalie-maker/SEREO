-- TABLEFLOW — lógica de negocio transaccional
-- Convención de errores: RAISE EXCEPTION con un código legible en MESSAGE
-- (p. ej. 'QR_INVALID') y ERRCODE 'P0001'. El servidor los traduce a mensajes.

-- ---------------------------------------------------------------------------
-- Internas (no expuestas)
-- ---------------------------------------------------------------------------
create or replace function public._audit(
  p_restaurant_id uuid, p_action text, p_entity text, p_entity_id uuid, p_details jsonb default '{}'::jsonb
) returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_logs (restaurant_id, actor_user_id, action, entity, entity_id, details)
  values (p_restaurant_id, auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_details, '{}'::jsonb));
$$;

-- Matriz de transiciones de estado: (origen, destino, roles permitidos)
create or replace function public.order_transition_allowed(
  p_from public.order_status, p_to public.order_status, p_role public.member_role
) returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_role is null then false
    when p_from = 'PENDING'   and p_to = 'ACCEPTED'  then p_role in ('OWNER', 'WAITER')
    when p_from = 'PENDING'   and p_to = 'CANCELLED' then p_role in ('OWNER', 'WAITER')
    when p_from = 'ACCEPTED'  and p_to = 'PREPARING' then p_role in ('OWNER', 'KITCHEN')
    when p_from = 'ACCEPTED'  and p_to = 'CANCELLED' then p_role in ('OWNER', 'WAITER')
    when p_from = 'PREPARING' and p_to = 'READY'     then p_role in ('OWNER', 'KITCHEN')
    when p_from = 'PREPARING' and p_to = 'CANCELLED' then p_role in ('OWNER', 'WAITER')
    when p_from = 'READY'     and p_to = 'DELIVERED' then p_role in ('OWNER', 'WAITER')
    else false
  end;
$$;

-- Totales de una sesión de mesa.
--   billed  = importe solicitado (pedidos aceptados o posteriores, no cancelados)
--   paid    = importe cobrado (pagos registrados manualmente)
--   due     = importe pendiente
create or replace function public._session_totals(p_session_id uuid)
returns table (billed_cents integer, paid_cents integer, due_cents integer, open_orders integer, pending_orders integer)
language sql
stable
security definer
set search_path = ''
as $$
  with o as (
    select
      coalesce(sum(total_cents) filter (where status in ('ACCEPTED', 'PREPARING', 'READY', 'DELIVERED')), 0)::int as billed,
      count(*) filter (where status in ('ACCEPTED', 'PREPARING', 'READY'))::int as open_orders,
      count(*) filter (where status = 'PENDING')::int as pending_orders
    from public.orders where table_session_id = p_session_id
  ), p as (
    select coalesce(sum(amount_cents), 0)::int as paid from public.payments where table_session_id = p_session_id
  )
  select o.billed, p.paid, greatest(o.billed - p.paid, 0), o.open_orders, o.pending_orders from o, p;
$$;

-- Devuelve la sesión abierta de la mesa o la crea (con bloqueo de fila de mesa).
create or replace function public._get_or_open_session(p_restaurant_id uuid, p_table_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session_id uuid;
begin
  perform 1 from public.tables where id = p_table_id and restaurant_id = p_restaurant_id for update;
  select id into v_session_id from public.table_sessions
   where table_id = p_table_id and status = 'OPEN';
  if v_session_id is null then
    insert into public.table_sessions (restaurant_id, table_id)
    values (p_restaurant_id, p_table_id)
    returning id into v_session_id;
  end if;
  return v_session_id;
end;
$$;

-- Crea un pedido calculando precios en el servidor. Nunca acepta precios del cliente.
-- p_items: [{ "product_id": uuid, "quantity": int, "notes": text|null }]
create or replace function public._create_order(
  p_restaurant_id uuid,
  p_table_id uuid,
  p_items jsonb,
  p_note text,
  p_source public.order_source,
  p_initial_status public.order_status,
  p_guest_id text,
  p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing record;
  v_session_id uuid;
  v_order_id uuid;
  v_number integer;
  v_line jsonb;
  v_product record;
  v_qty integer;
  v_notes text;
  v_subtotal integer := 0;
  v_count integer := 0;
  v_unavailable text[] := '{}';
  v_lines jsonb := '[]'::jsonb;
begin
  if p_idempotency_key is null or char_length(p_idempotency_key) not between 8 and 64 then
    raise exception 'INVALID_IDEMPOTENCY_KEY';
  end if;

  -- Idempotencia: misma clave => mismo pedido
  select id, order_number, total_cents, status into v_existing
    from public.orders where restaurant_id = p_restaurant_id and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('order_id', v_existing.id, 'order_number', v_existing.order_number,
      'total_cents', v_existing.total_cents, 'status', v_existing.status, 'duplicate', true);
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_ORDER';
  end if;
  if jsonb_array_length(p_items) > 30 then
    raise exception 'TOO_MANY_LINES';
  end if;
  if p_note is not null and char_length(p_note) > 280 then
    raise exception 'INVALID_NOTE';
  end if;

  -- Validación y precio de cada línea
  for v_line in select * from jsonb_array_elements(p_items) loop
    begin
      v_qty := (v_line ->> 'quantity')::integer;
    exception when others then
      raise exception 'INVALID_QUANTITY';
    end;
    if v_qty is null or v_qty < 1 or v_qty > 20 then
      raise exception 'INVALID_QUANTITY';
    end if;
    v_notes := nullif(btrim(v_line ->> 'notes'), '');
    if v_notes is not null and char_length(v_notes) > 140 then
      raise exception 'INVALID_NOTE';
    end if;

    begin
      select p.id, p.name, p.price_cents, p.available, p.active, c.active as category_active
        into v_product
        from public.products p
        join public.categories c on c.id = p.category_id
       where p.id = (v_line ->> 'product_id')::uuid
         and p.restaurant_id = p_restaurant_id;
    exception when invalid_text_representation then
      raise exception 'PRODUCT_NOT_FOUND';
    end;

    if not found then
      raise exception 'PRODUCT_NOT_FOUND';
    end if;
    if not (v_product.available and v_product.active and v_product.category_active) then
      v_unavailable := v_unavailable || v_product.name;
      continue;
    end if;

    v_subtotal := v_subtotal + v_product.price_cents * v_qty;
    v_count := v_count + v_qty;
    v_lines := v_lines || jsonb_build_object(
      'product_id', v_product.id, 'name', v_product.name,
      'price', v_product.price_cents, 'qty', v_qty, 'notes', v_notes);
  end loop;

  if array_length(v_unavailable, 1) > 0 then
    raise exception 'PRODUCT_UNAVAILABLE' using detail = array_to_string(v_unavailable, ', ');
  end if;

  v_session_id := public._get_or_open_session(p_restaurant_id, p_table_id);

  update public.restaurants set order_seq = order_seq + 1
   where id = p_restaurant_id returning order_seq into v_number;

  begin
    insert into public.orders (
      restaurant_id, table_id, table_session_id, order_number, status, source, guest_id,
      idempotency_key, customer_note, subtotal_cents, total_cents, item_count, created_by,
      accepted_at
    ) values (
      p_restaurant_id, p_table_id, v_session_id, v_number, p_initial_status, p_source, p_guest_id,
      p_idempotency_key, nullif(btrim(p_note), ''), v_subtotal, v_subtotal, v_count, auth.uid(),
      case when p_initial_status = 'ACCEPTED' then now() end
    ) returning id into v_order_id;
  exception when unique_violation then
    -- Carrera entre dos peticiones con la misma clave: devolver la ganadora
    select id, order_number, total_cents, status into v_existing
      from public.orders where restaurant_id = p_restaurant_id and idempotency_key = p_idempotency_key;
    if found then
      return jsonb_build_object('order_id', v_existing.id, 'order_number', v_existing.order_number,
        'total_cents', v_existing.total_cents, 'status', v_existing.status, 'duplicate', true);
    end if;
    raise;
  end;

  insert into public.order_items (order_id, restaurant_id, product_id, product_name, unit_price_cents, quantity, notes, line_total_cents)
  select v_order_id, p_restaurant_id, (l ->> 'product_id')::uuid, l ->> 'name', (l ->> 'price')::int,
         (l ->> 'qty')::int, l ->> 'notes', (l ->> 'price')::int * (l ->> 'qty')::int
    from jsonb_array_elements(v_lines) l;

  insert into public.order_events (order_id, restaurant_id, from_status, to_status, actor_user_id, actor_role)
  values (v_order_id, p_restaurant_id, null, p_initial_status, auth.uid(),
          case when p_source = 'CUSTOMER' then 'CUSTOMER' else public.member_role_of(p_restaurant_id)::text end);

  return jsonb_build_object('order_id', v_order_id, 'order_number', v_number,
    'total_cents', v_subtotal, 'status', p_initial_status, 'duplicate', false,
    'table_session_id', v_session_id);
end;
$$;

-- Resuelve un token QR en (restaurante, mesa) válidos para operar.
create or replace function public._resolve_qr(p_qr_token text)
returns table (restaurant_id uuid, table_id uuid, table_label text, ordering_enabled boolean, max_pending integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_qr_token is null or p_qr_token !~ '^[A-Za-z0-9_-]{24,64}$' then
    raise exception 'QR_INVALID';
  end if;
  return query
    select t.restaurant_id, t.id, t.label, s.ordering_enabled, s.max_pending_orders_per_session
      from public.tables t
      join public.restaurants r on r.id = t.restaurant_id
      join public.restaurant_settings s on s.restaurant_id = r.id
     where t.qr_token = p_qr_token and t.active and r.status = 'ACTIVE';
  if not found then
    raise exception 'QR_INVALID';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- CUSTOMER (solo service_role: el navegador nunca llama directamente)
-- ---------------------------------------------------------------------------
create or replace function public.customer_get_menu(p_qr_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ctx record;
  v_result jsonb;
begin
  select * into v_ctx from public._resolve_qr(p_qr_token);

  select jsonb_build_object(
    'restaurant', jsonb_build_object(
      'id', r.id, 'name', r.name, 'logo_path', r.logo_path,
      'primary_color', s.primary_color, 'currency', s.currency,
      'ordering_enabled', s.ordering_enabled, 'welcome_message', s.welcome_message),
    'table', jsonb_build_object('id', v_ctx.table_id, 'label', v_ctx.table_label),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'description', c.description,
        'products', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', p.id, 'name', p.name, 'description', p.description,
            'price_cents', p.price_cents, 'image_path', p.image_path,
            'available', p.available,
            'allergens', coalesce((
              select jsonb_agg(pa.allergen_code order by a.sort_order)
                from public.product_allergens pa join public.allergens a on a.code = pa.allergen_code
               where pa.product_id = p.id), '[]'::jsonb)
          ) order by p.sort_order, p.name)
          from public.products p
          where p.category_id = c.id and p.active), '[]'::jsonb)
      ) order by c.sort_order, c.name)
      from public.categories c
      where c.restaurant_id = r.id and c.active
        and exists (select 1 from public.products p2 where p2.category_id = c.id and p2.active)
    ), '[]'::jsonb)
  ) into v_result
  from public.restaurants r
  join public.restaurant_settings s on s.restaurant_id = r.id
  where r.id = v_ctx.restaurant_id;

  return v_result;
end;
$$;

-- Estado de la cuenta de mesa visible para el cliente
create or replace function public.customer_get_session(p_qr_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ctx record;
  v_session_id uuid;
  v_totals record;
begin
  select * into v_ctx from public._resolve_qr(p_qr_token);
  select id into v_session_id from public.table_sessions
   where table_id = v_ctx.table_id and status = 'OPEN';
  if v_session_id is null then
    return jsonb_build_object('session', null, 'orders', '[]'::jsonb, 'requests', '[]'::jsonb);
  end if;
  select * into v_totals from public._session_totals(v_session_id);

  return jsonb_build_object(
    'session', jsonb_build_object(
      'id', v_session_id,
      'billed_cents', v_totals.billed_cents,
      'paid_cents', v_totals.paid_cents,
      'due_cents', v_totals.due_cents),
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'order_number', o.order_number, 'status', o.status,
        'total_cents', o.total_cents, 'created_at', o.created_at,
        'cancel_reason', o.cancel_reason,
        'items', (select jsonb_agg(jsonb_build_object(
                    'name', i.product_name, 'quantity', i.quantity,
                    'unit_price_cents', i.unit_price_cents, 'notes', i.notes) order by i.created_at)
                  from public.order_items i where i.order_id = o.id)
      ) order by o.created_at desc)
      from public.orders o where o.table_session_id = v_session_id), '[]'::jsonb),
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object('type', sr.type, 'created_at', sr.created_at))
        from public.service_requests sr
       where sr.table_session_id = v_session_id and sr.status = 'OPEN'), '[]'::jsonb)
  );
end;
$$;

create or replace function public.customer_place_order(
  p_qr_token text, p_guest_id text, p_idempotency_key text, p_items jsonb, p_note text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ctx record;
  v_recent integer;
  v_pending integer;
  v_existing record;
begin
  select * into v_ctx from public._resolve_qr(p_qr_token);

  if p_guest_id is null or p_guest_id !~ '^[A-Za-z0-9_-]{16,64}$' then
    raise exception 'INVALID_GUEST';
  end if;

  -- Reintento idempotente: responder antes de aplicar límites
  select id, order_number, total_cents, status into v_existing
    from public.orders where restaurant_id = v_ctx.restaurant_id and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('order_id', v_existing.id, 'order_number', v_existing.order_number,
      'total_cents', v_existing.total_cents, 'status', v_existing.status, 'duplicate', true);
  end if;

  if not v_ctx.ordering_enabled then
    raise exception 'ORDERING_DISABLED';
  end if;

  -- Límite de frecuencia por dispositivo: 3 pedidos por minuto
  select count(*) into v_recent from public.orders
   where restaurant_id = v_ctx.restaurant_id and guest_id = p_guest_id
     and created_at > now() - interval '60 seconds';
  if v_recent >= 3 then
    raise exception 'RATE_LIMITED';
  end if;

  -- Límite de pedidos sin aceptar por mesa
  select count(*) into v_pending from public.orders o
    join public.table_sessions ts on ts.id = o.table_session_id
   where ts.table_id = v_ctx.table_id and ts.status = 'OPEN' and o.status = 'PENDING';
  if v_pending >= v_ctx.max_pending then
    raise exception 'TOO_MANY_PENDING';
  end if;

  return public._create_order(v_ctx.restaurant_id, v_ctx.table_id, p_items, p_note,
    'CUSTOMER', 'PENDING', p_guest_id, p_idempotency_key);
end;
$$;

create or replace function public.customer_request_service(
  p_qr_token text, p_guest_id text, p_type public.service_request_type
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ctx record;
  v_session_id uuid;
  v_request_id uuid;
  v_recent integer;
  v_totals record;
begin
  select * into v_ctx from public._resolve_qr(p_qr_token);
  if p_guest_id is null or p_guest_id !~ '^[A-Za-z0-9_-]{16,64}$' then
    raise exception 'INVALID_GUEST';
  end if;

  select count(*) into v_recent from public.service_requests
   where restaurant_id = v_ctx.restaurant_id and guest_id = p_guest_id
     and created_at > now() - interval '10 minutes';
  if v_recent >= 6 then
    raise exception 'RATE_LIMITED';
  end if;

  if p_type = 'BILL' then
    select id into v_session_id from public.table_sessions
     where table_id = v_ctx.table_id and status = 'OPEN';
    if v_session_id is null then
      raise exception 'NO_OPEN_SESSION';
    end if;
    select * into v_totals from public._session_totals(v_session_id);
    if v_totals.billed_cents = 0 then
      raise exception 'NOTHING_TO_BILL';
    end if;
    update public.table_sessions set bill_requested_at = coalesce(bill_requested_at, now())
     where id = v_session_id;
  else
    v_session_id := public._get_or_open_session(v_ctx.restaurant_id, v_ctx.table_id);
  end if;

  -- Deduplicación: si ya hay una solicitud abierta del mismo tipo, se reutiliza
  select id into v_request_id from public.service_requests
   where table_session_id = v_session_id and type = p_type and status = 'OPEN';
  if v_request_id is not null then
    return jsonb_build_object('request_id', v_request_id, 'duplicate', true);
  end if;

  begin
    insert into public.service_requests (restaurant_id, table_id, table_session_id, type, guest_id)
    values (v_ctx.restaurant_id, v_ctx.table_id, v_session_id, p_type, p_guest_id)
    returning id into v_request_id;
  exception when unique_violation then
    select id into v_request_id from public.service_requests
     where table_session_id = v_session_id and type = p_type and status = 'OPEN';
    return jsonb_build_object('request_id', v_request_id, 'duplicate', true);
  end;

  return jsonb_build_object('request_id', v_request_id, 'duplicate', false);
end;
$$;

-- ---------------------------------------------------------------------------
-- STAFF (authenticated; permisos verificados dentro de cada función)
-- ---------------------------------------------------------------------------
create or replace function public.staff_transition_order(
  p_order_id uuid, p_to public.order_status, p_reason text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
  v_role public.member_role;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND';
  end if;

  v_role := public.member_role_of(v_order.restaurant_id);
  if v_role is null then
    -- No revelar existencia de pedidos de otros restaurantes
    raise exception 'ORDER_NOT_FOUND';
  end if;

  if not public.order_transition_allowed(v_order.status, p_to, v_role) then
    raise exception 'INVALID_TRANSITION' using detail = v_order.status || ' -> ' || p_to || ' (' || v_role || ')';
  end if;

  if p_to = 'CANCELLED' and (p_reason is null or char_length(btrim(p_reason)) < 3) then
    raise exception 'REASON_REQUIRED';
  end if;
  if p_reason is not null and char_length(p_reason) > 200 then
    raise exception 'INVALID_REASON';
  end if;

  update public.orders set
    status = p_to,
    accepted_at  = case when p_to = 'ACCEPTED'  then now() else accepted_at end,
    preparing_at = case when p_to = 'PREPARING' then now() else preparing_at end,
    ready_at     = case when p_to = 'READY'     then now() else ready_at end,
    delivered_at = case when p_to = 'DELIVERED' then now() else delivered_at end,
    cancelled_at = case when p_to = 'CANCELLED' then now() else cancelled_at end,
    cancel_reason = case when p_to = 'CANCELLED' then btrim(p_reason) else cancel_reason end
  where id = p_order_id;

  insert into public.order_events (order_id, restaurant_id, from_status, to_status, actor_user_id, actor_role, reason)
  values (p_order_id, v_order.restaurant_id, v_order.status, p_to, auth.uid(), v_role::text, nullif(btrim(p_reason), ''));

  if p_to = 'CANCELLED' then
    perform public._audit(v_order.restaurant_id, 'order.cancelled', 'order', p_order_id,
      jsonb_build_object('from', v_order.status, 'reason', p_reason, 'total_cents', v_order.total_cents));
  end if;

  return jsonb_build_object('order_id', p_order_id, 'from', v_order.status, 'to', p_to);
end;
$$;

create or replace function public.staff_create_order(
  p_table_id uuid, p_items jsonb, p_idempotency_key text, p_note text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_table record;
begin
  select t.id, t.restaurant_id, t.active into v_table from public.tables t where t.id = p_table_id;
  if not found or not public.has_restaurant_role(v_table.restaurant_id, array['OWNER', 'WAITER']::public.member_role[]) then
    raise exception 'TABLE_NOT_FOUND';
  end if;
  if not exists (select 1 from public.restaurants where id = v_table.restaurant_id and status = 'ACTIVE') then
    raise exception 'RESTAURANT_SUSPENDED';
  end if;
  return public._create_order(v_table.restaurant_id, p_table_id, p_items, p_note,
    'STAFF', 'ACCEPTED', null, p_idempotency_key);
end;
$$;

create or replace function public.staff_resolve_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req record;
begin
  select * into v_req from public.service_requests where id = p_request_id for update;
  if not found or not public.has_restaurant_role(v_req.restaurant_id, array['OWNER', 'WAITER']::public.member_role[]) then
    raise exception 'REQUEST_NOT_FOUND';
  end if;
  if v_req.status = 'RESOLVED' then
    return;
  end if;
  update public.service_requests set status = 'RESOLVED', resolved_at = now(), resolved_by = auth.uid()
   where id = p_request_id;
end;
$$;

create or replace function public.staff_session_totals(p_session_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_session record;
  v_totals record;
begin
  select * into v_session from public.table_sessions where id = p_session_id;
  if not found or not public.has_restaurant_role(v_session.restaurant_id, array['OWNER', 'WAITER']::public.member_role[]) then
    raise exception 'SESSION_NOT_FOUND';
  end if;
  select * into v_totals from public._session_totals(p_session_id);
  return to_jsonb(v_totals);
end;
$$;

create or replace function public.staff_register_payment(
  p_session_id uuid, p_amount_cents integer, p_method public.payment_method, p_note text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session record;
  v_totals record;
  v_payment_id uuid;
begin
  select * into v_session from public.table_sessions where id = p_session_id for update;
  if not found or not public.has_restaurant_role(v_session.restaurant_id, array['OWNER', 'WAITER']::public.member_role[]) then
    raise exception 'SESSION_NOT_FOUND';
  end if;
  if v_session.status <> 'OPEN' then
    raise exception 'SESSION_CLOSED';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;
  select * into v_totals from public._session_totals(p_session_id);
  if p_amount_cents > v_totals.due_cents then
    raise exception 'AMOUNT_EXCEEDS_DUE' using detail = v_totals.due_cents::text;
  end if;

  insert into public.payments (restaurant_id, table_session_id, amount_cents, method, note, recorded_by)
  values (v_session.restaurant_id, p_session_id, p_amount_cents, p_method, nullif(btrim(p_note), ''), auth.uid())
  returning id into v_payment_id;

  perform public._audit(v_session.restaurant_id, 'payment.recorded', 'payment', v_payment_id,
    jsonb_build_object('session_id', p_session_id, 'amount_cents', p_amount_cents, 'method', p_method));

  select * into v_totals from public._session_totals(p_session_id);
  return jsonb_build_object('payment_id', v_payment_id) || to_jsonb(v_totals);
end;
$$;

create or replace function public.staff_close_session(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session record;
  v_totals record;
begin
  select * into v_session from public.table_sessions where id = p_session_id for update;
  if not found or not public.has_restaurant_role(v_session.restaurant_id, array['OWNER', 'WAITER']::public.member_role[]) then
    raise exception 'SESSION_NOT_FOUND';
  end if;
  if v_session.status <> 'OPEN' then
    raise exception 'SESSION_CLOSED';
  end if;
  select * into v_totals from public._session_totals(p_session_id);
  if v_totals.pending_orders > 0 or v_totals.open_orders > 0 then
    raise exception 'SESSION_HAS_OPEN_ORDERS';
  end if;
  if v_totals.due_cents > 0 then
    raise exception 'SESSION_HAS_DUE' using detail = v_totals.due_cents::text;
  end if;

  update public.table_sessions set status = 'CLOSED', closed_at = now(), closed_by = auth.uid()
   where id = p_session_id;
  update public.service_requests set status = 'RESOLVED', resolved_at = now(), resolved_by = auth.uid()
   where table_session_id = p_session_id and status = 'OPEN';

  perform public._audit(v_session.restaurant_id, 'session.closed', 'table_session', p_session_id,
    jsonb_build_object('billed_cents', v_totals.billed_cents, 'paid_cents', v_totals.paid_cents));

  return jsonb_build_object('session_id', p_session_id, 'closed', true) || to_jsonb(v_totals);
end;
$$;

-- ---------------------------------------------------------------------------
-- OWNER
-- ---------------------------------------------------------------------------
create or replace function public.create_restaurant(p_name text, p_slug text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_owned integer;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  select count(*) into v_owned from public.restaurant_members where user_id = v_uid and role = 'OWNER';
  if v_owned >= 3 and not public.is_platform_admin() then
    raise exception 'RESTAURANT_LIMIT';
  end if;

  begin
    insert into public.restaurants (name, slug, created_by)
    values (btrim(p_name), lower(btrim(p_slug)), v_uid)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'SLUG_TAKEN';
  end;

  insert into public.restaurant_settings (restaurant_id) values (v_id);
  insert into public.restaurant_members (restaurant_id, user_id, role, email)
  values (v_id, v_uid, 'OWNER', auth.jwt() ->> 'email');

  perform public._audit(v_id, 'restaurant.created', 'restaurant', v_id, jsonb_build_object('name', p_name));
  return v_id;
end;
$$;

create or replace function public.owner_update_restaurant(p_restaurant_id uuid, p_name text, p_logo_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_restaurant_role(p_restaurant_id, array['OWNER']::public.member_role[]) then
    raise exception 'FORBIDDEN';
  end if;
  if p_logo_path is not null and p_logo_path not like p_restaurant_id::text || '/%' then
    raise exception 'INVALID_LOGO_PATH';
  end if;
  update public.restaurants set name = btrim(p_name), logo_path = p_logo_path where id = p_restaurant_id;
  perform public._audit(p_restaurant_id, 'restaurant.updated', 'restaurant', p_restaurant_id,
    jsonb_build_object('name', p_name));
end;
$$;

create or replace function public.owner_regenerate_table_token(p_table_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_table record;
  v_token text;
begin
  select * into v_table from public.tables where id = p_table_id for update;
  if not found or not public.has_restaurant_role(v_table.restaurant_id, array['OWNER']::public.member_role[]) then
    raise exception 'TABLE_NOT_FOUND';
  end if;
  v_token := public.gen_token();
  update public.tables set qr_token = v_token, token_rotated_at = now() where id = p_table_id;
  perform public._audit(v_table.restaurant_id, 'table.token_rotated', 'table', p_table_id, '{}'::jsonb);
  return v_token;
end;
$$;

create or replace function public.owner_update_member(p_member_id uuid, p_role public.member_role, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member record;
  v_owners integer;
begin
  select * into v_member from public.restaurant_members where id = p_member_id for update;
  if not found or not public.has_restaurant_role(v_member.restaurant_id, array['OWNER']::public.member_role[]) then
    raise exception 'MEMBER_NOT_FOUND';
  end if;
  if v_member.role = 'OWNER' and (p_role <> 'OWNER' or not p_active) then
    select count(*) into v_owners from public.restaurant_members
     where restaurant_id = v_member.restaurant_id and role = 'OWNER' and active;
    if v_owners <= 1 then
      raise exception 'LAST_OWNER';
    end if;
  end if;
  update public.restaurant_members set role = p_role, active = p_active where id = p_member_id;
  perform public._audit(v_member.restaurant_id, 'member.updated', 'restaurant_member', p_member_id,
    jsonb_build_object('role', p_role, 'active', p_active, 'previous_role', v_member.role));
end;
$$;

create or replace function public.owner_stats(
  p_restaurant_id uuid, p_from timestamptz, p_to timestamptz, p_include_demo boolean default false
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not public.has_restaurant_role(p_restaurant_id, array['OWNER']::public.member_role[]) then
    raise exception 'FORBIDDEN';
  end if;

  with o as (
    select * from public.orders
     where restaurant_id = p_restaurant_id and created_at >= p_from and created_at < p_to
       and (p_include_demo or not is_demo)
  )
  select jsonb_build_object(
    'orders_total', (select count(*) from o),
    'orders_delivered', (select count(*) from o where status = 'DELIVERED'),
    'orders_cancelled', (select count(*) from o where status = 'CANCELLED'),
    'billed_cents', (select coalesce(sum(total_cents), 0) from o where status in ('ACCEPTED', 'PREPARING', 'READY', 'DELIVERED')),
    'collected_cents', (select coalesce(sum(p.amount_cents), 0) from public.payments p
                          join public.table_sessions ts on ts.id = p.table_session_id
                         where p.restaurant_id = p_restaurant_id and p.created_at >= p_from and p.created_at < p_to
                           and (p_include_demo or not exists (
                             select 1 from public.orders od where od.table_session_id = ts.id and od.is_demo))),
    'avg_ticket_cents', (select coalesce(round(avg(total_cents)), 0) from o where status = 'DELIVERED'),
    'top_products', coalesce((
      select jsonb_agg(t order by t.quantity desc) from (
        select i.product_name as name, sum(i.quantity)::int as quantity, sum(i.line_total_cents)::int as revenue_cents
          from public.order_items i join o on o.id = i.order_id
         where o.status <> 'CANCELLED'
         group by i.product_name
         order by sum(i.quantity) desc
         limit 10) t), '[]'::jsonb),
    'by_day', coalesce((
      select jsonb_agg(d order by d.day) from (
        select to_char(date_trunc('day', created_at at time zone 'Europe/Madrid'), 'YYYY-MM-DD') as day,
               count(*)::int as orders,
               coalesce(sum(total_cents) filter (where status <> 'CANCELLED' and status <> 'PENDING'), 0)::int as billed_cents
          from o group by 1) d), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- SUPERADMIN
-- ---------------------------------------------------------------------------
create or replace function public.superadmin_set_restaurant_status(p_restaurant_id uuid, p_status public.restaurant_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'FORBIDDEN';
  end if;
  update public.restaurants set status = p_status where id = p_restaurant_id;
  if not found then
    raise exception 'RESTAURANT_NOT_FOUND';
  end if;
  perform public._audit(p_restaurant_id, 'restaurant.status_changed', 'restaurant', p_restaurant_id,
    jsonb_build_object('status', p_status));
end;
$$;

create or replace function public.superadmin_list_restaurants()
returns table (id uuid, name text, slug text, status public.restaurant_status, is_demo boolean,
               created_at timestamptz, members integer, orders_30d integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'FORBIDDEN';
  end if;
  return query
    select r.id, r.name, r.slug, r.status, r.is_demo, r.created_at,
           (select count(*)::int from public.restaurant_members m where m.restaurant_id = r.id and m.active),
           (select count(*)::int from public.orders o where o.restaurant_id = r.id and o.created_at > now() - interval '30 days')
      from public.restaurants r order by r.created_at desc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos de ejecución
-- ---------------------------------------------------------------------------
revoke all on function public._audit(uuid, text, text, uuid, jsonb) from public, anon, authenticated;
revoke all on function public._session_totals(uuid) from public, anon, authenticated;
revoke all on function public._get_or_open_session(uuid, uuid) from public, anon, authenticated;
revoke all on function public._create_order(uuid, uuid, jsonb, text, public.order_source, public.order_status, text, text) from public, anon, authenticated;
revoke all on function public._resolve_qr(text) from public, anon, authenticated;
revoke all on function public.order_transition_allowed(public.order_status, public.order_status, public.member_role) from public, anon;
grant execute on function public.order_transition_allowed(public.order_status, public.order_status, public.member_role) to authenticated;

revoke all on function public.customer_get_menu(text) from public, anon, authenticated;
revoke all on function public.customer_get_session(text) from public, anon, authenticated;
revoke all on function public.customer_place_order(text, text, text, jsonb, text) from public, anon, authenticated;
revoke all on function public.customer_request_service(text, text, public.service_request_type) from public, anon, authenticated;
grant execute on function public.customer_get_menu(text) to service_role;
grant execute on function public.customer_get_session(text) to service_role;
grant execute on function public.customer_place_order(text, text, text, jsonb, text) to service_role;
grant execute on function public.customer_request_service(text, text, public.service_request_type) to service_role;

revoke all on function public.staff_transition_order(uuid, public.order_status, text) from public, anon;
revoke all on function public.staff_create_order(uuid, jsonb, text, text) from public, anon;
revoke all on function public.staff_resolve_request(uuid) from public, anon;
revoke all on function public.staff_session_totals(uuid) from public, anon;
revoke all on function public.staff_register_payment(uuid, integer, public.payment_method, text) from public, anon;
revoke all on function public.staff_close_session(uuid) from public, anon;
revoke all on function public.create_restaurant(text, text) from public, anon;
revoke all on function public.owner_update_restaurant(uuid, text, text) from public, anon;
revoke all on function public.owner_regenerate_table_token(uuid) from public, anon;
revoke all on function public.owner_update_member(uuid, public.member_role, boolean) from public, anon;
revoke all on function public.owner_stats(uuid, timestamptz, timestamptz, boolean) from public, anon;
revoke all on function public.superadmin_set_restaurant_status(uuid, public.restaurant_status) from public, anon;
revoke all on function public.superadmin_list_restaurants() from public, anon;

grant execute on function public.staff_transition_order(uuid, public.order_status, text) to authenticated;
grant execute on function public.staff_create_order(uuid, jsonb, text, text) to authenticated;
grant execute on function public.staff_resolve_request(uuid) to authenticated;
grant execute on function public.staff_session_totals(uuid) to authenticated;
grant execute on function public.staff_register_payment(uuid, integer, public.payment_method, text) to authenticated;
grant execute on function public.staff_close_session(uuid) to authenticated;
grant execute on function public.create_restaurant(text, text) to authenticated;
grant execute on function public.owner_update_restaurant(uuid, text, text) to authenticated;
grant execute on function public.owner_regenerate_table_token(uuid) to authenticated;
grant execute on function public.owner_update_member(uuid, public.member_role, boolean) to authenticated;
grant execute on function public.owner_stats(uuid, timestamptz, timestamptz, boolean) to authenticated;
grant execute on function public.superadmin_set_restaurant_status(uuid, public.restaurant_status) to authenticated;
grant execute on function public.superadmin_list_restaurants() to authenticated;
