-- Productos más pedidos: excluir pedidos aún no aceptados (PENDING)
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
         where o.status not in ('CANCELLED', 'PENDING')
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

